import { type NextRequest } from "next/server";
import { noStoreJson, requireCanteenApiAuth } from "@/lib/canteen/api-auth";

export const dynamic = "force-dynamic";

const SQL_TIME_REGEX = /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/;

function normalizeTime(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!SQL_TIME_REGEX.test(trimmed)) return null;
  return trimmed.length === 5 ? `${trimmed}:00` : trimmed;
}

export async function GET(request: NextRequest) {
  const requestedCanteenId = request.nextUrl.searchParams.get("canteenId");
  const auth = await requireCanteenApiAuth(requestedCanteenId);
  if (!auth.ok) return auth.response;

  const { data: settings, error } = await auth.supabase
    .from("canteen_settings")
    .select("*")
    .eq("canteen_id", auth.selectedCanteen.id)
    .maybeSingle();

  if (error) {
    return noStoreJson(
      { error: "Unable to load canteen settings from Supabase." },
      500
    );
  }

  return noStoreJson({
    canteen: auth.selectedCanteen,
    settings: settings ?? null,
    fetchedAt: new Date().toISOString(),
  });
}

/**
 * Quick Ordering Status Toggle (Accepting Orders / Stop Accepting Orders).
 */
export async function PATCH(request: NextRequest) {
  let body: {
    canteenId?: unknown;
    isAcceptingOrders?: unknown;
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

  if (typeof body.isAcceptingOrders !== "boolean") {
    return noStoreJson(
      { error: "isAcceptingOrders boolean is required." },
      400
    );
  }

  const { data, error } = await auth.supabase.rpc(
    "toggle_canteen_accepting_orders",
    {
      p_canteen_id: auth.selectedCanteen.id,
      p_is_accepting_orders: body.isAcceptingOrders,
    }
  );

  if (error || !data) {
    const code = error?.code ?? "";
    const status = code === "42501" ? 403 : code === "P0002" ? 404 : 400;
    return noStoreJson(
      { error: error?.message ?? "Unable to update ordering toggle." },
      status
    );
  }

  return noStoreJson({ settings: data });
}

/**
 * Full operational schedule, capacity, and status update.
 */
export async function PUT(request: NextRequest) {
  let body: {
    canteenId?: unknown;
    isAcceptingOrders?: unknown;
    orderingStartTime?: unknown;
    orderingEndTime?: unknown;
    pickupStartTime?: unknown;
    pickupEndTime?: unknown;
    slotDurationMinutes?: unknown;
    maxOrdersPerSlot?: unknown;
    timezone?: unknown;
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

  if (typeof body.isAcceptingOrders !== "boolean") {
    return noStoreJson({ error: "Ordering status toggle is required." }, 400);
  }

  const orderingStart = normalizeTime(body.orderingStartTime);
  const orderingEnd = normalizeTime(body.orderingEndTime);
  const pickupStart = normalizeTime(body.pickupStartTime);
  const pickupEnd = normalizeTime(body.pickupEndTime);

  if (!orderingStart || !orderingEnd || !pickupStart || !pickupEnd) {
    return noStoreJson(
      { error: "Please provide valid ordering and pickup start/end times." },
      400
    );
  }

  const slotDuration = Number(body.slotDurationMinutes);
  const maxOrdersPerSlot = Number(body.maxOrdersPerSlot);

  if (
    !Number.isInteger(slotDuration) ||
    slotDuration <= 0 ||
    slotDuration > 180
  ) {
    return noStoreJson(
      { error: "Pickup slot duration must be a whole number between 1 and 180 minutes." },
      400
    );
  }

  if (
    !Number.isInteger(maxOrdersPerSlot) ||
    maxOrdersPerSlot <= 0 ||
    maxOrdersPerSlot > 500
  ) {
    return noStoreJson(
      { error: "Maximum orders per slot must be a positive whole number (1 to 500)." },
      400
    );
  }

  const timezone =
    typeof body.timezone === "string" && body.timezone.trim().length > 0
      ? body.timezone.trim()
      : "Asia/Kolkata";

  const { data, error } = await auth.supabase.rpc(
    "update_canteen_operational_settings",
    {
      p_canteen_id: auth.selectedCanteen.id,
      p_is_accepting_orders: body.isAcceptingOrders,
      p_ordering_start_time: orderingStart,
      p_ordering_end_time: orderingEnd,
      p_pickup_start_time: pickupStart,
      p_pickup_end_time: pickupEnd,
      p_slot_duration_minutes: slotDuration,
      p_max_orders_per_slot: maxOrdersPerSlot,
      p_timezone: timezone,
    }
  );

  if (error || !data) {
    const code = error?.code ?? "";
    const msg = error?.message ?? "Unable to save operational settings.";
    if (code === "P0001") {
      return noStoreJson(
        { error: msg, conflict: true, errorCode: "active_orders_conflict" },
        409
      );
    }
    if (code === "42501") {
      return noStoreJson({ error: msg }, 403);
    }
    return noStoreJson({ error: msg }, 400);
  }

  return noStoreJson({ settings: data });
}
