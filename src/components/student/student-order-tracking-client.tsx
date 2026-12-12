"use client";

import { useCallback, useEffect, useState } from "react";
import { CancelOrderModal } from "@/components/student/cancel-order-modal";
import { useStudentRealtime } from "@/components/student/student-realtime-context";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button, LinkButton } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  CheckCircleIcon,
  ClockIcon,
  RefreshCwIcon,
} from "@/components/ui/icons";
import {
  formatINR,
  formatPickupSlotRange,
  formatTimestampInTimezone,
} from "@/lib/canteen/format";
import { cn } from "@/lib/utils";
import type { StudentOrderRich, StudentOrderStatus } from "@/types/student";

function getStatusBannerCopy(status: StudentOrderStatus): {
  headline: string;
  description: string;
  tone: "warning" | "brand" | "success" | "neutral";
  extraCardClass: string;
} {
  switch (status) {
    case "placed":
      return {
        headline: "Order Placed",
        description:
          "Your order has been placed and is waiting for the canteen to accept it.",
        tone: "warning",
        extraCardClass: "border-amber-200 bg-amber-50/70",
      };
    case "accepted":
      return {
        headline: "Order Accepted",
        description: "The canteen has accepted your order.",
        tone: "brand",
        extraCardClass: "border-purple-200 bg-purple-50/70",
      };
    case "preparing":
      return {
        headline: "Preparing Food",
        description: "Your food is being prepared.",
        tone: "brand",
        extraCardClass: "border-orange-200 bg-orange-50/70",
      };
    case "ready_for_pickup":
      return {
        headline: "Ready for Pickup!",
        description:
          "Your order is ready! Show your order token at the canteen counter to collect your food.",
        tone: "success",
        extraCardClass:
          "border-emerald-300 bg-emerald-50/90 ring-1 ring-emerald-400/50",
      };
    case "completed":
      return {
        headline: "Order Collected Successfully",
        description:
          "Thank you! Your order has been paid for and collected at the canteen counter.",
        tone: "success",
        extraCardClass: "border-emerald-200 bg-emerald-50/70",
      };
    case "cancelled":
      return {
        headline: "Order Cancelled",
        description: "Your order has been cancelled.",
        tone: "neutral",
        extraCardClass: "border-red-200 bg-red-50/70",
      };
    case "rejected":
      return {
        headline: "Order Rejected",
        description: "The canteen was unable to accept your order.",
        tone: "neutral",
        extraCardClass: "border-red-200 bg-red-50/70",
      };
    default:
      return {
        headline: status,
        description: "Track your live order progress below.",
        tone: "neutral",
        extraCardClass: "border-stone-200 bg-white",
      };
  }
}

const TIMELINE_ORDER: StudentOrderStatus[] = [
  "placed",
  "accepted",
  "preparing",
  "ready_for_pickup",
  "completed",
];

function getStageTimestamp(
  order: StudentOrderRich,
  stage: StudentOrderStatus
): string | null {
  switch (stage) {
    case "placed":
      return order.created_at;
    case "accepted":
      return order.accepted_at;
    case "preparing":
      return order.preparing_at;
    case "ready_for_pickup":
      return order.ready_at;
    case "completed":
      return order.completed_at;
    default:
      return null;
  }
}

const STAGE_LABELS: Record<string, string> = {
  placed: "Order Placed",
  accepted: "Accepted",
  preparing: "Preparing",
  ready_for_pickup: "Ready for Pickup",
  completed: "Completed",
};

export function StudentOrderTrackingClient({
  initialOrder,
}: {
  initialOrder: StudentOrderRich;
}) {
  const [order, setOrder] = useState<StudentOrderRich>(initialOrder);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState<string | null>(null);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [isCancelling, setIsCancelling] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);

  const { ordersRevision, notifyLocalOrderUpdate } = useStudentRealtime();

  const fetchLatestOrder = useCallback(
    async (manual = false) => {
      if (manual) setIsRefreshing(true);
      setRefreshError(null);
      try {
        const res = await fetch(`/api/student/orders/${order.id}`, {
          cache: "no-store",
        });
        const json = (await res.json().catch(() => null)) as {
          order?: StudentOrderRich;
          error?: string;
        } | null;

        if (!res.ok || !json?.order) {
          if (manual) {
            setRefreshError(json?.error ?? "Unable to refresh order status.");
          }
          return;
        }

        const incoming = json.order;
        setOrder((prev) =>
          prev.updated_at && incoming.updated_at < prev.updated_at
            ? prev
            : incoming
        );
      } catch {
        if (manual) {
          setRefreshError("Network error while checking the latest order status.");
        }
      } finally {
        setIsRefreshing(false);
      }
    },
    [order.id]
  );

  useEffect(() => {
    if (ordersRevision > 0) {
      void fetchLatestOrder(false);
    }
  }, [ordersRevision, fetchLatestOrder]);

  async function handleConfirmCancel(reason: string) {
    if (isCancelling) return;
    setIsCancelling(true);
    setCancelError(null);

    try {
      const res = await fetch(`/api/student/orders/${order.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({
          action: "cancel",
          reason,
        }),
      });

      const json = (await res.json().catch(() => null)) as {
        order?: StudentOrderRich;
        error?: string;
        conflict?: boolean;
      } | null;

      if (!res.ok || !json?.order) {
        setCancelError(json?.error ?? "Unable to cancel this order.");
        if (json?.conflict) {
          await fetchLatestOrder(false);
        }
        return;
      }

      setOrder(json.order);
      setCancelOpen(false);
      notifyLocalOrderUpdate(order.id);
    } catch {
      setCancelError("Network failure while cancelling order. Please retry.");
    } finally {
      setIsCancelling(false);
    }
  }

  const timezone = order.timezone || "Asia/Kolkata";
  const pickupWindow = formatPickupSlotRange(
    order.requested_pickup_time,
    order.pickup_slot_end,
    timezone
  );
  const statusBanner = getStatusBannerCopy(order.order_status);
  const isTerminalCancelledOrRejected =
    order.order_status === "cancelled" || order.order_status === "rejected";
  const currentStageIdx = TIMELINE_ORDER.indexOf(order.order_status);

  return (
    <div className="space-y-4 pb-6">
      <Card className={cn("p-5 text-center", statusBanner.extraCardClass)}>
        <div className="flex items-center justify-between gap-2">
          <Badge tone={statusBanner.tone}>{statusBanner.headline}</Badge>
          <button
            type="button"
            onClick={() => void fetchLatestOrder(true)}
            disabled={isRefreshing}
            aria-label="Refresh order status"
            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-stone-200 bg-white px-2.5 text-xs font-medium text-stone-700 hover:bg-stone-50 disabled:opacity-50"
          >
            <RefreshCwIcon
              className={cn("h-3.5 w-3.5", isRefreshing && "animate-spin")}
            />
            <span>Refresh</span>
          </button>
        </div>

        <h1 className="mt-3 text-lg font-bold tracking-tight text-stone-900">
          {statusBanner.headline}
        </h1>
        <p className="mt-1 text-sm text-stone-700">{statusBanner.description}</p>

        {order.cancellation_reason && isTerminalCancelledOrRejected ? (
          <p className="mt-2 rounded-xl border border-red-200 bg-white px-3 py-2 text-xs font-medium text-red-800">
            Reason: {order.cancellation_reason}
          </p>
        ) : null}

        <div className="mt-4 rounded-2xl border border-stone-200 bg-white px-4 py-4 shadow-xs">
          <p className="text-[11px] font-semibold uppercase tracking-widest text-stone-500">
            Order Token
          </p>
          <p
            data-testid="order-token"
            className="mt-1 font-mono text-3xl font-extrabold tracking-wider text-brand-700 sm:text-4xl"
          >
            {order.order_number}
          </p>
          <p className="mt-1 text-xs font-medium text-stone-600">
            {order.canteen_name}
            {!order.canteen_is_active ? " (Archived / Inactive)" : ""}
          </p>

          {order.order_status === "completed" ? (
            <dl
              data-testid="completion-summary"
              className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 border-t border-stone-100 pt-3 text-xs sm:grid-cols-4"
            >
              <div>
                <dt className="text-stone-500">Payment Status</dt>
                <dd className="font-semibold text-emerald-700">
                  {order.payment_status === "paid" ? "Paid" : "Unpaid"}
                </dd>
              </div>
              <div>
                <dt className="text-stone-500">Payment Method</dt>
                <dd className="font-semibold text-stone-900">
                  {order.payment_method === "upi"
                    ? "UPI"
                    : order.payment_method === "cash"
                      ? "Cash"
                      : "--"}
                </dd>
              </div>
              <div>
                <dt className="text-stone-500">Amount Paid</dt>
                <dd className="font-mono font-bold text-stone-900">
                  {formatINR(Number(order.total_amount))}
                </dd>
              </div>
              <div>
                <dt className="text-stone-500">Collected At</dt>
                <dd className="font-mono text-stone-800">
                  {formatTimestampInTimezone(
                    order.completed_at ?? order.updated_at,
                    timezone
                  )}
                </dd>
              </div>
            </dl>
          ) : null}
        </div>
      </Card>

      {refreshError ? (
        <Alert tone="error" title="Could not refresh">
          <p>{refreshError}</p>
        </Alert>
      ) : null}

      {/* Timeline */}
      {!isTerminalCancelledOrRejected ? (
        <Card className="p-4">
          <h2 className="text-sm font-bold text-stone-900">Order Progress</h2>
          <ol className="mt-3 space-y-3" aria-label="Order tracking timeline">
            {TIMELINE_ORDER.map((stage, idx) => {
              const stageTs = getStageTimestamp(order, stage);
              const isCompleted = idx < currentStageIdx || (stage === "completed" && order.order_status === "completed");
              const isCurrent = stage === order.order_status && order.order_status !== "completed";

              return (
                <li key={stage} className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-2.5">
                    <span
                      className={cn(
                        "mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border text-[10px] font-bold",
                        isCompleted
                          ? "border-emerald-600 bg-emerald-600 text-white"
                          : isCurrent
                            ? "border-brand-600 bg-brand-50 text-brand-700 ring-2 ring-brand-500/20"
                            : "border-stone-300 bg-stone-50 text-stone-400"
                      )}
                    >
                      {isCompleted ? (
                        <CheckCircleIcon className="h-3.5 w-3.5" />
                      ) : (
                        idx + 1
                      )}
                    </span>
                    <div>
                      <p
                        className={cn(
                          "text-sm font-semibold",
                          isCurrent
                            ? "text-brand-800"
                            : isCompleted
                              ? "text-stone-900"
                              : "text-stone-400"
                        )}
                      >
                        {STAGE_LABELS[stage]}
                      </p>
                    </div>
                  </div>
                  <span className="font-mono text-xs text-stone-500">
                    {stageTs
                      ? formatTimestampInTimezone(stageTs, timezone)
                      : isCurrent
                        ? "In progress"
                        : "Pending"}
                  </span>
                </li>
              );
            })}
          </ol>
        </Card>
      ) : null}

      <Card className="p-4">
        <h2 className="text-sm font-bold text-stone-900">
          Pickup & Payment Details
        </h2>
        <dl className="mt-3 space-y-2.5 text-sm">
          <div className="flex items-center justify-between gap-2">
            <dt className="flex items-center gap-1.5 text-stone-500">
              <ClockIcon className="h-4 w-4" />
              <span>Pickup Time</span>
            </dt>
            <dd className="font-mono font-semibold text-stone-900">
              {pickupWindow}
            </dd>
          </div>

          <div className="flex items-center justify-between gap-2">
            <dt className="text-stone-500">Placed At</dt>
            <dd className="font-mono text-xs text-stone-700">
              {formatTimestampInTimezone(order.created_at, timezone)}
            </dd>
          </div>

          <div className="flex items-center justify-between gap-2">
            <dt className="text-stone-500">Payment</dt>
            <dd>
              <Badge tone={order.payment_status === "paid" ? "success" : "warning"}>
                {order.payment_status === "paid"
                  ? `Paid (${(order.payment_method ?? "counter").toUpperCase()})`
                  : "Pay at Pickup · Unpaid"}
              </Badge>
            </dd>
          </div>
        </dl>
      </Card>

      <Card className="p-4">
        <h2 className="text-sm font-bold text-stone-900">Ordered Items</h2>
        <ul className="mt-3 divide-y divide-stone-100">
          {(order.items ?? []).map((item) => (
            <li
              key={item.id}
              className="flex items-center justify-between gap-3 py-2.5 text-sm"
            >
              <div>
                <p className="font-medium text-stone-900">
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
      </Card>

      <div className="flex flex-col gap-2.5 sm:flex-row">
        {order.order_status === "placed" ? (
          <Button
            type="button"
            variant="outline"
            size="lg"
            onClick={() => {
              setCancelError(null);
              setCancelOpen(true);
            }}
            className="min-h-[48px] flex-1 border-red-200 text-red-700 hover:bg-red-50"
          >
            Cancel Order
          </Button>
        ) : null}

        <LinkButton
          href="/student/orders"
          variant="outline"
          size="lg"
          className="min-h-[48px] flex-1"
        >
          All My Orders
        </LinkButton>

        <LinkButton
          href="/student"
          variant="primary"
          size="lg"
          className="min-h-[48px] flex-1"
        >
          Continue Browsing
        </LinkButton>
      </div>

      <CancelOrderModal
        open={cancelOpen}
        orderNumber={order.order_number}
        isSubmitting={isCancelling}
        errorMessage={cancelError}
        onClose={() => setCancelOpen(false)}
        onConfirm={(reason) => void handleConfirmCancel(reason)}
      />
    </div>
  );
}
