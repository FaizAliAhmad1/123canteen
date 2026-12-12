import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { OrderStatus, PaymentStatus } from "@/types/canteen";

const ORDER_STATUS_CONFIG: Record<
  OrderStatus,
  { label: string; className: string }
> = {
  placed: {
    label: "New Order",
    className: "border-blue-200 bg-blue-50 text-blue-800",
  },
  accepted: {
    label: "Accepted",
    className: "border-purple-200 bg-purple-50 text-purple-800",
  },
  preparing: {
    label: "Preparing",
    className: "border-orange-200 bg-orange-50 text-orange-800",
  },
  ready_for_pickup: {
    label: "Ready for Pickup",
    className: "border-emerald-200 bg-emerald-50 text-emerald-800",
  },
  completed: {
    label: "Completed",
    className: "border-stone-300 bg-stone-100 text-stone-800",
  },
  cancelled: {
    label: "Cancelled",
    className: "border-red-200 bg-red-50 text-red-800",
  },
  rejected: {
    label: "Rejected",
    className: "border-red-200 bg-red-50 text-red-800",
  },
};

export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  const cfg = ORDER_STATUS_CONFIG[status] ?? ORDER_STATUS_CONFIG.placed;

  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold",
        cfg.className
      )}
    >
      {cfg.label}
    </span>
  );
}

export function PaymentStatusBadge({ status }: { status: PaymentStatus }) {
  return (
    <Badge tone={status === "paid" ? "success" : "warning"}>
      {status === "paid" ? "Paid" : "Unpaid"}
    </Badge>
  );
}
