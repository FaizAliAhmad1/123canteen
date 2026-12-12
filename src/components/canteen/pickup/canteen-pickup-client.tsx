"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { useCanteenRealtime } from "@/components/canteen/canteen-realtime-context";
import {
  OrderStatusBadge,
  PaymentStatusBadge,
} from "@/components/canteen/status-badge";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import {
  CheckCircleIcon,
  ClockIcon,
  RefreshCwIcon,
  SearchIcon,
  TicketIcon,
} from "@/components/ui/icons";
import { RealtimeStatusBadge } from "@/components/ui/realtime-status-badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  formatINR,
  formatPickupSlotRange,
  formatTimeOnlyInTimezone,
  formatTimestampInTimezone,
} from "@/lib/canteen/format";
import type {
  CanteenPickupWorkspacePayload,
  OrderStatus,
  PaymentMethod,
  PickupCounterOrder,
} from "@/types/canteen";

interface CanteenPickupClientProps {
  canteenId: string;
  canteenName: string;
  initialToken?: string | null;
}

interface EligibilitySummary {
  eligible: boolean;
  tone: "success" | "warning" | "info" | "danger";
  message: string;
}

function getOrderCollectionEligibility(status: OrderStatus): EligibilitySummary {
  switch (status) {
    case "placed":
      return {
        eligible: false,
        tone: "info",
        message: "This order is waiting for acceptance.",
      };
    case "accepted":
      return {
        eligible: false,
        tone: "info",
        message: "This order has been accepted but is not ready yet.",
      };
    case "preparing":
      return {
        eligible: false,
        tone: "warning",
        message: "This order is still being prepared.",
      };
    case "ready_for_pickup":
      return {
        eligible: true,
        tone: "success",
        message: "This order is ready for collection.",
      };
    case "completed":
      return {
        eligible: false,
        tone: "info",
        message: "This order has already been collected.",
      };
    case "cancelled":
      return {
        eligible: false,
        tone: "danger",
        message: "This order has been cancelled.",
      };
    case "rejected":
      return {
        eligible: false,
        tone: "danger",
        message: "This order has been rejected.",
      };
    default:
      return {
        eligible: false,
        tone: "danger",
        message: "This order is not eligible for collection.",
      };
  }
}

function formatPaymentMethodLabel(method: PaymentMethod | null | undefined): string {
  if (method === "cash") return "Cash";
  if (method === "upi") return "UPI";
  return "--";
}

function generateCompletionKey(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `pickup-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

export function CanteenPickupClient({
  canteenId,
  canteenName,
  initialToken = null,
}: CanteenPickupClientProps) {
  const { connectionState, ordersRevision } = useCanteenRealtime();

  const tokenInputRef = useRef<HTMLInputElement | null>(null);
  const verificationSectionRef = useRef<HTMLDivElement | null>(null);
  const hasMountedRef = useRef(false);

  const [tokenQuery, setTokenQuery] = useState(initialToken?.trim() ?? "");
  const [activeTokenSearch, setActiveTokenSearch] = useState<string>(
    initialToken?.trim() ?? ""
  );
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);

  const [workspace, setWorkspace] =
    useState<CanteenPickupWorkspacePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<string | null>(null);

  // Payment & handover interactive state
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("cash");
  const [confirmChecked, setConfirmChecked] = useState(false);
  const [submittingAction, setSubmittingAction] = useState<
    "complete_pickup" | "record_payment" | null
  >(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [uncertainRetryToken, setUncertainRetryToken] = useState<string | null>(
    null
  );
  const [completedReceipt, setCompletedReceipt] =
    useState<PickupCounterOrder | null>(null);

  // Maintain one stable completionKey per active order + updated_at draft so network retries remain idempotent
  const draftKeyRef = useRef<{ signature: string; key: string } | null>(null);

  const focusTokenInput = useCallback((clearQuery = false) => {
    if (clearQuery) {
      setTokenQuery("");
      setActiveTokenSearch("");
    }
    setTimeout(() => {
      tokenInputRef.current?.focus();
      tokenInputRef.current?.select();
    }, 30);
  }, []);

  const fetchWorkspace = useCallback(
    async (
      options?: { silent?: boolean; tokenOverride?: string | null }
    ): Promise<CanteenPickupWorkspacePayload | null> => {
      const silent = options?.silent ?? false;
      const effectiveToken =
        options?.tokenOverride !== undefined
          ? options.tokenOverride ?? ""
          : activeTokenSearch;

      if (silent) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }

      try {
        const params = new URLSearchParams({ canteenId });
        if (effectiveToken.trim()) {
          params.set("token", effectiveToken.trim());
        }

        const res = await fetch(`/api/canteen/pickup?${params.toString()}`, {
          cache: "no-store",
        });
        const body = (await res.json().catch(() => null)) as {
          error?: string;
          workspace?: CanteenPickupWorkspacePayload;
          fetchedAt?: string;
        } | null;

        if (!res.ok || !body?.workspace) {
          throw new Error(
            body?.error ?? "Unable to load pickup counter workspace."
          );
        }

        setWorkspace(body.workspace);
        setLastUpdated(body.fetchedAt ?? new Date().toISOString());
        setErrorMessage(null);
        return body.workspace;
      } catch (err) {
        setErrorMessage(
          err instanceof Error
            ? err.message
            : "Unable to load pickup counter workspace."
        );
        return null;
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [canteenId, activeTokenSearch]
  );

  useEffect(() => {
    setSelectedOrderId(null);
    setCompletedReceipt(null);
    setActionError(null);
    setConfirmChecked(false);
    void fetchWorkspace();
  }, [fetchWorkspace]);

  // Initial autofocus on mount
  useEffect(() => {
    tokenInputRef.current?.focus();
  }, []);

  // Auto-refresh on Realtime order updates
  useEffect(() => {
    if (!hasMountedRef.current) {
      hasMountedRef.current = true;
      return;
    }
    if (ordersRevision > 0) {
      void fetchWorkspace({ silent: true });
    }
  }, [ordersRevision, fetchWorkspace]);

  // Refresh when returning to tab
  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        void fetchWorkspace({ silent: true });
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [fetchWorkspace]);

  // Resolve active verified order either from exact token lookup or clicked queue row
  const activeOrder: PickupCounterOrder | null = (() => {
    if (!workspace) return null;
    if (activeTokenSearch && workspace.verified_order) {
      return workspace.verified_order;
    }
    if (selectedOrderId) {
      return (
        workspace.ready_orders.find((o) => o.id === selectedOrderId) ??
        workspace.recent_completed_orders.find((o) => o.id === selectedOrderId) ??
        null
      );
    }
    return null;
  })();

  // Reset confirmation checkboxes cleanly whenever focused order changes
  const activeOrderSignature = activeOrder
    ? `${activeOrder.id}:${activeOrder.updated_at}`
    : "";

  useEffect(() => {
    setConfirmChecked(false);
    setActionError(null);
    setUncertainRetryToken(null);
    if (activeOrder?.payment_method) {
      setPaymentMethod(activeOrder.payment_method);
    } else {
      setPaymentMethod("cash");
    }
    if (activeOrderSignature) {
      draftKeyRef.current = {
        signature: activeOrderSignature,
        key: generateCompletionKey(),
      };
    } else {
      draftKeyRef.current = null;
    }
  }, [activeOrderSignature, activeOrder?.payment_method]);

  function getOrCreateDraftKey(order: PickupCounterOrder): string {
    const signature = `${order.id}:${order.updated_at}`;
    if (!draftKeyRef.current || draftKeyRef.current.signature !== signature) {
      draftKeyRef.current = { signature, key: generateCompletionKey() };
    }
    return draftKeyRef.current.key;
  }

  async function handleTokenSearchSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cleaned = tokenQuery.trim();
    setCompletedReceipt(null);
    setSelectedOrderId(null);
    setActionError(null);
    setUncertainRetryToken(null);
    setActiveTokenSearch(cleaned);
    await fetchWorkspace({ silent: true, tokenOverride: cleaned });
  }

  function handleClearSearch() {
    setCompletedReceipt(null);
    setSelectedOrderId(null);
    setActionError(null);
    setUncertainRetryToken(null);
    setTokenQuery("");
    setActiveTokenSearch("");
    void fetchWorkspace({ silent: true, tokenOverride: "" });
    focusTokenInput(true);
  }

  function handleSelectQueueOrder(order: PickupCounterOrder) {
    setCompletedReceipt(null);
    setActionError(null);
    setUncertainRetryToken(null);
    setTokenQuery(order.order_number);
    setActiveTokenSearch(order.order_number);
    setSelectedOrderId(order.id);
    void fetchWorkspace({ silent: true, tokenOverride: order.order_number });
    verificationSectionRef.current?.scrollIntoView({
      behavior: "smooth",
      block: "nearest",
    });
  }

  async function handleCompleteOrRecord(
    action: "complete_pickup" | "record_payment"
  ) {
    if (!activeOrder || submittingAction) return;
    if (action === "complete_pickup" && !confirmChecked) {
      setActionError(
        activeOrder.payment_status === "paid"
          ? "Please confirm physical food handover before completing this order."
          : "Please confirm payment receipt and physical food handover first."
      );
      return;
    }

    setSubmittingAction(action);
    setActionError(null);
    setUncertainRetryToken(null);

    const completionKey =
      action === "complete_pickup" ? getOrCreateDraftKey(activeOrder) : undefined;

    try {
      const res = await fetch("/api/canteen/pickup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          canteenId,
          orderId: activeOrder.id,
          action,
          paymentMethod:
            activeOrder.payment_status === "unpaid" ? paymentMethod : undefined,
          completionKey,
          expectedUpdatedAt: activeOrder.updated_at,
        }),
      });

      const body = (await res.json().catch(() => null)) as {
        error?: string;
        conflict?: boolean;
        order?: PickupCounterOrder;
      } | null;

      if (!res.ok || !body?.order) {
        if (res.status >= 500) {
          setUncertainRetryToken(activeOrder.order_number);
        }
        setActionError(
          body?.error ?? "Unable to update order at the pickup counter."
        );
        await fetchWorkspace({ silent: true });
        return;
      }

      if (action === "complete_pickup") {
        setCompletedReceipt(body.order);
        setSelectedOrderId(null);
        setConfirmChecked(false);
        setActiveTokenSearch("");
        setTokenQuery("");
        await fetchWorkspace({ silent: true, tokenOverride: "" });
      } else {
        setConfirmChecked(false);
        await fetchWorkspace({
          silent: true,
          tokenOverride: activeOrder.order_number,
        });
      }
    } catch {
      setUncertainRetryToken(activeOrder.order_number);
      setActionError(
        "Network interruption while contacting the server. Check the latest order status before retrying."
      );
    } finally {
      setSubmittingAction(null);
    }
  }

  function handleNextOrder() {
    setCompletedReceipt(null);
    setSelectedOrderId(null);
    setActionError(null);
    setUncertainRetryToken(null);
    setConfirmChecked(false);
    focusTokenInput(true);
  }

  const timezone = workspace?.timezone ?? "Asia/Kolkata";
  const stats = workspace?.stats ?? {
    ready_for_pickup_count: 0,
    collected_today_count: 0,
    payments_collected_today_amount: 0,
    payments_collected_today_count: 0,
    overdue_pickup_count: 0,
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-xl font-bold tracking-tight text-stone-900 sm:text-2xl">
              Pickup Counter
            </h1>
            <RealtimeStatusBadge state={connectionState} />
          </div>
          <p className="mt-1 text-sm text-stone-600">
            Verify student order tokens, record Cash or direct UPI counter
            payments, and confirm food handover for{" "}
            <span className="font-medium text-stone-900">{canteenName}</span>.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {lastUpdated ? (
            <span className="text-xs text-stone-500">
              Updated {formatTimeOnlyInTimezone(lastUpdated, timezone)}
            </span>
          ) : null}
          <Button
            variant="outline"
            size="sm"
            onClick={() => void fetchWorkspace({ silent: true })}
            disabled={loading || refreshing}
          >
            <RefreshCwIcon
              className={`mr-1.5 h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`}
            />
            {refreshing ? "Refreshing..." : "Refresh"}
          </Button>
        </div>
      </div>

      {errorMessage ? (
        <Alert tone="error" title="Could not load pickup counter">
          {errorMessage}
        </Alert>
      ) : null}

      {/* Pickup Counter Statistics */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-medium text-stone-500">
              Ready for Pickup
            </p>
            <p className="mt-1.5 text-2xl font-bold tabular-nums text-emerald-700">
              {loading && !workspace ? "..." : stats.ready_for_pickup_count}
            </p>
            <p className="mt-0.5 text-[11px] text-stone-500">
              Awaiting student collection
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-medium text-stone-500">Collected Today</p>
            <p className="mt-1.5 text-2xl font-bold tabular-nums text-stone-900">
              {loading && !workspace ? "..." : stats.collected_today_count}
            </p>
            <p className="mt-0.5 text-[11px] text-stone-500">
              Handed over &amp; completed
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-medium text-stone-500">
              Payments Collected Today
            </p>
            <p className="mt-1.5 text-2xl font-bold tabular-nums text-stone-900">
              {loading && !workspace
                ? "..."
                : formatINR(stats.payments_collected_today_amount)}
            </p>
            <p className="mt-0.5 text-[11px] text-stone-500">
              {stats.payments_collected_today_count} paid{" "}
              {stats.payments_collected_today_count === 1 ? "order" : "orders"}
            </p>
          </CardContent>
        </Card>

        <Card
          className={
            stats.overdue_pickup_count > 0
              ? "border-amber-300 bg-amber-50/40"
              : undefined
          }
        >
          <CardContent className="p-4">
            <p className="text-xs font-medium text-stone-500">
              Overdue Pickup Orders
            </p>
            <p
              className={`mt-1.5 text-2xl font-bold tabular-nums ${
                stats.overdue_pickup_count > 0
                  ? "text-amber-700"
                  : "text-stone-900"
              }`}
            >
              {loading && !workspace ? "..." : stats.overdue_pickup_count}
            </p>
            <p className="mt-0.5 text-[11px] text-stone-500">
              Past requested pickup window
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Prominent Token Search Bar */}
      <div ref={verificationSectionRef}>
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <TicketIcon className="h-4 w-4 text-brand-600" />
              Order Token Lookup
            </CardTitle>
            <CardDescription>
              Enter the order token shown by the student (case-insensitive, exact
              match for {canteenName}) and press Enter.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <form
              onSubmit={handleTokenSearchSubmit}
              className="flex flex-col gap-2 sm:flex-row"
            >
              <div className="relative flex-1">
                <SearchIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
                <input
                  ref={tokenInputRef}
                  type="text"
                  value={tokenQuery}
                  onChange={(e) => setTokenQuery(e.target.value)}
                  placeholder="Enter Order Token (e.g. C1042)"
                  aria-label="Enter Order Token"
                  className="h-11 w-full rounded-xl border border-stone-300 bg-white pl-9 pr-3.5 font-mono text-base font-semibold uppercase tracking-wider text-stone-900 placeholder:text-stone-400 transition-colors focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
                  autoComplete="off"
                  spellCheck={false}
                />
              </div>
            <div className="flex gap-2">
              <Button
                type="submit"
                size="lg"
                disabled={refreshing || !tokenQuery.trim()}
                className="flex-1 sm:flex-none"
              >
                Find Order
              </Button>
              {(activeTokenSearch || activeOrder || completedReceipt) && (
                <Button
                  type="button"
                  variant="outline"
                  size="lg"
                  onClick={handleClearSearch}
                >
                  Clear
                </Button>
              )}
            </div>
          </form>

          {/* Completion Receipt Banner */}
          {completedReceipt ? (
            <div className="rounded-xl border-2 border-emerald-300 bg-emerald-50/70 p-4 sm:p-5">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="space-y-2">
                  <div className="flex items-center gap-2 text-emerald-900">
                    <CheckCircleIcon className="h-5 w-5 text-emerald-700" />
                    <h2 className="text-base font-bold sm:text-lg">
                      Order Completed Successfully
                    </h2>
                  </div>
                  <div className="grid grid-cols-2 gap-x-6 gap-y-1.5 text-sm sm:grid-cols-4">
                    <div>
                      <span className="block text-xs text-emerald-800/80">
                        Order Token
                      </span>
                      <span className="font-mono font-bold text-emerald-950">
                        {completedReceipt.order_number}
                      </span>
                    </div>
                    <div>
                      <span className="block text-xs text-emerald-800/80">
                        Payment Received
                      </span>
                      <span className="font-bold text-emerald-950">
                        {formatINR(completedReceipt.total_amount)}
                      </span>
                    </div>
                    <div>
                      <span className="block text-xs text-emerald-800/80">
                        Payment Method
                      </span>
                      <span className="font-semibold text-emerald-950">
                        {formatPaymentMethodLabel(
                          completedReceipt.payment_method
                        )}
                      </span>
                    </div>
                    <div>
                      <span className="block text-xs text-emerald-800/80">
                        Food Handover
                      </span>
                      <span className="font-semibold text-emerald-950">
                        Confirmed
                      </span>
                    </div>
                  </div>
                </div>

                <Button
                  type="button"
                  size="lg"
                  onClick={handleNextOrder}
                  className="shrink-0 bg-emerald-700 text-white hover:bg-emerald-800"
                >
                  Next Order
                </Button>
              </div>
            </div>
          ) : null}

          {/* Token Not Found State */}
          {!completedReceipt &&
          activeTokenSearch &&
          !refreshing &&
          workspace?.token_searched &&
          !workspace.verified_order ? (
            <Alert tone="warning" title="Order Token Not Found">
              No order matching token{" "}
              <span className="font-mono font-semibold">
                {workspace.token_searched}
              </span>{" "}
              was found for {canteenName}. Please verify the token characters or
              check whether the student placed the order at a different canteen.
            </Alert>
          ) : null}

          {/* Order Verification & Payment Collection Panel */}
          {!completedReceipt && activeOrder ? (
            <VerifiedOrderPanel
              order={activeOrder}
              timezone={timezone}
              paymentMethod={paymentMethod}
              onPaymentMethodChange={setPaymentMethod}
              confirmChecked={confirmChecked}
              onConfirmCheckedChange={setConfirmChecked}
              submittingAction={submittingAction}
              actionError={actionError}
              uncertainRetryToken={uncertainRetryToken}
              onCheckLatestStatus={() => {
                setActionError(null);
                setUncertainRetryToken(null);
                void fetchWorkspace({
                  silent: true,
                  tokenOverride: uncertainRetryToken ?? activeOrder.order_number,
                });
              }}
              onSubmitAction={(act) => void handleCompleteOrRecord(act)}
            />
          ) : null}
        </CardContent>
      </Card>
      </div>

      {/* Main Two-Column Counter Workspace: Live Ready Queue + Recently Completed */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* Live Ready for Pickup Orders */}
        <Card className="xl:col-span-7">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <CardTitle className="text-base">
                  Ready for Pickup ({workspace?.ready_orders.length ?? 0})
                </CardTitle>
                <CardDescription>
                  Sorted by requested pickup time. Select an order to verify and
                  complete handover.
                </CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            {loading && !workspace ? (
              <div className="space-y-3">
                <Skeleton className="h-24 w-full" />
                <Skeleton className="h-24 w-full" />
              </div>
            ) : !workspace || workspace.ready_orders.length === 0 ? (
              <EmptyState
                title="No orders waiting at the pickup counter"
                description="Orders marked Ready for Pickup in Order Management appear here automatically in real time."
                icon={<TicketIcon className="h-6 w-6 text-stone-400" />}
              />
            ) : (
              <div className="space-y-3">
                {workspace.ready_orders.map((order) => {
                  const isSelected = activeOrder?.id === order.id;
                  return (
                    <div
                      key={order.id}
                      className={`rounded-xl border p-3.5 transition-colors ${
                        isSelected
                          ? "border-brand-500 bg-brand-50/40"
                          : order.is_overdue
                          ? "border-amber-300 bg-amber-50/30"
                          : "border-stone-200 bg-white"
                      }`}
                    >
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                        <div className="min-w-0 flex-1 space-y-1.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="rounded-md bg-stone-900 px-2.5 py-0.5 font-mono text-sm font-bold tracking-wide text-white">
                              {order.order_number}
                            </span>
                            <span className="text-sm font-semibold text-stone-900">
                              {order.student_name}
                            </span>
                            <PaymentStatusBadge status={order.payment_status} />
                            {order.is_overdue ? (
                              <Badge tone="warning">
                                Overdue {order.overdue_minutes ?? 0}m
                              </Badge>
                            ) : null}
                          </div>

                          <p className="text-xs text-stone-600">
                            {order.items
                              .map((it) => `${it.item_name} × ${it.quantity}`)
                              .join(", ")}
                          </p>

                          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-stone-500">
                            <span className="inline-flex items-center gap-1 font-medium text-stone-700">
                              <ClockIcon className="h-3.5 w-3.5 text-stone-400" />
                              Pickup:{" "}
                              {formatPickupSlotRange(
                                order.requested_pickup_time,
                                order.pickup_slot_end,
                                timezone
                              )}
                            </span>
                            <span>
                              Ready:{" "}
                              {formatTimestampInTimezone(order.ready_at, timezone)}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center justify-between gap-3 sm:flex-col sm:items-end">
                          <span className="text-base font-bold tabular-nums text-stone-900">
                            {formatINR(order.total_amount)}
                          </span>
                          <Button
                            type="button"
                            size="sm"
                            variant={isSelected ? "secondary" : "primary"}
                            onClick={() => handleSelectQueueOrder(order)}
                          >
                            {isSelected ? "Selected" : "Collect Order"}
                          </Button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Recently Completed Orders */}
        <Card className="xl:col-span-5">
          <CardHeader className="pb-3">
            <CardTitle className="text-base">
              Recently Completed Today (
              {workspace?.recent_completed_orders.length ?? 0})
            </CardTitle>
            <CardDescription>
              Latest orders paid and handed over today.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {loading && !workspace ? (
              <div className="space-y-3">
                <Skeleton className="h-20 w-full" />
                <Skeleton className="h-20 w-full" />
              </div>
            ) : !workspace || workspace.recent_completed_orders.length === 0 ? (
              <EmptyState
                icon={<CheckCircleIcon className="h-6 w-6 text-stone-400" />}
                title="No completed pickups yet today"
                description="Completed orders will move here immediately after food handover confirmation."
              />
            ) : (
              <div className="space-y-2.5">
                {workspace.recent_completed_orders.map((order) => (
                  <div
                    key={order.id}
                    className="rounded-lg border border-stone-200 bg-stone-50/60 p-3 text-sm"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-bold text-stone-900">
                            {order.order_number}
                          </span>
                          <span className="font-medium text-stone-800">
                            {order.student_name}
                          </span>
                          <Badge tone="success">
                            {formatPaymentMethodLabel(order.payment_method)}
                          </Badge>
                        </div>
                        <p className="mt-1 truncate text-xs text-stone-500">
                          {order.items
                            .map((it) => `${it.item_name} × ${it.quantity}`)
                            .join(", ")}
                        </p>
                      </div>
                      <span className="shrink-0 font-bold tabular-nums text-stone-900">
                        {formatINR(order.total_amount)}
                      </span>
                    </div>

                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-stone-500">
                      <span>
                        Collected:{" "}
                        {formatTimestampInTimezone(
                          order.completed_at ?? order.updated_at,
                          timezone
                        )}
                      </span>
                      {order.completed_by_name ? (
                        <span>By: {order.completed_by_name}</span>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

interface VerifiedOrderPanelProps {
  order: PickupCounterOrder;
  timezone: string;
  paymentMethod: PaymentMethod;
  onPaymentMethodChange: (method: PaymentMethod) => void;
  confirmChecked: boolean;
  onConfirmCheckedChange: (checked: boolean) => void;
  submittingAction: "complete_pickup" | "record_payment" | null;
  actionError: string | null;
  uncertainRetryToken: string | null;
  onCheckLatestStatus: () => void;
  onSubmitAction: (action: "complete_pickup" | "record_payment") => void;
}

function VerifiedOrderPanel({
  order,
  timezone,
  paymentMethod,
  onPaymentMethodChange,
  confirmChecked,
  onConfirmCheckedChange,
  submittingAction,
  actionError,
  uncertainRetryToken,
  onCheckLatestStatus,
  onSubmitAction,
}: VerifiedOrderPanelProps) {
  const eligibility = getOrderCollectionEligibility(order.order_status);
  const isUnpaid = order.payment_status === "unpaid";

  return (
    <div className="rounded-xl border border-stone-200 bg-stone-50/70 p-4 sm:p-5">
      {/* Top Verification Header */}
      <div className="flex flex-col gap-3 border-b border-stone-200 pb-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-stone-500">
            Order Verification
          </p>
          <div className="mt-1 flex flex-wrap items-center gap-2.5">
            <span className="rounded-lg bg-stone-900 px-3 py-1 font-mono text-xl font-bold tracking-wider text-white">
              {order.order_number}
            </span>
            <div>
              <p className="text-base font-bold text-stone-900">
                {order.student_name}
              </p>
              <p className="text-xs text-stone-500">
                {order.canteen_name} &middot; {order.college_name}
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:justify-end">
          <OrderStatusBadge status={order.order_status} />
          <PaymentStatusBadge status={order.payment_status} />
          {order.is_overdue ? (
            <Badge tone="warning">
              Overdue {order.overdue_minutes ?? 0}m
            </Badge>
          ) : null}
        </div>
      </div>

      {/* Eligibility Banner */}
      <div className="mt-4">
        <Alert
          tone={
            eligibility.tone === "danger"
              ? "error"
              : eligibility.tone === "warning"
              ? "warning"
              : eligibility.tone === "success"
              ? "success"
              : "info"
          }
          title={eligibility.message}
        >
          {order.order_status === "completed" && order.completed_at ? (
            <span>
              Collected at{" "}
              {formatTimestampInTimezone(order.completed_at, timezone)}
              {order.completed_by_name
                ? ` by ${order.completed_by_name}`
                : ""}
              .
            </span>
          ) : null}
          {(order.order_status === "cancelled" ||
            order.order_status === "rejected") &&
          order.cancellation_reason ? (
            <span>Reason: {order.cancellation_reason}</span>
          ) : null}
          {order.order_status === "ready_for_pickup" ? (
            <span>
              Verify the student name and food items below before payment
              collection and handover.
            </span>
          ) : null}
        </Alert>
      </div>

      {/* Metadata + Items Grid */}
      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="space-y-3 rounded-lg border border-stone-200 bg-white p-3.5 lg:col-span-6">
          <div className="flex items-center justify-between text-xs text-stone-500">
            <span>Requested Pickup Window</span>
            <span className="font-semibold text-stone-800">
              {formatPickupSlotRange(
                order.requested_pickup_time,
                order.pickup_slot_end,
                timezone
              )}
            </span>
          </div>
          {order.ready_at ? (
            <div className="flex items-center justify-between text-xs text-stone-500">
              <span>Ready Since</span>
              <span className="font-medium text-stone-700">
                {formatTimestampInTimezone(order.ready_at, timezone)}
              </span>
            </div>
          ) : null}

          <div className="border-t border-stone-100 pt-2.5">
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-stone-500">
              Ordered Items
            </p>
            <ul className="space-y-1.5 text-sm">
              {order.items.map((item) => (
                <li
                  key={item.id}
                  className="flex items-center justify-between gap-2"
                >
                  <span className="text-stone-800">
                    {item.item_name}{" "}
                    <span className="font-semibold text-stone-900">
                      × {item.quantity}
                    </span>
                  </span>
                  <span className="tabular-nums text-stone-600">
                    {formatINR(item.subtotal)}
                  </span>
                </li>
              ))}
            </ul>
          </div>

          <div className="flex items-center justify-between border-t border-stone-200 pt-2.5">
            <span className="text-sm font-semibold text-stone-700">
              Total Payable
            </span>
            <span className="text-lg font-bold tabular-nums text-stone-900">
              {formatINR(order.total_amount)}
            </span>
          </div>
        </div>

        {/* Payment Collection & Food Handover Controls */}
        <div className="rounded-lg border border-stone-200 bg-white p-3.5 lg:col-span-6">
          {!eligibility.eligible ? (
            <div className="flex h-full flex-col justify-between space-y-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">
                  Collection &amp; Payment Status
                </p>
                <p className="mt-1.5 text-sm text-stone-700">
                  {eligibility.message}
                </p>
                {order.payment_status === "paid" ? (
                  <div className="mt-3 rounded-md border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900">
                    <p className="font-semibold">
                      Paid via {formatPaymentMethodLabel(order.payment_method)} (
                      {formatINR(order.total_amount)})
                    </p>
                    {order.paid_at ? (
                      <p className="mt-0.5">
                        Recorded at{" "}
                        {formatTimestampInTimezone(order.paid_at, timezone)}
                        {order.paid_by_name ? ` by ${order.paid_by_name}` : ""}
                      </p>
                    ) : null}
                  </div>
                ) : null}
              </div>
              <p className="text-xs text-stone-500">
                Payment collection and food handover are enabled only when order
                status is Ready for Pickup.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {isUnpaid ? (
                <>
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">
                      Pay at Pickup &middot; Select Payment Method
                    </p>
                    <p className="mt-0.5 text-sm font-bold text-stone-900">
                      Total Payable: {formatINR(order.total_amount)}
                    </p>

                    <div className="mt-2.5 grid grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        onClick={() => onPaymentMethodChange("cash")}
                        disabled={Boolean(submittingAction)}
                        className={`rounded-lg border px-3 py-2.5 text-left text-sm font-semibold transition-colors ${
                          paymentMethod === "cash"
                            ? "border-brand-500 bg-brand-50 text-brand-700"
                            : "border-stone-200 bg-white text-stone-700 hover:bg-stone-50"
                        }`}
                      >
                        <span className="block">Cash</span>
                        <span className="block text-[11px] font-normal text-stone-500">
                          Counter cash payment
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => onPaymentMethodChange("upi")}
                        disabled={Boolean(submittingAction)}
                        className={`rounded-lg border px-3 py-2.5 text-left text-sm font-semibold transition-colors ${
                          paymentMethod === "upi"
                            ? "border-brand-500 bg-brand-50 text-brand-700"
                            : "border-stone-200 bg-white text-stone-700 hover:bg-stone-50"
                        }`}
                      >
                        <span className="block">UPI</span>
                        <span className="block text-[11px] font-normal text-stone-500">
                          Direct canteen QR / UPI
                        </span>
                      </button>
                    </div>
                  </div>

                  {paymentMethod === "upi" ? (
                    <Alert tone="info" title="Verify Direct UPI Receipt">
                      Confirm the incoming payment of{" "}
                      <strong>{formatINR(order.total_amount)}</strong> in the
                      canteen&apos;s UPI merchant app or bank alert. Do not rely
                      solely on a screenshot on the student&apos;s phone.
                    </Alert>
                  ) : (
                    <Alert tone="info" title="Verify Cash Receipt">
                      Count and collect{" "}
                      <strong>{formatINR(order.total_amount)}</strong> in cash
                      before handing over the prepared food.
                    </Alert>
                  )}

                  <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-stone-200 bg-stone-50 p-3 text-xs text-stone-800">
                    <input
                      type="checkbox"
                      checked={confirmChecked}
                      onChange={(e) => onConfirmCheckedChange(e.target.checked)}
                      disabled={Boolean(submittingAction)}
                      className="mt-0.5 h-4 w-4 rounded border-stone-300 text-brand-600 focus:ring-brand-500"
                    />
                    <span>
                      {paymentMethod === "cash"
                        ? `I confirm cash payment of ${formatINR(
                            order.total_amount
                          )} has been received and physical food handover is confirmed.`
                        : `I verified successful UPI payment of ${formatINR(
                            order.total_amount
                          )} in the canteen merchant app and confirm physical food handover.`}
                    </span>
                  </label>

                  {actionError ? (
                    <Alert tone="error" title="Collection could not be completed">
                      <div className="space-y-2">
                        <p>{actionError}</p>
                        {uncertainRetryToken ? (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={onCheckLatestStatus}
                          >
                            Check Latest Order Status
                          </Button>
                        ) : null}
                      </div>
                    </Alert>
                  ) : null}

                  <div className="flex flex-col gap-2">
                    <Button
                      type="button"
                      size="lg"
                      className="w-full"
                      disabled={!confirmChecked || Boolean(submittingAction)}
                      onClick={() => onSubmitAction("complete_pickup")}
                    >
                      {submittingAction === "complete_pickup"
                        ? "Completing Order..."
                        : "Confirm Payment & Complete Order"}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={Boolean(submittingAction)}
                      onClick={() => onSubmitAction("record_payment")}
                    >
                      {submittingAction === "record_payment"
                        ? "Recording Payment..."
                        : "Record Payment Only (Handover Later)"}
                    </Button>
                  </div>
                </>
              ) : (
                <>
                  <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900">
                    <p className="font-semibold">
                      Payment Already Recorded:{" "}
                      {formatPaymentMethodLabel(order.payment_method)} (
                      {formatINR(order.total_amount)})
                    </p>
                    <p className="mt-0.5">
                      Recorded{" "}
                      {order.paid_at
                        ? formatTimestampInTimezone(order.paid_at, timezone)
                        : ""}
                      {order.paid_by_name ? ` by ${order.paid_by_name}` : ""}. Do
                      not charge the student again.
                    </p>
                  </div>

                  <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-stone-200 bg-stone-50 p-3 text-xs text-stone-800">
                    <input
                      type="checkbox"
                      checked={confirmChecked}
                      onChange={(e) => onConfirmCheckedChange(e.target.checked)}
                      disabled={Boolean(submittingAction)}
                      className="mt-0.5 h-4 w-4 rounded border-stone-300 text-brand-600 focus:ring-brand-500"
                    />
                    <span>
                      I confirm that all ordered food items have been handed over
                      to {order.student_name}.
                    </span>
                  </label>

                  {actionError ? (
                    <Alert tone="error" title="Handover could not be completed">
                      <div className="space-y-2">
                        <p>{actionError}</p>
                        {uncertainRetryToken ? (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={onCheckLatestStatus}
                          >
                            Check Latest Order Status
                          </Button>
                        ) : null}
                      </div>
                    </Alert>
                  ) : null}

                  <Button
                    type="button"
                    size="lg"
                    className="w-full"
                    disabled={!confirmChecked || Boolean(submittingAction)}
                    onClick={() => onSubmitAction("complete_pickup")}
                  >
                    {submittingAction === "complete_pickup"
                      ? "Completing Handover..."
                      : "Complete Handover"}
                  </Button>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
