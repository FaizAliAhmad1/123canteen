import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { formatINR } from "@/lib/canteen/format";
import type { CanteenDashboardStats } from "@/types/canteen";

interface SummaryCardItem {
  label: string;
  value: string | number;
  hint: string;
  highlight?: "brand" | "success" | "warning";
}

export function DashboardSummaryGrid({
  summary,
  isLoading,
}: {
  summary: CanteenDashboardStats | null;
  isLoading: boolean;
}) {
  if (isLoading && !summary) {
    return (
      <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 8 }).map((_, idx) => (
          <Card key={idx}>
            <CardHeader className="pb-2">
              <Skeleton className="h-4 w-28" />
              <Skeleton className="mt-2 h-8 w-20" />
            </CardHeader>
            <CardContent className="pt-0">
              <Skeleton className="h-3.5 w-36" />
            </CardContent>
          </Card>
        ))}
      </div>
    );
  }

  if (!summary) return null;

  const cards: SummaryCardItem[] = [
    {
      label: "Today's Orders",
      value: summary.today_orders,
      hint:
        summary.today_orders === 0
          ? "No orders placed today"
          : "Orders placed today",
    },
    {
      label: "Pending Orders",
      value: summary.pending_orders,
      hint: "Awaiting canteen acceptance",
      highlight: summary.pending_orders > 0 ? "warning" : undefined,
    },
    {
      label: "Accepted Orders",
      value: summary.accepted_orders,
      hint: "Waiting for preparation",
    },
    {
      label: "Preparing",
      value: summary.preparing_orders,
      hint: "Currently being prepared",
      highlight: summary.preparing_orders > 0 ? "brand" : undefined,
    },
    {
      label: "Ready for Pickup",
      value: summary.ready_for_pickup_orders,
      hint: "Waiting at pickup counter",
      highlight: summary.ready_for_pickup_orders > 0 ? "success" : undefined,
    },
    {
      label: "Completed Orders",
      value: summary.completed_today_orders,
      hint:
        summary.completed_today_orders === 0
          ? "No orders completed today"
          : "Handed over today",
    },
    {
      label: "Today's Revenue",
      value: formatINR(Number(summary.today_revenue)),
      hint: "Collected counter payments today",
      highlight: Number(summary.today_revenue) > 0 ? "success" : undefined,
    },
    {
      label: "Unavailable Items",
      value: summary.unavailable_items,
      hint:
        summary.total_items === 0
          ? "No menu items configured yet"
          : `Out of ${summary.total_items} menu items`,
      highlight: summary.unavailable_items > 0 ? "warning" : undefined,
    },
  ];

  return (
    <div className="space-y-4">
      <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map((card) => (
          <Card
            key={card.label}
            className={
              card.highlight === "brand"
                ? "border-brand-200 bg-brand-50/30"
                : card.highlight === "success"
                  ? "border-emerald-200 bg-emerald-50/30"
                  : card.highlight === "warning"
                    ? "border-amber-200 bg-amber-50/30"
                    : undefined
            }
          >
            <CardHeader className="pb-1.5">
              <CardDescription className="text-xs font-medium uppercase tracking-wide text-stone-500">
                {card.label}
              </CardDescription>
              <CardTitle className="font-mono text-2xl font-bold text-stone-900">
                {card.value}
              </CardTitle>
            </CardHeader>
            <CardContent className="pt-0">
              <p className="text-xs text-stone-500">{card.hint}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Daily Payment Breakdown Summary */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-bold text-stone-900">
            Daily Payment & Collection Summary
          </CardTitle>
          <CardDescription>
            Revenue counted strictly from payments collected today (unpaid and cancelled/rejected orders excluded).
          </CardDescription>
        </CardHeader>
        <CardContent>
          <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3">
              <dt className="text-xs font-medium text-emerald-800">
                Total Collected Today
              </dt>
              <dd className="mt-1 font-mono text-lg font-extrabold text-emerald-950">
                {formatINR(Number(summary.today_revenue))}
              </dd>
            </div>
            <div className="rounded-xl border border-stone-200 bg-stone-50 p-3">
              <dt className="text-xs font-medium text-stone-600">Cash Payments</dt>
              <dd className="mt-1 font-mono text-lg font-bold text-stone-900">
                {formatINR(Number(summary.today_cash_revenue ?? 0))}
              </dd>
            </div>
            <div className="rounded-xl border border-stone-200 bg-stone-50 p-3">
              <dt className="text-xs font-medium text-stone-600">Direct UPI Payments</dt>
              <dd className="mt-1 font-mono text-lg font-bold text-stone-900">
                {formatINR(Number(summary.today_upi_revenue ?? 0))}
              </dd>
            </div>
            <div className="rounded-xl border border-stone-200 bg-stone-50 p-3">
              <dt className="text-xs font-medium text-stone-600">Paid Orders Today</dt>
              <dd className="mt-1 font-mono text-lg font-bold text-stone-900">
                {summary.today_paid_orders ?? 0}
              </dd>
            </div>
            <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-3">
              <dt className="text-xs font-medium text-amber-800">
                Outstanding Ready Orders
              </dt>
              <dd className="mt-1 font-mono text-lg font-bold text-amber-950">
                {formatINR(Number(summary.ready_unpaid_amount ?? 0))}
              </dd>
            </div>
          </dl>
        </CardContent>
      </Card>
    </div>
  );
}
