import { type NextRequest } from "next/server";
import { noStoreJson, requireCanteenApiAuth } from "@/lib/canteen/api-auth";
import type { CanteenPickupWorkspacePayload, PaymentMethod } from "@/types/canteen";

export const dynamic = "force-dynamic";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  const requestedCanteenId = sp.get("canteenId");

  const auth = await requireCanteenApiAuth(requestedCanteenId);
  if (!auth.ok) return auth.response;

  const tokenQuery = sp.get("token")?.trim() ?? "";

  const { data, error } = await auth.supabase.rpc(
    "get_canteen_pickup_workspace",
    {
      p_canteen_id: auth.selectedCanteen.id,
      p_token_query: tokenQuery || undefined,
    }
  );

  if (error || !data) {
    return noStoreJson(
      { error: error?.message ?? "Unable to load pickup counter workspace." },
      error?.code === "42501" ? 403 : 500
    );
  }

  return noStoreJson({
    workspace: data as unknown as CanteenPickupWorkspacePayload,
    fetchedAt: new Date().toISOString(),
  });
}

export async function POST(request: NextRequest) {
  let body: {
    canteenId?: unknown;
    orderId?: unknown;
    action?: unknown;
    paymentMethod?: unknown;
    completionKey?: unknown;
    expectedUpdatedAt?: unknown;
  } = {};

  try {
    body = (await request.json()) as typeof body;
  } catch {
    return noStoreJson({ error: "Invalid JSON payload." }, 400);
  }

  const requestedCanteenId =
    typeof body.canteenId === "string" ? body.canteenId.trim() : null;
  const auth = await requireCanteenApiAuth(requestedCanteenId);
  if (!auth.ok) return auth.response;

  const orderId =
    typeof body.orderId === "string" ? body.orderId.trim() : "";
  if (!UUID_REGEX.test(orderId)) {
    return noStoreJson({ error: "Valid order ID is required." }, 400);
  }

  const action =
    body.action === "complete_pickup" || body.action === "record_payment"
      ? body.action
      : "";
  if (!action) {
    return noStoreJson({ error: "Valid pickup counter action is required." }, 400);
  }

  const paymentMethodRaw =
    typeof body.paymentMethod === "string" ? body.paymentMethod.trim() : "";
  const paymentMethod: PaymentMethod | undefined =
    paymentMethodRaw === "cash" || paymentMethodRaw === "upi"
      ? paymentMethodRaw
      : undefined;

  if (paymentMethodRaw && !paymentMethod) {
    return noStoreJson(
      { error: "Payment method must be either Cash or UPI." },
      400
    );
  }

  const completionKey =
    typeof body.completionKey === "string" ? body.completionKey.trim() : "";
  const expectedUpdatedAt =
    typeof body.expectedUpdatedAt === "string"
      ? body.expectedUpdatedAt.trim()
      : undefined;

  // Verify order belongs to the authorized canteen
  const { data: ownedOrder, error: lookupError } = await auth.supabase
    .from("orders")
    .select("id, canteen_id")
    .eq("id", orderId)
    .eq("canteen_id", auth.selectedCanteen.id)
    .maybeSingle();

  if (lookupError) {
    return noStoreJson({ error: "Unable to verify order ownership." }, 500);
  }

  if (!ownedOrder) {
    return noStoreJson(
      { error: "Order not found for the selected canteen." },
      404
    );
  }

  if (action === "record_payment") {
    if (!paymentMethod) {
      return noStoreJson(
        { error: "Please select Cash or UPI before recording payment." },
        400
      );
    }

    const { data, error } = await auth.supabase.rpc("record_order_payment", {
      p_order_id: orderId,
      p_payment_method: paymentMethod,
      p_expected_updated_at: expectedUpdatedAt,
    });

    if (error || !data) {
      const code = error?.code ?? "";
      const msg = error?.message ?? "Unable to record payment.";
      console.error("[api/canteen/pickup] record_order_payment failed", {
        canteenId: auth.selectedCanteen.id,
        orderId,
        code: code || "unknown",
      });
      return noStoreJson(
        {
          error: msg,
          conflict: code === "40001",
          errorCode:
            code === "40001"
              ? "payment_conflict"
              : code === "P0001"
                ? "ineligible"
                : code === "42501"
                  ? "unauthorized"
                  : "validation_error",
        },
        code === "40001" || code === "P0001"
          ? 409
          : code === "42501"
            ? 403
            : code === "P0002"
              ? 404
              : 400
      );
    }

    return noStoreJson({ idempotent_replay: false, order: data });
  }

  const { data, error } = await auth.supabase.rpc("complete_pickup_order", {
    p_order_id: orderId,
    p_payment_method: paymentMethod,
    p_pickup_idempotency_key: completionKey || undefined,
    p_expected_updated_at: expectedUpdatedAt,
  });

  if (error || !data) {
    const code = error?.code ?? "";
    const msg = error?.message ?? "Unable to complete pickup order.";
    console.error("[api/canteen/pickup] complete_pickup_order failed", {
      canteenId: auth.selectedCanteen.id,
      orderId,
      code: code || "unknown",
    });
    return noStoreJson(
      {
        error: msg,
        conflict: code === "40001",
        errorCode:
          code === "40001"
            ? "pickup_conflict"
            : code === "P0001"
              ? "ineligible"
              : code === "42501"
                ? "unauthorized"
                : "validation_error",
      },
      code === "40001" || code === "P0001"
        ? 409
        : code === "42501"
          ? 403
          : code === "P0002"
            ? 404
            : 400
    );
  }

  return noStoreJson(data);
}
