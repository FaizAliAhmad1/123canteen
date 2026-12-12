import { Badge } from "@/components/ui/badge";
import type { SupabaseHealthResult } from "@/types";

export function SupabaseStatusBadge({ health }: { health: SupabaseHealthResult }) {
  const tone = health.connected
    ? "success"
    : health.configured
      ? "warning"
      : "neutral";

  const label = health.connected
    ? "Supabase Connected"
    : health.configured
      ? "Supabase Check Pending"
      : "Supabase Env Not Set";

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Badge tone={tone}>
        <span
          className={`h-1.5 w-1.5 rounded-full ${
            health.connected
              ? "bg-emerald-500"
              : health.configured
                ? "bg-amber-500"
                : "bg-stone-400"
          }`}
        />
        {label}
      </Badge>
      {health.projectHost ? (
        <span className="font-mono text-xs text-stone-500">{health.projectHost}</span>
      ) : null}
    </div>
  );
}
