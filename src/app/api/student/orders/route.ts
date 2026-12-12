import { type NextRequest } from "next/server";
import { noStoreJson } from "@/lib/canteen/api-auth";
import { requireStudentApiAuth } from "@/lib/canteen/student-api-auth";
import type { Json } from "@/types/database";
import type {
  PlaceOrderResponsePayload,
  StudentOrderItemSnapshot,
  StudentOrderRecord,
} from "@/types/student";

export const dynamic = "force-dynamic";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function classifyOrderError(
  code: string | undefined,
  message: string
): { status: number; errorCode: string } {
  if (code === "42501") {
    return { status: 403, errorCode: "unauthorized" };
  }
  if (code === "23505") {
    return { status: 409, errorCode: "idempotency_conflict" };
  }
  if (code === "P0002") {
    return { status: 404, errorCode: "item_not_found" };
  }

  const lower = message.toLowerCase();
  if (
    lower.includes("price for") ||
    lower.includes("order total has changed")
  ) {
    return { status: 409, errorCode: "price_changed" };
  }
  if (lower.includes("insufficient stock")) {
    return { status: 409, errorCode: "insufficient_stock" };
  }
  if (lower.includes("currently unavailable")) {
    return { status: 409, errorCode: "item_unavailable" };
  }
  if (lower.includes("full capacity")) {
    return { status: 409, errorCode: "slot_full" };
  }
  if (lower.includes("expired") || lower.includes("outside canteen pickup")) {
    return { status: 409, errorCode: "slot_expired" };
  }
  if (
    lower.includes("not currently accepting orders") ||
    lower.includes("ordering is closed") ||
    lower.includes("currently inactive") ||
    lower.includes("settings not configured")
  ) {
    return { status: 409, errorCode: "canteen_closed" };
  }

  if (code === "22023") {
    return { status: 400, errorCode: "validation_error" };
  }
  if (code === "P0001") {
    return { status: 409, errorCode: "order_rejected" };
  }

  return { status: 500, errorCode: "order_failed" };
}

/**
 * Supports two read modes:
 * 1) ?idempotencyKey=... to recover interrupted Phase 7 checkout submissions.
 * 2) Active orders + filtered/paginated order history feed for the student.
 */
export async function GET(request: NextRequest) {
  const auth = await requireStudentApiAuth();
  if (!auth.ok) return auth.response;

  const sp = request.nextUrl.searchParams;
  if (sp.has("idempotencyKey")) {
    const idempotencyKey = sp.get("idempotencyKey")?.trim() ?? "";
    if (!idempotencyKey || idempotencyKey.length > 128) {
      return noStoreJson({ error: "A valid idempotencyKey is required." }, 400);
    }

    const { data: order, error } = await auth.supabase
      .from("orders")
      .select("*")
      .eq("student_id", auth.userId)
      .eq("idempotency_key", idempotencyKey)
      .maybeSingle();

    if (error) {
      return noStoreJson({ error: "Unable to look up order status." }, 500);
    }

    if (!order) {
      return noStoreJson({ found: false });
    }

    const { data: items } = await auth.supabase
      .from("order_items")
      .select("*")
      .eq("order_id", order.id)
      .order("created_at", { ascending: true });

    return noStoreJson({
      found: true,
      order: order as unknown as StudentOrderRecord,
      items: (items ?? []) as unknown as StudentOrderItemSnapshot[],
    });
  }

  const historyStatus = sp.get("historyStatus")?.trim() ?? "all";
  const dateRange = sp.get("dateRange")?.trim() ?? "all";
  const limitRaw = Number(sp.get("limit") ?? "15");
  const offsetRaw = Number(sp.get("offset") ?? "0");
  const limit = Number.isInteger(limitRaw)
    ? Math.min(Math.max(limitRaw, 1), 50)
    : 15;
  const offset = Number.isInteger(offsetRaw) ? Math.max(offsetRaw, 0) : 0;

  const { data: feed, error } = await auth.supabase.rpc(
    "get_student_orders_feed",
    {
      p_history_status: historyStatus,
      p_history_date_range: dateRange,
      p_history_limit: limit,
      p_history_offset: offset,
    }
  );

  if (error || !feed) {
    return noStoreJson(
      { error: error?.message ?? "Unable to load your orders right now." },
      error?.code === "42501" ? 403 : 500
    );
  }

  return noStoreJson({
    feed,
    fetchedAt: new Date().toISOString(),
  });
}

export async function POST(request: NextRequest) {
  const auth = await requireStudentApiAuth();
  if (!auth.ok) return auth.response;

  let body: {
    canteenId?: unknown;
    requestedPickupTime?: unknown;
    idempotencyKey?: unknown;
    expectedTotal?: unknown;
    items?: unknown;
  } = {};

  try {
    body = (await request.json()) as typeof body;
  } catch {
    return noStoreJson({ error: "Invalid JSON payload." }, 400);
  }

  const canteenId =
    typeof body.canteenId === "string" ? body.canteenId.trim() : "";
  if (!UUID_REGEX.test(canteenId)) {
    return noStoreJson(
      { error: "A valid canteen ID is required.", errorCode: "validation_error" },
      400
    );
  }

  const authorizedCanteen = auth.activeCanteens.find((c) => c.id === canteenId);
  if (!authorizedCanteen) {
    return noStoreJson(
      {
        error: "You are not authorized to access the requested canteen.",
        errorCode: "unauthorized",
      },
      403
    );
  }

  const requestedPickupTimeRaw =
    typeof body.requestedPickupTime === "string"
      ? body.requestedPickupTime.trim()
      : "";
  const pickupDate = new Date(requestedPickupTimeRaw);
  if (!requestedPickupTimeRaw || Number.isNaN(pickupDate.getTime())) {
    return noStoreJson(
      {
        error: "Please select a valid pickup time slot.",
        errorCode: "validation_error",
      },
      400
    );
  }

  const idempotencyKey =
    typeof body.idempotencyKey === "string" ? body.idempotencyKey.trim() : "";
  if (!idempotencyKey || idempotencyKey.length > 128) {
    return noStoreJson(
      {
        error: "A valid idempotency key is required.",
        errorCode: "validation_error",
      },
      400
    );
  }

  if (!Array.isArray(body.items) || body.items.length === 0) {
    return noStoreJson(
      {
        error: "Your cart is empty. Add at least one item before placing an order.",
        errorCode: "validation_error",
      },
      400
    );
  }

  let expectedTotal: number | undefined;
  if (body.expectedTotal !== undefined && body.expectedTotal !== null) {
    const totalNum = Number(body.expectedTotal);
    if (!Number.isFinite(totalNum) || totalNum < 0) {
      return noStoreJson(
        { error: "Invalid confirmed total amount.", errorCode: "validation_error" },
        400
      );
    }
    expectedTotal = Number(totalNum.toFixed(2));
  }

  const rpcItems: Array<{
    menu_item_id: string;
    quantity: number;
    expected_unit_price?: number;
  }> = [];

  for (const rawItem of body.items) {
    if (!rawItem || typeof rawItem !== "object") {
      return noStoreJson(
        { error: "Invalid order item payload.", errorCode: "validation_error" },
        400
      );
    }

    const record = rawItem as {
      menuItemId?: unknown;
      quantity?: unknown;
      expectedUnitPrice?: unknown;
    };

    const menuItemId =
      typeof record.menuItemId === "string" ? record.menuItemId.trim() : "";
    const quantity = Number(record.quantity);
    if (
      !UUID_REGEX.test(menuItemId) ||
      !Number.isInteger(quantity) ||
      quantity <= 0
    ) {
      return noStoreJson(
        {
          error: "Every ordered item requires a valid ID and positive quantity.",
          errorCode: "validation_error",
        },
        400
      );
    }

    const mapped: {
      menu_item_id: string;
      quantity: number;
      expected_unit_price?: number;
    } = {
      menu_item_id: menuItemId,
      quantity,
    };

    if (
      record.expectedUnitPrice !== undefined &&
      record.expectedUnitPrice !== null
    ) {
      const unitNum = Number(record.expectedUnitPrice);
      if (!Number.isFinite(unitNum) || unitNum < 0) {
        return noStoreJson(
          {
            error: "Invalid expected item price.",
            errorCode: "validation_error",
          },
          400
        );
      }
      mapped.expected_unit_price = Number(unitNum.toFixed(2));
    }

    rpcItems.push(mapped);
  }

  const { data, error } = await auth.supabase.rpc("place_order", {
    p_canteen_id: authorizedCanteen.id,
    p_requested_pickup_time: pickupDate.toISOString(),
    p_idempotency_key: idempotencyKey,
    p_items: rpcItems as unknown as Json,
    ...(expectedTotal !== undefined ? { p_expected_total: expectedTotal } : {}),
  });

  if (error || !data) {
    const rawMessage =
      error?.message ?? "Unable to place your order right now. Please try again.";
    const classified = classifyOrderError(error?.code, rawMessage);
    console.error("[api/student/orders] place_order failed", {
      canteenId: authorizedCanteen.id,
      code: error?.code ?? "unknown",
      errorCode: classified.errorCode,
      status: classified.status,
    });
    return noStoreJson(
      {
        error:
          classified.status >= 500
            ? "Unable to place your order right now. Please try again."
            : rawMessage,
        errorCode: classified.errorCode,
      },
      classified.status
    );
  }

  const payload = data as unknown as PlaceOrderResponsePayload;

  return noStoreJson(payload, payload.idempotent_replay ? 200 : 201);
}
