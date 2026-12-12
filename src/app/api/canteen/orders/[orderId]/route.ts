import { type NextRequest } from "next/server";
import { noStoreJson, requireCanteenApiAuth } from "@/lib/canteen/api-auth";
import type { OrderStatus } from "@/types/canteen";

export const dynamic = "force-dynamic";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const PHASE8_ALLOWED_TARGETS = new Set<OrderStatus>([
  "accepted",
  "preparing",
  "ready_for_pickup",
  "cancelled",
  "rejected",
]);

const VALID_ALL_STATUSES = new Set<OrderStatus>([
  "placed",
  "accepted",
  "preparing",
  "ready_for_pickup",
  "completed",
  "cancelled",
  "rejected",
]);

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ orderId: string }> }
) {
  let body: {
    canteenId?: unknown;
    targetStatus?: unknown;
    expectedCurrentStatus?: unknown;
    reason?: unknown;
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

  const { orderId } = await context.params;
  if (!UUID_REGEX.test(orderId)) {
    return noStoreJson({ error: "Invalid order ID." }, 400);
  }

  const targetStatus =
    typeof body.targetStatus === "string" ? body.targetStatus.trim() : "";

  if (targetStatus === "completed") {
    return noStoreJson(
      { error: "Order completion and payment recording are not enabled yet." },
      400
    );
  }

  if (!PHASE8_ALLOWED_TARGETS.has(targetStatus as OrderStatus)) {
    return noStoreJson({ error: "Unsupported target order status." }, 400);
  }

  const expectedRaw =
    typeof body.expectedCurrentStatus === "string"
      ? body.expectedCurrentStatus.trim()
      : "";
  if (expectedRaw && !VALID_ALL_STATUSES.has(expectedRaw as OrderStatus)) {
    return noStoreJson({ error: "Invalid expected current status." }, 400);
  }

  const reason = typeof body.reason === "string" ? body.reason.trim() : "";
  if (
    (targetStatus === "rejected" || targetStatus === "cancelled") &&
    reason.length === 0
  ) {
    return noStoreJson(
      {
        error:
          targetStatus === "rejected"
            ? "Please select or enter a rejection reason."
            : "Please select or enter a cancellation reason.",
      },
      400
    );
  }

  // Ensure the order belongs to the currently selected authorized canteen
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

  const { data, error } = await auth.supabase.rpc("update_order_status", {
    p_order_id: orderId,
    p_new_status: targetStatus as OrderStatus,
    p_reason: reason || undefined,
    p_expected_current_status: expectedRaw
      ? (expectedRaw as OrderStatus)
      : undefined,
  });

  if (error || !data) {
    const code = error?.code ?? "";
    const msg = error?.message ?? "Unable to update order status.";
    console.error("[api/canteen/orders] update_order_status failed", {
      canteenId: auth.selectedCanteen.id,
      orderId,
      targetStatus,
      code: code || "unknown",
    });
    if (code === "40001") {
      return noStoreJson(
        { error: msg, conflict: true, errorCode: "stale_status" },
        409
      );
    }
    if (code === "42501") {
      return noStoreJson({ error: msg, errorCode: "unauthorized" }, 403);
    }
    if (code === "P0002") {
      return noStoreJson({ error: msg, errorCode: "not_found" }, 404);
    }
    if (code === "P0001") {
      return noStoreJson({ error: msg, errorCode: "invalid_transition" }, 409);
    }
    if (code === "22023") {
      return noStoreJson({ error: msg, errorCode: "validation_error" }, 400);
    }
    return noStoreJson(
      { error: "Unable to update order status right now. Please try again." },
      500
    );
  }

  return noStoreJson({ order: data });
}
