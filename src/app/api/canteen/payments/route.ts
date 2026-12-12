import { type NextRequest } from "next/server";
import { noStoreJson, requireCanteenApiAuth } from "@/lib/canteen/api-auth";
import type { CanteenPaymentHistoryPayload } from "@/types/canteen";

export const dynamic = "force-dynamic";

const ALLOWED_PRESETS = new Set([
  "today",
  "yesterday",
  "last_7_days",
  "custom",
  "all",
]);
const ALLOWED_METHODS = new Set(["all", "cash", "upi"]);
const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  const requestedCanteenId = sp.get("canteenId");

  const auth = await requireCanteenApiAuth(requestedCanteenId);
  if (!auth.ok) return auth.response;

  const presetRaw = sp.get("datePreset")?.trim() ?? "today";
  const datePreset = ALLOWED_PRESETS.has(presetRaw) ? presetRaw : "today";

  const dateFromRaw = sp.get("dateFrom")?.trim() ?? "";
  const dateToRaw = sp.get("dateTo")?.trim() ?? "";
  const dateFrom = ISO_DATE_REGEX.test(dateFromRaw) ? dateFromRaw : undefined;
  const dateTo = ISO_DATE_REGEX.test(dateToRaw) ? dateToRaw : undefined;

  const methodRaw = sp.get("paymentMethod")?.trim() ?? "all";
  const paymentMethod = ALLOWED_METHODS.has(methodRaw) ? methodRaw : "all";

  const search = sp.get("search")?.trim() || undefined;
  const limitRaw = Number(sp.get("limit") ?? "20");
  const offsetRaw = Number(sp.get("offset") ?? "0");
  const limit = Number.isInteger(limitRaw)
    ? Math.min(Math.max(limitRaw, 1), 100)
    : 20;
  const offset = Number.isInteger(offsetRaw) ? Math.max(offsetRaw, 0) : 0;

  const { data, error } = await auth.supabase.rpc(
    "get_canteen_payment_history",
    {
      p_canteen_id: auth.selectedCanteen.id,
      p_date_preset: datePreset,
      p_date_from: dateFrom,
      p_date_to: dateTo,
      p_payment_method: paymentMethod,
      p_search: search,
      p_limit: limit,
      p_offset: offset,
    }
  );

  if (error || !data) {
    return noStoreJson(
      { error: error?.message ?? "Unable to load payment history." },
      error?.code === "42501" ? 403 : 500
    );
  }

  return noStoreJson({
    history: data as unknown as CanteenPaymentHistoryPayload,
    fetchedAt: new Date().toISOString(),
  });
}
