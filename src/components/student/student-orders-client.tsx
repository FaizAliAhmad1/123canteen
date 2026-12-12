"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { CancelOrderModal } from "@/components/student/cancel-order-modal";
import { useStudentRealtime } from "@/components/student/student-realtime-context";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button, LinkButton } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import {
  ClockIcon,
  RefreshCwIcon,
  TicketIcon,
} from "@/components/ui/icons";
import { Skeleton } from "@/components/ui/skeleton";
import {
  formatINR,
  formatPickupSlotRange,
  formatTimestampInTimezone,
} from "@/lib/canteen/format";
import { cn } from "@/lib/utils";
import type {
  StudentHistoryDateRange,
  StudentHistoryStatusFilter,
  StudentOrderRich,
  StudentOrdersFeedPayload,
  StudentOrderStatus,
} from "@/types/student";

const HISTORY_PAGE_SIZE = 15;

function statusBadgeConfig(status: StudentOrderStatus): {
  label: string;
  tone: "warning" | "brand" | "success" | "neutral";
  extraClass?: string;
} {
  switch (status) {
    case "placed":
      return { label: "Placed", tone: "warning" };
    case "accepted":
      return { label: "Accepted", tone: "brand" };
    case "preparing":
      return { label: "Preparing", tone: "brand" };
    case "ready_for_pickup":
      return { label: "Ready for Pickup", tone: "success" };
    case "completed":
      return { label: "Completed", tone: "neutral" };
    case "cancelled":
      return {
        label: "Cancelled",
        tone: "neutral",
        extraClass: "border-red-200 bg-red-50 text-red-700",
      };
    case "rejected":
      return {
        label: "Rejected",
        tone: "neutral",
        extraClass: "border-rose-200 bg-rose-50 text-rose-700",
      };
    default:
      return { label: status, tone: "neutral" };
  }
}

export function StudentOrdersClient() {
  const { ordersRevision, notifyLocalOrderUpdate } = useStudentRealtime();

  const [historyStatus, setHistoryStatus] =
    useState<StudentHistoryStatusFilter>("all");
  const [dateRange, setDateRange] = useState<StudentHistoryDateRange>("all");

  const [activeOrders, setActiveOrders] = useState<StudentOrderRich[]>([]);
  const [historyOrders, setHistoryOrders] = useState<StudentOrderRich[]>([]);
  const [historyTotal, setHistoryTotal] = useState(0);

  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [cancelTarget, setCancelTarget] = useState<StudentOrderRich | null>(
    null
  );
  const [isCancelling, setIsCancelling] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);

  const fetchFeed = useCallback(
    async (opts?: { manual?: boolean; appendOffset?: number }) => {
      const manual = Boolean(opts?.manual);
      const offset = opts?.appendOffset ?? 0;

      if (offset > 0) {
        setIsLoadingMore(true);
      } else if (manual) {
        setIsRefreshing(true);
      } else {
        setIsLoading(true);
      }
      setErrorMessage(null);

      try {
        const params = new URLSearchParams({
          historyStatus,
          dateRange,
          limit: String(HISTORY_PAGE_SIZE),
          offset: String(offset),
        });
        const res = await fetch(`/api/student/orders?${params.toString()}`, {
          cache: "no-store",
        });

        const json = (await res.json().catch(() => null)) as {
          feed?: StudentOrdersFeedPayload;
          error?: string;
        } | null;

        if (!res.ok || !json?.feed) {
          setErrorMessage(
            json?.error ?? "Unable to load your orders right now."
          );
          return;
        }

        setActiveOrders(json.feed.active_orders ?? []);
        setHistoryTotal(json.feed.history_total_count ?? 0);

        if (offset > 0) {
          setHistoryOrders((prev) => {
            const seen = new Set(prev.map((o) => o.id));
            const next = [...prev];
            for (const row of json.feed!.history_orders ?? []) {
              if (!seen.has(row.id)) next.push(row);
            }
            return next;
          });
        } else {
          setHistoryOrders(json.feed.history_orders ?? []);
        }
      } catch {
        setErrorMessage(
          "Connection error while fetching your orders. Please retry."
        );
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
        setIsLoadingMore(false);
      }
    },
    [historyStatus, dateRange]
  );

  useEffect(() => {
    void fetchFeed({ manual: false, appendOffset: 0 });
  }, [fetchFeed]);

  useEffect(() => {
    if (ordersRevision > 0) {
      void fetchFeed({ manual: true, appendOffset: 0 });
    }
  }, [ordersRevision, fetchFeed]);

  async function handleConfirmCancel(reason: string) {
    if (!cancelTarget || isCancelling) return;
    setIsCancelling(true);
    setCancelError(null);

    try {
      const res = await fetch(`/api/student/orders/${cancelTarget.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({
          action: "cancel",
          reason,
        }),
      });

      const json = (await res.json().catch(() => null)) as {
        error?: string;
        conflict?: boolean;
      } | null;

      if (!res.ok) {
        setCancelError(json?.error ?? "Unable to cancel order.");
        if (json?.conflict) {
          await fetchFeed({ manual: true, appendOffset: 0 });
        }
        return;
      }

      const cancelledId = cancelTarget.id;
      setCancelTarget(null);
      notifyLocalOrderUpdate(cancelledId);
      await fetchFeed({ manual: true, appendOffset: 0 });
    } catch {
      setCancelError("Network failure while cancelling order. Please retry.");
    } finally {
      setIsCancelling(false);
    }
  }

  function renderOrderCard(order: StudentOrderRich, isActiveSection: boolean) {
    const statusCfg = statusBadgeConfig(order.order_status);
    const isReady = order.order_status === "ready_for_pickup";
    const pickupWindow = formatPickupSlotRange(
      order.requested_pickup_time,
      order.pickup_slot_end,
      order.timezone
    );

    return (
      <Card
        key={order.id}
        className={cn(
          "p-4",
          isReady && "border-emerald-300 bg-emerald-50/70 ring-1 ring-emerald-400/40"
        )}
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <p className="font-mono text-lg font-extrabold text-stone-900">
              {order.order_number}
            </p>
            <p className="text-xs font-medium text-stone-600">
              {order.canteen_name}
              {!order.canteen_is_active ? " · Inactive" : ""}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <Badge tone={statusCfg.tone} className={statusCfg.extraClass}>
              {statusCfg.label}
            </Badge>
            <Badge tone={order.payment_status === "paid" ? "success" : "warning"}>
              {order.payment_status === "paid" ? "Paid" : "Pay at Pickup"}
            </Badge>
          </div>
        </div>

        <p className="mt-2.5 text-xs leading-relaxed text-stone-700">
          {(order.items ?? [])
            .map((i) => `${i.item_name} × ${i.quantity}`)
            .join(", ")}
        </p>

        {order.cancellation_reason ? (
          <p className="mt-2 rounded-lg bg-red-50 px-2.5 py-1.5 text-xs text-red-800">
            Reason: {order.cancellation_reason}
          </p>
        ) : null}

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-stone-100 pt-2.5 text-xs text-stone-600">
          <div>
            <p className="inline-flex items-center gap-1 font-mono font-semibold text-stone-800">
              <ClockIcon className="h-3.5 w-3.5" />
              Pickup: {pickupWindow}
            </p>
            <p className="mt-0.5 text-[11px] text-stone-500">
              Placed: {formatTimestampInTimezone(order.created_at, order.timezone)}
            </p>
          </div>

          <span className="font-mono text-sm font-bold text-stone-900">
            {formatINR(Number(order.total_amount))}
          </span>
        </div>

        <div className="mt-3 flex flex-wrap gap-2">
          <Link
            href={`/student/orders/${order.id}`}
            className="inline-flex min-h-[38px] flex-1 items-center justify-center rounded-xl bg-brand-600 px-3 text-xs font-semibold text-white transition-colors hover:bg-brand-700"
          >
            {isActiveSection ? "Track / View Details" : "View Details"}
          </Link>
          {isActiveSection && order.order_status === "placed" ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setCancelError(null);
                setCancelTarget(order);
              }}
              className="min-h-[38px] border-red-200 text-red-700 hover:bg-red-50"
            >
              Cancel Order
            </Button>
          ) : null}
        </div>
      </Card>
    );
  }

  return (
    <div className="space-y-6 pb-6">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-stone-900">
            My Orders & Tokens
          </h1>
          <p className="text-xs text-stone-600">
            Live status tracking for active orders and full order history.
          </p>
        </div>

        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={isLoading || isRefreshing}
          onClick={() => void fetchFeed({ manual: true, appendOffset: 0 })}
        >
          <RefreshCwIcon
            className={cn("h-3.5 w-3.5", isRefreshing && "animate-spin")}
          />
          <span>Refresh</span>
        </Button>
      </div>

      {errorMessage ? (
        <Alert tone="error" title="Could not load orders">
          <p>{errorMessage}</p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void fetchFeed({ manual: true, appendOffset: 0 })}
            className="mt-2"
          >
            Retry
          </Button>
        </Alert>
      ) : null}

      {/* Section 1: Active Orders */}
      <section aria-label="Active orders" className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-stone-900">
            Active Orders ({activeOrders.length})
          </h2>
        </div>

        {isLoading ? (
          <Skeleton className="h-32 w-full rounded-2xl" />
        ) : activeOrders.length === 0 ? (
          <EmptyState
            icon={<TicketIcon className="h-6 w-6" />}
            title="No active orders right now"
            description="Orders awaiting acceptance, in preparation, or ready for pickup will appear here."
            action={
              <LinkButton href="/student" variant="primary" size="sm">
                Browse Food Menu
              </LinkButton>
            }
          />
        ) : (
          <div className="space-y-3">
            {activeOrders.map((order) => renderOrderCard(order, true))}
          </div>
        )}
      </section>

      {/* Section 2: Order History */}
      <section aria-label="Order history" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-stone-900">
            Order History ({historyTotal})
          </h2>
        </div>

        <div className="flex flex-wrap gap-2">
          <select
            aria-label="Filter order history by status"
            value={historyStatus}
            onChange={(e) =>
              setHistoryStatus(e.target.value as StudentHistoryStatusFilter)
            }
            className="h-10 rounded-xl border border-stone-300 bg-white px-3 text-xs font-medium text-stone-800"
          >
            <option value="all">All Orders</option>
            <option value="completed">Completed</option>
            <option value="cancelled">Cancelled</option>
            <option value="rejected">Rejected</option>
          </select>

          <select
            aria-label="Filter order history by date range"
            value={dateRange}
            onChange={(e) =>
              setDateRange(e.target.value as StudentHistoryDateRange)
            }
            className="h-10 rounded-xl border border-stone-300 bg-white px-3 text-xs font-medium text-stone-800"
          >
            <option value="all">All Time</option>
            <option value="last_7_days">Last 7 Days</option>
            <option value="last_30_days">Last 30 Days</option>
          </select>
        </div>

        {isLoading ? (
          <div className="space-y-3">
            <Skeleton className="h-28 w-full rounded-2xl" />
            <Skeleton className="h-28 w-full rounded-2xl" />
          </div>
        ) : historyOrders.length === 0 ? (
          <div className="rounded-2xl border border-stone-200 bg-white p-5 text-center text-xs text-stone-500">
            No past orders matched the selected filters.
          </div>
        ) : (
          <div className="space-y-3">
            {historyOrders.map((order) => renderOrderCard(order, false))}
          </div>
        )}

        {historyOrders.length < historyTotal ? (
          <Button
            type="button"
            variant="outline"
            size="md"
            disabled={isLoadingMore}
            onClick={() =>
              void fetchFeed({ appendOffset: historyOrders.length })
            }
            className="min-h-[44px] w-full"
          >
            {isLoadingMore ? "Loading more..." : "Load More Orders"}
          </Button>
        ) : null}
      </section>

      <CancelOrderModal
        open={Boolean(cancelTarget)}
        orderNumber={cancelTarget?.order_number ?? ""}
        isSubmitting={isCancelling}
        errorMessage={cancelError}
        onClose={() => setCancelTarget(null)}
        onConfirm={(reason) => void handleConfirmCancel(reason)}
      />
    </div>
  );
}
