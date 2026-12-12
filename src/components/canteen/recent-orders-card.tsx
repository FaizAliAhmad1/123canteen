import { LinkButton } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { ArrowRightIcon, ClipboardListIcon } from "@/components/ui/icons";
import { Skeleton } from "@/components/ui/skeleton";
import {
  OrderStatusBadge,
  PaymentStatusBadge,
} from "@/components/canteen/status-badge";
import { formatINR, formatTimestampInTimezone } from "@/lib/canteen/format";
import type { RecentOrderSummary } from "@/types/canteen";

function formatOrderItems(items: RecentOrderSummary["items"]): string {
  if (!items || items.length === 0) return "No items recorded";
  return items.map((item) => `${item.quantity}x ${item.item_name}`).join(", ");
}

export function RecentOrdersCard({
  orders,
  timezone,
  isLoading,
}: {
  orders: RecentOrderSummary[] | null;
  timezone: string;
  isLoading: boolean;
}) {
  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle>Recent Orders</CardTitle>
            <CardDescription>
              10 most recently placed orders.
            </CardDescription>
          </div>
          <LinkButton href="/canteen/orders" variant="outline" size="sm">
            <span>View All Orders</span>
            <ArrowRightIcon className="h-4 w-4" />
          </LinkButton>
        </div>
      </CardHeader>

      <CardContent>
        {isLoading && !orders ? (
          <div className="space-y-3">
            {Array.from({ length: 4 }).map((_, idx) => (
              <Skeleton key={idx} className="h-16 w-full" />
            ))}
          </div>
        ) : !orders || orders.length === 0 ? (
          <EmptyState
            icon={<ClipboardListIcon className="h-6 w-6" />}
            title="No orders received yet"
            description="Orders placed by students for this canteen will appear here once ordering is active."
          />
        ) : (
          <>
            {/* Mobile / Small Tablet Cards */}
            <div className="space-y-3 md:hidden">
              {orders.map((order) => (
                <div
                  key={order.id}
                  className="rounded-xl border border-stone-200 bg-stone-50/70 p-3.5 text-sm"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono font-bold text-stone-900">
                      {order.order_number}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <OrderStatusBadge status={order.order_status} />
                      <PaymentStatusBadge status={order.payment_status} />
                    </div>
                  </div>
                  <p className="mt-1.5 font-medium text-stone-900">
                    {order.student_name}
                  </p>
                  <p className="mt-1 text-xs text-stone-600">
                    {formatOrderItems(order.items)}
                  </p>
                  <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-stone-200 pt-2 text-xs text-stone-600">
                    <span className="font-mono text-sm font-semibold text-stone-900">
                      {formatINR(Number(order.total_amount))}
                    </span>
                    <div className="text-right">
                      <p>Ordered: {formatTimestampInTimezone(order.created_at, timezone)}</p>
                      <p>
                        Pickup:{" "}
                        {order.requested_pickup_time
                          ? formatTimestampInTimezone(order.requested_pickup_time, timezone)
                          : "Not specified"}
                      </p>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop & Tablet Table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-stone-200 text-xs font-semibold uppercase tracking-wide text-stone-500">
                    <th className="py-2.5 pr-4">Order</th>
                    <th className="py-2.5 pr-4">Student</th>
                    <th className="py-2.5 pr-4">Items</th>
                    <th className="py-2.5 pr-4">Total</th>
                    <th className="py-2.5 pr-4">Ordered</th>
                    <th className="py-2.5 pr-4">Pickup</th>
                    <th className="py-2.5 pr-4">Status</th>
                    <th className="py-2.5">Payment</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {orders.map((order) => (
                    <tr key={order.id} className="align-top hover:bg-stone-50/70">
                      <td className="whitespace-nowrap py-3 pr-4 font-mono font-semibold text-stone-900">
                        {order.order_number}
                      </td>
                      <td className="whitespace-nowrap py-3 pr-4 font-medium text-stone-800">
                        {order.student_name}
                      </td>
                      <td className="max-w-xs py-3 pr-4 text-xs leading-relaxed text-stone-600">
                        {formatOrderItems(order.items)}
                      </td>
                      <td className="whitespace-nowrap py-3 pr-4 font-mono font-semibold text-stone-900">
                        {formatINR(Number(order.total_amount))}
                      </td>
                      <td className="whitespace-nowrap py-3 pr-4 text-xs text-stone-600">
                        {formatTimestampInTimezone(order.created_at, timezone)}
                      </td>
                      <td className="whitespace-nowrap py-3 pr-4 text-xs text-stone-600">
                        {order.requested_pickup_time
                          ? formatTimestampInTimezone(order.requested_pickup_time, timezone)
                          : "Not specified"}
                      </td>
                      <td className="whitespace-nowrap py-3 pr-4">
                        <OrderStatusBadge status={order.order_status} />
                      </td>
                      <td className="whitespace-nowrap py-3">
                        <PaymentStatusBadge status={order.payment_status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
