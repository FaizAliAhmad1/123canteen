"use client";

import { useEffect } from "react";
import {
  OrderStatusBadge,
  PaymentStatusBadge,
} from "@/components/canteen/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ClockIcon, XIcon } from "@/components/ui/icons";
import {
  formatINR,
  formatPickupSlotRange,
  formatTimestampInTimezone,
} from "@/lib/canteen/format";
import type { CanteenOrderDetail, OrderStatus } from "@/types/canteen";

interface OrderDetailDrawerProps {
  order: CanteenOrderDetail | null;
  timezone: string;
  isBusy: boolean;
  onClose: () => void;
  onTransition: (order: CanteenOrderDetail, targetStatus: OrderStatus) => void;
  onOpenReasonModal: (order: CanteenOrderDetail, mode: "reject" | "cancel") => void;
}

export function OrderDetailDrawer({
  order,
  timezone,
  isBusy,
  onClose,
  onTransition,
  onOpenReasonModal,
}: OrderDetailDrawerProps) {
  useEffect(() => {
    if (!order) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [order, onClose]);

  if (!order) return null;

  const pickupWindow = formatPickupSlotRange(
    order.requested_pickup_time,
    order.pickup_slot_end,
    timezone
  );

  const timelineEvents = [
    { label: "Order Placed", value: order.created_at },
    { label: "Order Accepted", value: order.accepted_at },
    { label: "Preparation Started", value: order.preparing_at },
    { label: "Ready for Pickup", value: order.ready_at },
    { label: "Completed", value: order.completed_at },
    { label: "Payment Collected", value: order.paid_at },
  ];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Order details for ${order.order_number}`}
      className="fixed inset-0 z-50 flex justify-end bg-stone-900/50"
    >
      <div className="fixed inset-0" aria-hidden="true" onClick={onClose} />

      <aside className="relative z-10 flex h-full w-full max-w-lg flex-col bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-stone-200 px-5 py-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">
              Order Details
            </p>
            <h2 className="font-mono text-2xl font-extrabold text-stone-900">
              {order.order_number}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close order details"
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-stone-200 text-stone-600 hover:bg-stone-100"
          >
            <XIcon className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          {/* Status + Pickup Banner */}
          <div className="rounded-2xl border border-stone-200 bg-stone-50 p-4">
            <div className="flex flex-wrap items-center gap-2">
              <OrderStatusBadge status={order.order_status} />
              <PaymentStatusBadge status={order.payment_status} />
              {order.is_overdue ? (
                <Badge tone="warning">Past Pickup Window</Badge>
              ) : order.is_approaching ? (
                <Badge tone="brand">Pickup Soon</Badge>
              ) : null}
            </div>
            <div className="mt-3 flex items-center gap-2 text-sm font-semibold text-stone-900">
              <ClockIcon className="h-4 w-4 text-brand-600" />
              <span>Pickup Window: {pickupWindow}</span>
            </div>
            {order.cancellation_reason ? (
              <p className="mt-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-800">
                Reason: {order.cancellation_reason}
              </p>
            ) : null}
          </div>

          {/* Student & Order Metadata */}
          <div className="rounded-2xl border border-stone-200 p-4">
            <h3 className="text-xs font-bold uppercase tracking-wide text-stone-500">
              Student & Payment Information
            </h3>
            <dl className="mt-3 space-y-2 text-sm">
              <div className="flex justify-between gap-3">
                <dt className="text-stone-500">Student Name</dt>
                <dd className="font-semibold text-stone-900">{order.student_name}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-stone-500">College</dt>
                <dd className="text-right font-medium text-stone-800">
                  {order.college_name}
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-stone-500">Payment Method</dt>
                <dd className="font-medium text-stone-800">
                  {order.payment_method
                    ? order.payment_method.toUpperCase()
                    : "Pay at Pickup (Pending)"}
                </dd>
              </div>
            </dl>
          </div>

          {/* Historical Order Items */}
          <div className="rounded-2xl border border-stone-200 p-4">
            <h3 className="text-xs font-bold uppercase tracking-wide text-stone-500">
              Ordered Food Items
            </h3>
            <ul className="mt-3 divide-y divide-stone-100">
              {order.items.map((item) => (
                <li
                  key={item.id}
                  className="flex items-center justify-between gap-3 py-2.5 text-sm"
                >
                  <div>
                    <p className="font-semibold text-stone-900">
                      {item.item_name}{" "}
                      <span className="font-mono text-xs text-stone-500">
                        × {item.quantity}
                      </span>
                    </p>
                    <p className="font-mono text-xs text-stone-500">
                      {formatINR(Number(item.unit_price))} each
                    </p>
                  </div>
                  <span className="font-mono font-semibold text-stone-900">
                    {formatINR(Number(item.subtotal))}
                  </span>
                </li>
              ))}
            </ul>
            <div className="mt-2 flex items-center justify-between border-t border-stone-200 pt-3 text-base font-bold text-stone-900">
              <span>Total Payable</span>
              <span className="font-mono">{formatINR(Number(order.total_amount))}</span>
            </div>
          </div>

          {/* Order Timeline */}
          <div className="rounded-2xl border border-stone-200 p-4">
            <h3 className="text-xs font-bold uppercase tracking-wide text-stone-500">
              Order Timeline ({timezone})
            </h3>
            <dl className="mt-3 space-y-2 text-xs">
              {timelineEvents.map((ev) => (
                <div key={ev.label} className="flex justify-between gap-3">
                  <dt className="text-stone-500">{ev.label}</dt>
                  <dd className="font-mono font-medium text-stone-800">
                    {ev.value
                      ? formatTimestampInTimezone(ev.value, timezone)
                      : "Pending"}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        </div>

        {/* Action Footer */}
        <div className="border-t border-stone-200 bg-stone-50 px-5 py-4">
          {order.order_status === "placed" ? (
            <div className="flex gap-2.5">
              <Button
                type="button"
                variant="outline"
                disabled={isBusy}
                onClick={() => onOpenReasonModal(order, "reject")}
                className="min-h-[44px] flex-1 border-red-200 text-red-700 hover:bg-red-50"
              >
                Reject Order
              </Button>
              <Button
                type="button"
                variant="primary"
                disabled={isBusy}
                onClick={() => onTransition(order, "accepted")}
                className="min-h-[44px] flex-1"
              >
                {isBusy ? "Updating..." : "Accept Order"}
              </Button>
            </div>
          ) : order.order_status === "accepted" ? (
            <div className="flex gap-2.5">
              <Button
                type="button"
                variant="outline"
                disabled={isBusy}
                onClick={() => onOpenReasonModal(order, "cancel")}
                className="min-h-[44px] flex-1 border-red-200 text-red-700 hover:bg-red-50"
              >
                Cancel Order
              </Button>
              <Button
                type="button"
                variant="primary"
                disabled={isBusy}
                onClick={() => onTransition(order, "preparing")}
                className="min-h-[44px] flex-1"
              >
                {isBusy ? "Updating..." : "Start Preparing"}
              </Button>
            </div>
          ) : order.order_status === "preparing" ? (
            <Button
              type="button"
              variant="primary"
              disabled={isBusy}
              onClick={() => onTransition(order, "ready_for_pickup")}
              className="min-h-[44px] w-full bg-emerald-600 hover:bg-emerald-700"
            >
              {isBusy ? "Updating..." : "Mark as Ready"}
            </Button>
          ) : order.order_status === "ready_for_pickup" ? (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-center text-xs font-semibold text-emerald-800">
              Order Ready · Waiting for Collection ·{" "}
              {order.payment_status === "unpaid" ? "Payment Pending" : "Paid"}
            </div>
          ) : (
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              className="min-h-[44px] w-full"
            >
              Close
            </Button>
          )}
        </div>
      </aside>
    </div>
  );
}
