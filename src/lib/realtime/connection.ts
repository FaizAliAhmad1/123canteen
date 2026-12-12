export type RealtimeConnectionState = "live" | "reconnecting" | "offline";

export const REALTIME_FALLBACK_POLL_MS = 15_000;

export function mapSubscribeStatusToConnectionState(
  status: string,
  navigatorOnline = typeof navigator !== "undefined" ? navigator.onLine : true
): RealtimeConnectionState {
  if (!navigatorOnline) return "offline";
  if (status === "SUBSCRIBED") return "live";
  if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
    return "reconnecting";
  }
  return "reconnecting";
}
