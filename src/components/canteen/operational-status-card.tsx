import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { ClockIcon } from "@/components/ui/icons";
import { Skeleton } from "@/components/ui/skeleton";
import { formatSqlTime } from "@/lib/canteen/format";
import type { CanteenOperationalStatus } from "@/types/canteen";

const REASON_LABELS: Record<CanteenOperationalStatus["reason"], string> = {
  open: "Manual ordering is enabled and within configured ordering hours.",
  paused_manually: "Ordering is manually paused in canteen settings.",
  outside_ordering_hours: "Current local time is outside configured ordering hours.",
  canteen_inactive: "This canteen is currently marked inactive.",
  settings_missing: "Canteen operational hours are not configured yet.",
};

export function OperationalStatusCard({
  status,
  isLoading,
  action,
}: {
  status: CanteenOperationalStatus | null;
  isLoading: boolean;
  action?: ReactNode;
}) {
  if (isLoading && !status) {
    return (
      <Card>
        <CardHeader>
          <Skeleton className="h-5 w-48" />
          <Skeleton className="mt-1 h-4 w-72" />
        </CardHeader>
        <CardContent>
          <div className="grid gap-3 sm:grid-cols-3">
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-16 w-full" />
          </div>
        </CardContent>
      </Card>
    );
  }

  if (!status) return null;

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle>Canteen Operational Status</CardTitle>
            <CardDescription>{REASON_LABELS[status.reason]}</CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <Badge tone={status.effective_accepting_orders ? "success" : "warning"}>
              <ClockIcon className="h-3.5 w-3.5" />
              {status.effective_accepting_orders ? "Accepting Orders" : "Orders Closed"}
            </Badge>
            {action}
          </div>
        </div>
      </CardHeader>
      <CardContent>
        <div className="grid gap-3 text-sm sm:grid-cols-3">
          <div className="rounded-xl border border-stone-200 bg-stone-50 p-3.5">
            <p className="text-xs font-medium text-stone-500">Manual Order Intake</p>
            <p className="mt-1 font-semibold text-stone-900">
              {status.is_accepting_orders ? "Enabled" : "Paused"}
            </p>
          </div>
          <div className="rounded-xl border border-stone-200 bg-stone-50 p-3.5">
            <p className="text-xs font-medium text-stone-500">Ordering Window</p>
            <p className="mt-1 font-mono text-sm font-semibold text-stone-900">
              {formatSqlTime(status.ordering_start_time)} –{" "}
              {formatSqlTime(status.ordering_end_time)}
            </p>
          </div>
          <div className="rounded-xl border border-stone-200 bg-stone-50 p-3.5">
            <p className="text-xs font-medium text-stone-500">
              Pickup Window ({status.timezone})
            </p>
            <p className="mt-1 font-mono text-sm font-semibold text-stone-900">
              {formatSqlTime(status.pickup_start_time)} –{" "}
              {formatSqlTime(status.pickup_end_time)}
            </p>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
