"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { useCanteenRealtime } from "@/components/canteen/canteen-realtime-context";
import { CanteenPaymentHistoryCard } from "@/components/canteen/orders/canteen-payment-history-card";
import { KitchenPrepSummaryCard } from "@/components/canteen/orders/kitchen-prep-summary-card";
import { OrderDetailDrawer } from "@/components/canteen/orders/order-detail-drawer";
import { OrderReasonModal } from "@/components/canteen/orders/order-reason-modal";
import { QuickOrderingToggle } from "@/components/canteen/quick-ordering-toggle";
import {
  OrderStatusBadge,
  PaymentStatusBadge,
} from "@/components/canteen/status-badge";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button, LinkButton } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import {
  ClipboardListIcon,
  ClockIcon,
  RefreshCwIcon,
  SearchIcon,
  XIcon,
} from "@/components/ui/icons";
import { SectionHeader } from "@/components/ui/section-header";
import { Skeleton } from "@/components/ui/skeleton";
import {
  formatElapsedDuration,
  formatINR,
  formatPickupSlotRange,
  formatTimeOnlyInTimezone,
  formatTimestampInTimezone,
} from "@/lib/canteen/format";
import { cn } from "@/lib/utils";
import type {
  CanteenOrderDetail,
  CanteenOrdersWorkspacePayload,
  OrderDatePreset,
  OrderSortOption,
  OrderStatus,
  OrderStatusFilter,
} from "@/types/canteen";

const PAGE_SIZE = 25;

const STATUS_TABS: Array<{
  value: OrderStatusFilter;
  label: string;
  countKey: keyof CanteenOrdersWorkspacePayload["summary_counts"];
}> = [
  { value: "placed", label: "New Orders", countKey: "placed" },
  { value: "accepted", label: "Accepted", countKey: "accepted" },
  { value: "preparing", label: "Preparing", countKey: "preparing" },
  { value: "ready_for_pickup", label: "Ready for Pickup", countKey: "ready_for_pickup" },
  { value: "all", label: "All Orders", countKey: "all" },
  { value: "completed", label: "Completed", countKey: "completed" },
  { value: "cancelled", label: "Cancelled", countKey: "cancelled" },
  { value: "rejected", label: "Rejected", countKey: "rejected" },
];

interface CanteenOrdersClientProps {
  canteenId: string;
  canteenName: string;
  focusOrderId?: string | null;
}

export function CanteenOrdersClient({
  canteenId,
  canteenName,
  focusOrderId = null,
}: CanteenOrdersClientProps) {
  const router = useRouter();
  const { ordersRevision, highlightedOrderIds, clearHighlight } =
    useCanteenRealtime();

  const [statusTab, setStatusTab] = useState<OrderStatusFilter>("placed");
  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [datePreset, setDatePreset] = useState<OrderDatePreset>("today");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [pickupSlotStart, setPickupSlotStart] = useState("");
  const [sortBy, setSortBy] = useState<OrderSortOption>("pickup_asc");
  const [pageOffset, setPageOffset] = useState(0);

  const [workspace, setWorkspace] =
    useState<CanteenOrdersWorkspacePayload | null>(null);
  const [lastUpdated, setLastUpdated] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);

  const [actionError, setActionError] = useState<string | null>(null);
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);
  const [detailOrder, setDetailOrder] = useState<CanteenOrderDetail | null>(null);
  const [reasonModalState, setReasonModalState] = useState<{
    order: CanteenOrderDetail;
    mode: "reject" | "cancel";
  } | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPageOffset(0);
    }, 250);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const fetchWorkspace = useCallback(
    async (manual = false) => {
      if (manual) {
        setIsRefreshing(true);
      } else {
        setIsLoading(true);
      }
      setFetchError(null);

      try {
        const params = new URLSearchParams({
          canteenId,
          status: statusTab,
          datePreset,
          sort: sortBy,
          limit: String(PAGE_SIZE),
          offset: String(pageOffset),
        });
        if (debouncedSearch) params.set("search", debouncedSearch);
        if (datePreset === "custom") {
          if (dateFrom) params.set("dateFrom", dateFrom);
          if (dateTo) params.set("dateTo", dateTo);
        }
        if (pickupSlotStart) params.set("pickupSlotStart", pickupSlotStart);

        const res = await fetch(`/api/canteen/orders?${params.toString()}`, {
          cache: "no-store",
        });

        const json = (await res.json().catch(() => null)) as {
          workspace?: CanteenOrdersWorkspacePayload;
          fetchedAt?: string;
          error?: string;
        } | null;

        if (!res.ok || !json?.workspace) {
          setFetchError(
            json?.error ?? "Unable to load canteen orders from Supabase."
          );
          return;
        }

        const nextWorkspace = json.workspace;
        setWorkspace(nextWorkspace);
        setLastUpdated(json.fetchedAt ?? new Date().toISOString());

        setDetailOrder((prev) =>
          prev
            ? nextWorkspace.orders.find((o) => o.id === prev.id) ?? null
            : null
        );
      } catch {
        setFetchError(
          "Database connection failed while fetching orders. Please retry."
        );
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [
      canteenId,
      statusTab,
      debouncedSearch,
      datePreset,
      dateFrom,
      dateTo,
      pickupSlotStart,
      sortBy,
      pageOffset,
    ]
  );

  useEffect(() => {
    void fetchWorkspace(false);
  }, [fetchWorkspace]);

  useEffect(() => {
    if (ordersRevision > 0) {
      void fetchWorkspace(true);
    }
  }, [ordersRevision, fetchWorkspace]);

  // Open detail drawer when staff clicks "View Order" on a New Order notification
  useEffect(() => {
    if (!focusOrderId || !workspace) return;
    const matched = workspace.orders.find((o) => o.id === focusOrderId);
    if (matched) {
      setDetailOrder(matched);
      clearHighlight(focusOrderId);
    }
  }, [focusOrderId, workspace, clearHighlight]);

  // Refresh when returning to tab
  useEffect(() => {
    function onVisibilityChange() {
      if (document.visibilityState === "visible") {
        void fetchWorkspace(true);
      }
    }
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () =>
      document.removeEventListener("visibilitychange", onVisibilityChange);
  }, [fetchWorkspace]);

  function handleTabChange(nextTab: OrderStatusFilter) {
    setStatusTab(nextTab);
    setPageOffset(0);
    setActionError(null);
    if (
      nextTab === "accepted" ||
      nextTab === "preparing" ||
      nextTab === "ready_for_pickup"
    ) {
      setSortBy("pickup_asc");
    } else if (
      nextTab === "completed" ||
      nextTab === "cancelled" ||
      nextTab === "rejected"
    ) {
      setSortBy("newest");
    }
  }

  async function executeOrderTransition(
    order: CanteenOrderDetail,
    targetStatus: OrderStatus,
    reason?: string
  ) {
    if (busyOrderId) return;
    setBusyOrderId(order.id);
    setActionError(null);

    try {
      const res = await fetch(`/api/canteen/orders/${order.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({
          canteenId,
          targetStatus,
          expectedCurrentStatus: order.order_status,
          reason,
        }),
      });

      const json = (await res.json().catch(() => null)) as {
        error?: string;
        conflict?: boolean;
      } | null;

      if (!res.ok) {
        setActionError(
          json?.error ?? "Unable to update order status. Please refresh."
        );
        if (json?.conflict) {
          await fetchWorkspace(true);
        }
        return;
      }

      setReasonModalState(null);
      await fetchWorkspace(true);
      router.refresh();
    } catch {
      setActionError(
        "Network failure while updating order status. Current queue preserved."
      );
    } finally {
      setBusyOrderId(null);
    }
  }

  function clearFilters() {
    setSearchInput("");
    setDebouncedSearch("");
    setDatePreset("today");
    setDateFrom("");
    setDateTo("");
    setPickupSlotStart("");
    setSortBy("pickup_asc");
    setPageOffset(0);
  }

  const timezone = workspace?.operational_status.timezone ?? "Asia/Kolkata";
  const serverNow = workspace?.operational_status.server_now ?? null;
  const counts = workspace?.summary_counts;

  const summaryCards: Array<{
    tab: OrderStatusFilter;
    label: string;
    value: number | undefined;
    accent: string;
  }> = [
    { tab: "placed", label: "New Orders", value: counts?.placed, accent: "border-blue-200 bg-blue-50/70 text-blue-900" },
    { tab: "accepted", label: "Accepted", value: counts?.accepted, accent: "border-purple-200 bg-purple-50/70 text-purple-900" },
    { tab: "preparing", label: "Preparing", value: counts?.preparing, accent: "border-orange-200 bg-orange-50/70 text-orange-900" },
    { tab: "ready_for_pickup", label: "Ready for Pickup", value: counts?.ready_for_pickup, accent: "border-emerald-200 bg-emerald-50/70 text-emerald-900" },
    { tab: "completed", label: "Completed", value: counts?.completed, accent: "border-stone-200 bg-stone-50 text-stone-900" },
    { tab: "cancelled", label: "Cancelled", value: counts?.cancelled, accent: "border-red-200 bg-red-50/70 text-red-900" },
    { tab: "rejected", label: "Rejected", value: counts?.rejected, accent: "border-rose-200 bg-rose-50/70 text-rose-900" },
  ];

  const selectedSlotOption = workspace?.pickup_slot_options.find(
    (s) => s.slot_start === pickupSlotStart
  );
  const selectedSlotLabel = selectedSlotOption
    ? formatPickupSlotRange(
        selectedSlotOption.slot_start,
        selectedSlotOption.slot_end,
        timezone
      )
    : null;

  const totalFiltered = workspace?.total_filtered_count ?? 0;
  const currentPageStart = totalFiltered === 0 ? 0 : pageOffset + 1;
  const currentPageEnd = Math.min(pageOffset + PAGE_SIZE, totalFiltered);

  return (
    <div className="space-y-6">
      <SectionHeader
        title={`${canteenName} Orders`}
        description="Accept new orders, track kitchen preparation, and ready orders for pickup."
        action={
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-xs text-stone-500">
              {lastUpdated
                ? `Last updated: ${formatTimeOnlyInTimezone(lastUpdated, timezone)}`
                : "Loading..."}
            </span>
            <Button
              type="button"
              variant="outline"
              size="md"
              disabled={isLoading || isRefreshing}
              onClick={() => void fetchWorkspace(true)}
              className="min-h-[42px]"
            >
              <RefreshCwIcon
                className={cn("h-4 w-4", isRefreshing && "animate-spin")}
              />
              <span>{isRefreshing ? "Refreshing..." : "Refresh"}</span>
            </Button>
            {workspace?.operational_status ? (
              <QuickOrderingToggle
                canteenId={canteenId}
                configured={workspace.operational_status.configured}
                isAcceptingOrders={
                  workspace.operational_status.is_accepting_orders
                }
                compact
                onUpdated={() => {
                  void fetchWorkspace(true);
                  router.refresh();
                }}
              />
            ) : null}
          </div>
        }
      />

      {fetchError ? (
        <Alert tone="error" title="Could not load orders">
          <p>{fetchError}</p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void fetchWorkspace(true)}
            className="mt-2"
          >
            Retry
          </Button>
        </Alert>
      ) : null}

      {actionError ? (
        <Alert tone="error" title="Order update issue">
          <p>{actionError}</p>
        </Alert>
      ) : null}

      {/* Summary Cards */}
      <section aria-label="Order summary metrics" className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
        {isLoading && !workspace
          ? Array.from({ length: 7 }).map((_, idx) => (
              <Skeleton key={idx} className="h-20 rounded-2xl" />
            ))
          : summaryCards.map((card) => (
              <button
                key={card.tab}
                type="button"
                onClick={() => handleTabChange(card.tab)}
                className={cn(
                  "rounded-2xl border p-3.5 text-left transition-shadow hover:shadow-sm",
                  card.accent,
                  statusTab === card.tab && "ring-2 ring-brand-500"
                )}
              >
                <p className="text-xs font-semibold opacity-80">{card.label}</p>
                <p className="mt-1 font-mono text-2xl font-extrabold">
                  {card.value ?? 0}
                </p>
              </button>
            ))}
      </section>

      {/* Kitchen Preparation Summary */}
      {workspace ? (
        <KitchenPrepSummaryCard
          items={workspace.kitchen_summary}
          filteredSlotLabel={selectedSlotLabel}
        />
      ) : null}

      {/* Tabs */}
      <div
        role="tablist"
        aria-label="Order status tabs"
        className="flex gap-2 overflow-x-auto pb-1"
      >
        {STATUS_TABS.map((tab) => {
          const count = counts ? counts[tab.countKey] : 0;
          const isActive = statusTab === tab.value;
          return (
            <button
              key={tab.value}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => handleTabChange(tab.value)}
              className={cn(
                "inline-flex min-h-[42px] shrink-0 items-center gap-2 rounded-xl border px-3.5 text-xs font-semibold transition-colors",
                isActive
                  ? "border-brand-600 bg-brand-600 text-white shadow-xs"
                  : "border-stone-200 bg-white text-stone-700 hover:bg-stone-50"
              )}
            >
              <span>{tab.label}</span>
              <span
                className={cn(
                  "rounded-full px-1.5 py-0.5 font-mono text-[11px]",
                  isActive ? "bg-white/20 text-white" : "bg-stone-100 text-stone-700"
                )}
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Filters & Sorting */}
      <Card className="p-4">
        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-5">
          <div className="relative lg:col-span-2">
            <SearchIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
            <input
              type="search"
              aria-label="Search by order token or student name"
              placeholder="Search token (e.g. T-261212-001) or student name..."
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              className="h-10 w-full rounded-xl border border-stone-300 bg-white pl-9 pr-9 text-sm text-stone-900 placeholder:text-stone-400 focus:border-brand-500 focus:outline-none"
            />
            {searchInput ? (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => setSearchInput("")}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-1 text-stone-400 hover:text-stone-700"
              >
                <XIcon className="h-4 w-4" />
              </button>
            ) : null}
          </div>

          <select
            aria-label="Filter by date"
            value={datePreset}
            onChange={(e) => {
              setDatePreset(e.target.value as OrderDatePreset);
              setPageOffset(0);
            }}
            className="h-10 rounded-xl border border-stone-300 bg-white px-3 text-sm text-stone-800"
          >
            <option value="today">Today (+ Unresolved)</option>
            <option value="yesterday">Yesterday</option>
            <option value="last_7_days">Last 7 Days</option>
            <option value="custom">Custom Range</option>
            <option value="all">All Dates</option>
          </select>

          <select
            aria-label="Filter by pickup slot"
            value={pickupSlotStart}
            onChange={(e) => {
              setPickupSlotStart(e.target.value);
              setPageOffset(0);
            }}
            className="h-10 rounded-xl border border-stone-300 bg-white px-3 text-sm text-stone-800"
          >
            <option value="">All Pickup Slots</option>
            {(workspace?.pickup_slot_options ?? []).map((slot) => (
              <option key={slot.slot_start} value={slot.slot_start}>
                {formatPickupSlotRange(slot.slot_start, slot.slot_end, timezone)}
                {slot.active_order_count > 0
                  ? ` (${slot.active_order_count} active)`
                  : ""}
              </option>
            ))}
          </select>

          <select
            aria-label="Sort orders"
            value={sortBy}
            onChange={(e) => {
              setSortBy(e.target.value as OrderSortOption);
              setPageOffset(0);
            }}
            className="h-10 rounded-xl border border-stone-300 bg-white px-3 text-sm text-stone-800"
          >
            <option value="pickup_asc">Sort: Earliest Pickup</option>
            <option value="oldest">Sort: Oldest Placed</option>
            <option value="newest">Sort: Newest Placed</option>
            <option value="ready_desc">Sort: Recently Ready</option>
          </select>
        </div>

        {datePreset === "custom" ? (
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <label className="text-xs font-medium text-stone-600">
              From:
              <input
                type="date"
                value={dateFrom}
                onChange={(e) => {
                  setDateFrom(e.target.value);
                  setPageOffset(0);
                }}
                className="ml-2 h-9 rounded-lg border border-stone-300 px-2.5 text-sm"
              />
            </label>
            <label className="text-xs font-medium text-stone-600">
              To:
              <input
                type="date"
                value={dateTo}
                onChange={(e) => {
                  setDateTo(e.target.value);
                  setPageOffset(0);
                }}
                className="ml-2 h-9 rounded-lg border border-stone-300 px-2.5 text-sm"
              />
            </label>
          </div>
        ) : null}

        {(searchInput || datePreset !== "today" || pickupSlotStart || sortBy !== "pickup_asc") ? (
          <div className="mt-3 flex justify-end">
            <button
              type="button"
              onClick={clearFilters}
              className="text-xs font-semibold text-brand-700 hover:text-brand-800"
            >
              Reset Filters
            </button>
          </div>
        ) : null}
      </Card>

      {/* Orders List */}
      {isLoading && !workspace ? (
        <div className="grid gap-3 md:grid-cols-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-44 rounded-2xl" />
          ))}
        </div>
      ) : workspace && workspace.orders.length === 0 ? (
        <EmptyState
          icon={<ClipboardListIcon className="h-6 w-6" />}
          title={
            debouncedSearch || pickupSlotStart || datePreset !== "today"
              ? "No matching orders found"
              : `No ${STATUS_TABS.find((t) => t.value === statusTab)?.label.toLowerCase() ?? "orders"}`
          }
          description={
            debouncedSearch || pickupSlotStart
              ? "Try clearing search terms or switching filters."
              : "Orders in this stage will appear here once placed or transitioned."
          }
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {(workspace?.orders ?? []).map((order) => {
            const isBusy = busyOrderId === order.id;
            const pickupWindow = formatPickupSlotRange(
              order.requested_pickup_time,
              order.pickup_slot_end,
              timezone
            );
            const prepElapsed =
              order.order_status === "preparing" && order.preparing_at
                ? formatElapsedDuration(order.preparing_at, serverNow)
                : null;
            const readyElapsed =
              order.order_status === "ready_for_pickup" && order.ready_at
                ? formatElapsedDuration(order.ready_at, serverNow)
                : null;

            const isHighlighted = highlightedOrderIds.includes(order.id);

            return (
              <Card
                key={order.id}
                className={cn(
                  "flex flex-col justify-between p-4 transition-all",
                  order.is_overdue && "border-amber-300 ring-1 ring-amber-300/60",
                  isHighlighted && "border-blue-400 bg-blue-50/30 ring-2 ring-blue-500/70"
                )}
              >
                <div className="space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-2xl font-extrabold tracking-tight text-stone-900">
                          {order.order_number}
                        </span>
                        {isHighlighted ? (
                          <Badge tone="brand">Just Received</Badge>
                        ) : null}
                      </div>
                      <p className="text-sm font-semibold text-stone-800">
                        {order.student_name}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center justify-end gap-1.5">
                      <OrderStatusBadge status={order.order_status} />
                      <PaymentStatusBadge status={order.payment_status} />
                    </div>
                  </div>

                  {/* Pickup & Timing Highlights */}
                  <div className="flex flex-wrap items-center gap-2 rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-xs">
                    <span className="inline-flex items-center gap-1.5 font-mono font-bold text-stone-900">
                      <ClockIcon className="h-3.5 w-3.5 text-brand-600" />
                      Pickup: {pickupWindow}
                    </span>
                    {order.is_overdue ? (
                      <Badge tone="warning">Past Pickup Window</Badge>
                    ) : order.is_approaching ? (
                      <Badge tone="brand">Pickup Soon</Badge>
                    ) : null}
                    {prepElapsed ? (
                      <span className="font-medium text-orange-700">
                        · Preparing {prepElapsed}
                      </span>
                    ) : null}
                    {readyElapsed ? (
                      <span className="font-medium text-emerald-700">
                        · Ready {readyElapsed} ago
                      </span>
                    ) : null}
                  </div>

                  {/* Items */}
                  <ul className="space-y-1 text-sm text-stone-700">
                    {order.items.map((item) => (
                      <li key={item.id} className="flex justify-between gap-2">
                        <span className="font-medium text-stone-900">
                          {item.item_name} × {item.quantity}
                        </span>
                        <span className="font-mono text-xs text-stone-600">
                          {formatINR(Number(item.subtotal))}
                        </span>
                      </li>
                    ))}
                  </ul>

                  <div className="flex items-center justify-between border-t border-stone-100 pt-2 text-xs text-stone-500">
                    <span>
                      Placed: {formatTimestampInTimezone(order.created_at, timezone)}
                    </span>
                    <span className="font-mono text-sm font-bold text-stone-900">
                      {formatINR(Number(order.total_amount))}
                    </span>
                  </div>

                  {order.cancellation_reason ? (
                    <p className="rounded-lg bg-red-50 px-2.5 py-1.5 text-xs text-red-800">
                      Reason: {order.cancellation_reason}
                    </p>
                  ) : null}
                </div>

                {/* Actions */}
                <div className="mt-4 space-y-2 border-t border-stone-100 pt-3">
                  {order.order_status === "placed" ? (
                    <div className="flex gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="md"
                        disabled={isBusy || busyOrderId !== null}
                        onClick={() =>
                          setReasonModalState({ order, mode: "reject" })
                        }
                        className="min-h-[44px] flex-1 border-red-200 text-red-700 hover:bg-red-50"
                      >
                        Reject Order
                      </Button>
                      <Button
                        type="button"
                        variant="primary"
                        size="md"
                        disabled={isBusy || busyOrderId !== null}
                        onClick={() =>
                          void executeOrderTransition(order, "accepted")
                        }
                        className="min-h-[44px] flex-1"
                      >
                        {isBusy ? "Updating..." : "Accept Order"}
                      </Button>
                    </div>
                  ) : order.order_status === "accepted" ? (
                    <div className="flex gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="md"
                        disabled={isBusy || busyOrderId !== null}
                        onClick={() =>
                          setReasonModalState({ order, mode: "cancel" })
                        }
                        className="min-h-[44px] flex-1 border-red-200 text-red-700 hover:bg-red-50"
                      >
                        Cancel Order
                      </Button>
                      <Button
                        type="button"
                        variant="primary"
                        size="md"
                        disabled={isBusy || busyOrderId !== null}
                        onClick={() =>
                          void executeOrderTransition(order, "preparing")
                        }
                        className="min-h-[44px] flex-1"
                      >
                        {isBusy ? "Updating..." : "Start Preparing"}
                      </Button>
                    </div>
                  ) : order.order_status === "preparing" ? (
                    <Button
                      type="button"
                      variant="primary"
                      size="md"
                      disabled={isBusy || busyOrderId !== null}
                      onClick={() =>
                        void executeOrderTransition(order, "ready_for_pickup")
                      }
                      className="min-h-[44px] w-full bg-emerald-600 hover:bg-emerald-700"
                    >
                      {isBusy ? "Updating..." : "Mark as Ready"}
                    </Button>
                  ) : order.order_status === "ready_for_pickup" ? (
                    <div className="space-y-2">
                      <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-center text-xs font-semibold text-emerald-800">
                        Order Ready · Waiting for Collection ·{" "}
                        {order.payment_status === "unpaid"
                          ? "Payment Pending"
                          : "Paid"}
                      </div>
                      <LinkButton
                        href={`/canteen/pickup?canteenId=${encodeURIComponent(
                          canteenId
                        )}&token=${encodeURIComponent(order.order_number)}`}
                        variant="outline"
                        size="sm"
                        className="w-full"
                      >
                        Collect at Pickup Counter
                      </LinkButton>
                    </div>
                  ) : null}

                  <button
                    type="button"
                    onClick={() => setDetailOrder(order)}
                    className="w-full py-1 text-center text-xs font-semibold text-stone-600 hover:text-stone-900"
                  >
                    View Order Details & Timeline
                  </button>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* Pagination */}
      {totalFiltered > PAGE_SIZE ? (
        <div className="flex items-center justify-between border-t border-stone-200 pt-4 text-xs text-stone-600">
          <span>
            Showing {currentPageStart}–{currentPageEnd} of {totalFiltered} orders
          </span>
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={pageOffset === 0 || isLoading}
              onClick={() => setPageOffset(Math.max(0, pageOffset - PAGE_SIZE))}
            >
              Previous
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={pageOffset + PAGE_SIZE >= totalFiltered || isLoading}
              onClick={() => setPageOffset(pageOffset + PAGE_SIZE)}
            >
              Next
            </Button>
          </div>
        </div>
      ) : null}

      <CanteenPaymentHistoryCard
        canteenId={canteenId}
        ordersRevision={ordersRevision}
      />

      <OrderDetailDrawer
        order={detailOrder}
        timezone={timezone}
        isBusy={detailOrder ? busyOrderId === detailOrder.id : false}
        onClose={() => setDetailOrder(null)}
        onTransition={(order, nextStatus) =>
          void executeOrderTransition(order, nextStatus)
        }
        onOpenReasonModal={(order, mode) =>
          setReasonModalState({ order, mode })
        }
      />

      <OrderReasonModal
        open={Boolean(reasonModalState)}
        mode={reasonModalState?.mode ?? "reject"}
        orderNumber={reasonModalState?.order.order_number ?? ""}
        isSubmitting={
          reasonModalState ? busyOrderId === reasonModalState.order.id : false
        }
        onClose={() => setReasonModalState(null)}
        onConfirm={(reason) => {
          if (!reasonModalState) return;
          void executeOrderTransition(
            reasonModalState.order,
            reasonModalState.mode === "reject" ? "rejected" : "cancelled",
            reason
          );
        }}
      />
    </div>
  );
}
