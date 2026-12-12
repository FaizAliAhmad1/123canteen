import type { RealtimeConnectionState } from "@/lib/realtime/connection";
import { cn } from "@/lib/utils";

const STATUS_META: Record<
  RealtimeConnectionState,
  { label: string; dotClass: string; badgeClass: string; title: string }
> = {
  live: {
    label: "Live",
    dotClass: "bg-emerald-500",
    badgeClass: "border-emerald-200 bg-emerald-50 text-emerald-800",
    title: "Connected to live updates",
  },
  reconnecting: {
    label: "Reconnecting",
    dotClass: "bg-amber-500 animate-pulse",
    badgeClass: "border-amber-200 bg-amber-50 text-amber-800",
    title: "Live updates may be delayed while reconnecting; automatic refresh active",
  },
  offline: {
    label: "Offline",
    dotClass: "bg-red-500",
    badgeClass: "border-red-200 bg-red-50 text-red-800",
    title: "Internet connection lost; updates will resume when reconnected",
  },
};

export function RealtimeStatusBadge({
  state,
  className,
}: {
  state: RealtimeConnectionState;
  className?: string;
}) {
  const meta = STATUS_META[state];

  return (
    <span
      title={meta.title}
      aria-label={`Connection status: ${meta.label}`}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold",
        meta.badgeClass,
        className
      )}
    >
      <span className={cn("h-2 w-2 rounded-full", meta.dotClass)} aria-hidden="true" />
      <span>{meta.label}</span>
    </span>
  );
}
