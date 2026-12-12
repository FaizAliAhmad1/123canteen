const INR_FORMATTER = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function formatINR(amount: number): string {
  return INR_FORMATTER.format(Number.isFinite(amount) ? amount : 0);
}

/**
 * Formats an SQL TIME string (HH:MM:SS) into a readable 12-hour label like "08:00 AM".
 */
export function formatSqlTime(timeStr: string | null | undefined): string {
  if (!timeStr) return "--";
  const parts = timeStr.split(":");
  const hourNum = Number(parts[0]);
  const minuteNum = Number(parts[1] ?? "0");
  if (!Number.isFinite(hourNum) || !Number.isFinite(minuteNum)) return timeStr;

  const period = hourNum >= 12 ? "PM" : "AM";
  const h12 = hourNum % 12 === 0 ? 12 : hourNum % 12;
  return `${String(h12).padStart(2, "0")}:${String(minuteNum).padStart(2, "0")} ${period}`;
}

export function formatTimestampInTimezone(
  isoString: string | null | undefined,
  timezone = "Asia/Kolkata"
): string {
  if (!isoString) return "--";
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return "--";

  try {
    return new Intl.DateTimeFormat("en-IN", {
      timeZone: timezone,
      day: "2-digit",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    }).format(date);
  } catch {
    return date.toLocaleString("en-IN");
  }
}

export function formatTimeOnlyInTimezone(
  isoString: string | null | undefined,
  timezone = "Asia/Kolkata"
): string {
  if (!isoString) return "--";
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return "--";

  try {
    return new Intl.DateTimeFormat("en-IN", {
      timeZone: timezone,
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: true,
    }).format(date);
  } catch {
    return date.toLocaleTimeString("en-IN");
  }
}

function formatSlotTimeLabel(isoString: string, timezone = "Asia/Kolkata"): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return "--";

  try {
    return new Intl.DateTimeFormat("en-IN", {
      timeZone: timezone,
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    })
      .format(date)
      .replace(/\b(am|pm)\b/i, (m) => m.toUpperCase());
  } catch {
    return date.toLocaleTimeString("en-IN");
  }
}

export function formatPickupSlotRange(
  slotStartIso: string | null | undefined,
  slotEndIso: string | null | undefined,
  timezone = "Asia/Kolkata"
): string {
  if (!slotStartIso) return "--";
  const startLabel = formatSlotTimeLabel(slotStartIso, timezone);
  if (startLabel === "--") return "--";
  if (!slotEndIso) return startLabel;
  const endLabel = formatSlotTimeLabel(slotEndIso, timezone);
  return endLabel === "--" ? startLabel : `${startLabel} - ${endLabel}`;
}

export function formatPickupWindowFromStart(
  slotStartIso: string | null | undefined,
  slotDurationMinutes = 15,
  timezone = "Asia/Kolkata"
): string {
  if (!slotStartIso) return "--";
  const startDate = new Date(slotStartIso);
  if (Number.isNaN(startDate.getTime())) return "--";
  const duration = Number.isFinite(slotDurationMinutes) && slotDurationMinutes > 0
    ? slotDurationMinutes
    : 15;
  const endDate = new Date(startDate.getTime() + duration * 60 * 1000);
  return formatPickupSlotRange(startDate.toISOString(), endDate.toISOString(), timezone);
}

export function formatElapsedDuration(
  fromIso: string | null | undefined,
  referenceIso?: string | null
): string {
  if (!fromIso) return "--";
  const fromMs = new Date(fromIso).getTime();
  const refMs = referenceIso ? new Date(referenceIso).getTime() : Date.now();
  if (Number.isNaN(fromMs) || Number.isNaN(refMs)) return "--";

  const diffMins = Math.max(0, Math.floor((refMs - fromMs) / 60_000));
  if (diffMins < 1) return "Just now";
  if (diffMins < 60) return `${diffMins} min`;
  const hours = Math.floor(diffMins / 60);
  const mins = diffMins % 60;
  return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`;
}
