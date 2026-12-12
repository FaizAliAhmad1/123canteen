import { type NextRequest } from "next/server";
import { noStoreJson, requireCanteenApiAuth } from "@/lib/canteen/api-auth";
import type { CanteenOrdersWorkspacePayload } from "@/types/canteen";

export const dynamic = "force-dynamic";

const ALLOWED_STATUS_FILTERS = new Set([
  "all",
  "placed",
  "accepted",
  "preparing",
  "ready_for_pickup",
  "completed",
  "cancelled",
  "rejected",
]);

const ALLOWED_DATE_PRESETS = new Set([
  "today",
  "yesterday",
  "last_7_days",
  "custom",
  "all",
]);

const ALLOWED_SORTS = new Set([
  "pickup_asc",
  "oldest",
  "newest",
  "ready_desc",
]);

const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  const requestedCanteenId = sp.get("canteenId");

  const auth = await requireCanteenApiAuth(requestedCanteenId);
  if (!auth.ok) return auth.response;

  const statusParam = sp.get("status")?.trim() ?? "placed";
  const status = ALLOWED_STATUS_FILTERS.has(statusParam) ? statusParam : "placed";

  const search = sp.get("search")?.trim() ?? null;

  const presetParam = sp.get("datePreset")?.trim() ?? "today";
  const datePreset = ALLOWED_DATE_PRESETS.has(presetParam) ? presetParam : "today";

  const dateFromRaw = sp.get("dateFrom")?.trim() ?? "";
  const dateToRaw = sp.get("dateTo")?.trim() ?? "";
  const dateFrom = ISO_DATE_REGEX.test(dateFromRaw) ? dateFromRaw : null;
  const dateTo = ISO_DATE_REGEX.test(dateToRaw) ? dateToRaw : null;

  const pickupSlotRaw = sp.get("pickupSlotStart")?.trim() ?? "";
  let pickupSlotStart: string | null = null;
  if (pickupSlotRaw) {
    const parsed = new Date(pickupSlotRaw);
    if (Number.isNaN(parsed.getTime())) {
      return noStoreJson({ error: "Invalid pickup slot filter timestamp." }, 400);
    }
    pickupSlotStart = parsed.toISOString();
  }

  const sortParam = sp.get("sort")?.trim() ?? "pickup_asc";
  const sort = ALLOWED_SORTS.has(sortParam) ? sortParam : "pickup_asc";

  const limitRaw = Number(sp.get("limit") ?? "25");
  const offsetRaw = Number(sp.get("offset") ?? "0");
  const limit = Number.isInteger(limitRaw)
    ? Math.min(Math.max(limitRaw, 1), 100)
    : 25;
  const offset = Number.isInteger(offsetRaw) ? Math.max(offsetRaw, 0) : 0;

  const { data, error } = await auth.supabase.rpc(
    "get_canteen_orders_workspace",
    {
      p_canteen_id: auth.selectedCanteen.id,
      p_status: status,
      p_search: search || undefined,
      p_date_preset: datePreset,
      p_date_from: dateFrom ?? undefined,
      p_date_to: dateTo ?? undefined,
      p_pickup_slot_start: pickupSlotStart ?? undefined,
      p_sort: sort,
      p_limit: limit,
      p_offset: offset,
    }
  );

  if (error || !data) {
    return noStoreJson(
      { error: error?.message ?? "Unable to load canteen orders from Supabase." },
      error?.code === "42501" ? 403 : 500
    );
  }

  return noStoreJson({
    workspace: data as unknown as CanteenOrdersWorkspacePayload,
    fetchedAt: new Date().toISOString(),
  });
}
