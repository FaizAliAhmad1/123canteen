"use client";

import Link from "next/link";
import { useStudentRealtime } from "@/components/student/student-realtime-context";
import { Badge } from "@/components/ui/badge";
import { ArrowRightIcon, ClockIcon, TicketIcon } from "@/components/ui/icons";
import { formatINR, formatPickupSlotRange } from "@/lib/canteen/format";
import { cn } from "@/lib/utils";
import type { StudentOrderRich, StudentOrderStatus } from "@/types/student";

function statusSummary(status: StudentOrderStatus): {
  label: string;
  tone: "warning" | "brand" | "success";
} {
  switch (status) {
    case "ready_for_pickup":
      return { label: "Ready for Pickup", tone: "success" };
    case "preparing":
      return { label: "Preparing", tone: "brand" };
    case "accepted":
      return { label: "Accepted", tone: "brand" };
    default:
      return { label: "Waiting Acceptance", tone: "warning" };
  }
}

export function ActiveOrdersBanner() {
  const { activeOrders, isLoadingActiveOrders } = useStudentRealtime();

  if (isLoadingActiveOrders || activeOrders.length === 0) {
    return null;
  }

  const topOrder = activeOrders[0];
  const extraCount = activeOrders.length - 1;

  return (
    <section aria-label="Active orders summary" className="space-y-2">
      <div className="flex items-center justify-between gap-2 px-0.5">
        <h2 className="text-xs font-bold uppercase tracking-wide text-stone-600">
          {activeOrders.length === 1
            ? "Your Active Order"
            : `Your Active Orders (${activeOrders.length})`}
        </h2>
        <Link
          href="/student/orders"
          className="text-xs font-semibold text-brand-700 hover:text-brand-800"
        >
          {extraCount > 0 ? "View All Active" : "Track Orders"}
        </Link>
      </div>

      <div className="space-y-2">
        {activeOrders.slice(0, 2).map((order: StudentOrderRich) => {
          const isReady = order.order_status === "ready_for_pickup";
          const meta = statusSummary(order.order_status);
          const pickupLabel = formatPickupSlotRange(
            order.requested_pickup_time,
            order.pickup_slot_end,
            order.timezone
          );

          return (
            <div
              key={order.id}
              className={cn(
                "flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-3.5 shadow-card transition-colors",
                isReady
                  ? "border-emerald-300 bg-emerald-50/90 ring-1 ring-emerald-400/40"
                  : "border-stone-200 bg-white"
              )}
            >
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 font-mono text-sm font-extrabold text-stone-900">
                    <TicketIcon className="h-4 w-4 text-brand-600" />
                    {order.order_number}
                  </span>
                  <Badge tone={meta.tone}>{meta.label}</Badge>
                </div>

                <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-stone-600">
                  <span className="inline-flex items-center gap-1 font-mono">
                    <ClockIcon className="h-3.5 w-3.5" />
                    {pickupLabel}
                  </span>
                  <span className="font-mono font-semibold text-stone-800">
                    {formatINR(Number(order.total_amount))}
                  </span>
                </div>
              </div>

              <Link
                href={`/student/orders/${order.id}`}
                className={cn(
                  "inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold transition-colors",
                  isReady
                    ? "bg-emerald-700 text-white hover:bg-emerald-800"
                    : "bg-brand-600 text-white hover:bg-brand-700"
                )}
              >
                <span>View Order</span>
                <ArrowRightIcon className="h-3.5 w-3.5" />
              </Link>
            </div>
          );
        })}

        {activeOrders.length > 2 ? (
          <div className="text-right">
            <Link
              href="/student/orders"
              className="text-xs font-semibold text-brand-700 hover:text-brand-800"
            >
              + {activeOrders.length - 2} more active order(s) · View All
            </Link>
          </div>
        ) : null}
      </div>

      {topOrder.order_status === "ready_for_pickup" ? (
        <p className="px-0.5 text-[11px] font-medium text-emerald-800">
          Show token {topOrder.order_number} at the pickup counter to collect your
          order and pay at pickup.
        </p>
      ) : null}
    </section>
  );
}
