import type { CanteenSummary } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

export const SELECTED_CANTEEN_COOKIE = "campusbite_selected_canteen";
export const SELECTED_STUDENT_CANTEEN_COOKIE = "campusbite_student_canteen";

export function resolveSelectedCanteen(
  activeCanteens: CanteenSummary[],
  requestedCanteenId?: string | null,
  cookieCanteenId?: string | null
): { authorized: boolean; selectedCanteen: CanteenSummary | null } {
  if (activeCanteens.length === 0) {
    return { authorized: false, selectedCanteen: null };
  }

  if (requestedCanteenId) {
    const matched = activeCanteens.find((c) => c.id === requestedCanteenId);
    if (!matched) {
      return { authorized: false, selectedCanteen: null };
    }
    return { authorized: true, selectedCanteen: matched };
  }

  if (cookieCanteenId) {
    const fromCookie = activeCanteens.find((c) => c.id === cookieCanteenId);
    if (fromCookie) {
      return { authorized: true, selectedCanteen: fromCookie };
    }
  }

  return { authorized: true, selectedCanteen: activeCanteens[0] };
}

function getLocalTimeHHMMSS(timezone: string): string {
  try {
    const formatter = new Intl.DateTimeFormat("en-GB", {
      timeZone: timezone,
      hour12: false,
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    return formatter.format(new Date());
  } catch {
    const formatter = new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Kolkata",
      hour12: false,
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    return formatter.format(new Date());
  }
}

export async function getCanteenTopbarStatus(
  canteen: CanteenSummary
): Promise<{ effectiveAcceptingOrders: boolean }> {
  const supabase = await createClient();
  const { data: settings } = await supabase
    .from("canteen_settings")
    .select(
      "is_accepting_orders, ordering_start_time, ordering_end_time, timezone"
    )
    .eq("canteen_id", canteen.id)
    .maybeSingle();

  if (!settings || !canteen.is_active || !settings.is_accepting_orders) {
    return { effectiveAcceptingOrders: false };
  }

  const tz = settings.timezone?.trim() || "Asia/Kolkata";
  const localTime = getLocalTimeHHMMSS(tz);
  const inWindow =
    localTime >= settings.ordering_start_time &&
    localTime <= settings.ordering_end_time;

  return { effectiveAcceptingOrders: inWindow };
}
