"use client";

import { useCallback, useEffect, useRef, useState } from "react";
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
import { RefreshCwIcon, SearchIcon, TicketIcon } from "@/components/ui/icons";
import { Skeleton } from "@/components/ui/skeleton";
import {
  formatINR,
  formatTimestampInTimezone,
} from "@/lib/canteen/format";
import type {
  CanteenPaymentHistoryPayload,
  OrderDatePreset,
  PaymentMethodFilter,
} from "@/types/canteen";

const PAGE_SIZE = 10;

const DATE_PRESETS: Array<{ value: OrderDatePreset; label: string }> = [
  { value: "today", label: "Today" },
  { value: "yesterday", label: "Yesterday" },
  { value: "last_7_days", label: "Last 7 Days" },
  { value: "custom", label: "Custom" },
  { value: "all", label: "All Time" },
];

const METHOD_FILTERS: Array<{ value: PaymentMethodFilter; label: string }> = [
  { value: "all", label: "All Methods" },
  { value: "cash", label: "Cash" },
  { value: "upi", label: "UPI" },
];

export function CanteenPaymentHistoryCard({
  canteenId,
  ordersRevision,
}: {
  canteenId: string;
  ordersRevision: number;
}) {
  const hasMountedRef = useRef(false);

  const [datePreset, setDatePreset] = useState<OrderDatePreset>("today");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [paymentMethod, setPaymentMethod] =
    useState<PaymentMethodFilter>("all");
  const [searchText, setSearchText] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [offset, setOffset] = useState(0);

  const [history, setHistory] = useState<CanteenPaymentHistoryPayload | null>(
    null
  );
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchText.trim());
      setOffset(0);
    }, 250);
    return () => clearTimeout(timer);
  }, [searchText]);

  const fetchPayments = useCallback(
    async (silent = false) => {
      if (datePreset === "custom" && (!dateFrom || !dateTo)) {
        return;
      }

      if (silent) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }

      try {
        const params = new URLSearchParams({
          canteenId,
          datePreset,
          paymentMethod,
          limit: String(PAGE_SIZE),
          offset: String(offset),
        });
        if (datePreset === "custom" && dateFrom && dateTo) {
          params.set("dateFrom", dateFrom);
          params.set("dateTo", dateTo);
        }
        if (debouncedSearch) {
          params.set("search", debouncedSearch);
        }

        const res = await fetch(`/api/canteen/payments?${params.toString()}`, {
          cache: "no-store",
        });
        const body = (await res.json().catch(() => null)) as {
          error?: string;
          history?: CanteenPaymentHistoryPayload;
        } | null;

        if (!res.ok || !body?.history) {
          throw new Error(body?.error ?? "Unable to load payment history.");
        }

        setHistory(body.history);
        setErrorMessage(null);
      } catch (err) {
        setErrorMessage(
          err instanceof Error ? err.message : "Unable to load payment history."
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [canteenId, datePreset, dateFrom, dateTo, paymentMethod, debouncedSearch, offset]
  );

  useEffect(() => {
    setOffset(0);
  }, [canteenId]);

  useEffect(() => {
    void fetchPayments(false);
  }, [fetchPayments]);

  useEffect(() => {
    if (!hasMountedRef.current) {
      hasMountedRef.current = true;
      return;
    }
    if (ordersRevision > 0) {
      void fetchPayments(true);
    }
  }, [ordersRevision, fetchPayments]);

  const timezone = history?.timezone ?? "Asia/Kolkata";
  const summary = history?.summary ?? {
    total_amount: 0,
    total_count: 0,
    cash_amount: 0,
    cash_count: 0,
    upi_amount: 0,
    upi_count: 0,
  };
  const totalFiltered = history?.total_filtered_count ?? 0;
  const rows = history?.payments ?? [];

  return (
    <Card id="payment-history">
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <CardTitle className="text-base">
            Recorded Payment History
          </CardTitle>
          <CardDescription>
            Authoritative log of Cash and direct UPI payments collected at the
            pickup counter.
          </CardDescription>
        </div>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={loading || refreshing}
          onClick={() => void fetchPayments(true)}
        >
          <RefreshCwIcon
            className={`mr-1.5 h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`}
          />
          {refreshing ? "Refreshing..." : "Refresh"}
        </Button>
      </CardHeader>

      <CardContent className="space-y-4">
        {/* Cash / UPI Breakdown Strip */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-stone-200 bg-stone-50 p-3">
            <p className="text-xs font-medium text-stone-500">Total Collected</p>
            <p className="mt-1 text-lg font-bold tabular-nums text-stone-900">
              {formatINR(summary.total_amount)}
            </p>
            <p className="text-[11px] text-stone-500">
              {summary.total_count} paid{" "}
              {summary.total_count === 1 ? "order" : "orders"}
            </p>
          </div>
          <div className="rounded-xl border border-stone-200 bg-stone-50 p-3">
            <p className="text-xs font-medium text-stone-500">Cash Payments</p>
            <p className="mt-1 text-lg font-bold tabular-nums text-stone-900">
              {formatINR(summary.cash_amount)}
            </p>
            <p className="text-[11px] text-stone-500">
              {summary.cash_count}{" "}
              {summary.cash_count === 1 ? "order" : "orders"}
            </p>
          </div>
          <div className="rounded-xl border border-stone-200 bg-stone-50 p-3">
            <p className="text-xs font-medium text-stone-500">UPI Payments</p>
            <p className="mt-1 text-lg font-bold tabular-nums text-stone-900">
              {formatINR(summary.upi_amount)}
            </p>
            <p className="text-[11px] text-stone-500">
              {summary.upi_count}{" "}
              {summary.upi_count === 1 ? "order" : "orders"}
            </p>
          </div>
        </div>

        {/* Filters */}
        <div className="flex flex-col gap-3 rounded-xl border border-stone-200 bg-stone-50/50 p-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {DATE_PRESETS.map((preset) => (
              <button
                key={preset.value}
                type="button"
                onClick={() => {
                  setDatePreset(preset.value);
                  setOffset(0);
                }}
                className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors ${
                  datePreset === preset.value
                    ? "bg-stone-900 text-white"
                    : "bg-white text-stone-700 ring-1 ring-stone-200 hover:bg-stone-100"
                }`}
              >
                {preset.label}
              </button>
            ))}

            <div className="mx-1 hidden h-4 w-px bg-stone-300 sm:block" />

            {METHOD_FILTERS.map((methodOpt) => (
              <button
                key={methodOpt.value}
                type="button"
                onClick={() => {
                  setPaymentMethod(methodOpt.value);
                  setOffset(0);
                }}
                className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors ${
                  paymentMethod === methodOpt.value
                    ? "bg-brand-600 text-white"
                    : "bg-white text-stone-700 ring-1 ring-stone-200 hover:bg-stone-100"
                }`}
              >
                {methodOpt.label}
              </button>
            ))}
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            {datePreset === "custom" ? (
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="date"
                  value={dateFrom}
                  onChange={(e) => {
                    setDateFrom(e.target.value);
                    setOffset(0);
                  }}
                  aria-label="Payment history from date"
                  className="h-9 rounded-xl border border-stone-300 bg-white px-3 text-xs text-stone-900 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
                />
                <span className="text-xs text-stone-500">to</span>
                <input
                  type="date"
                  value={dateTo}
                  onChange={(e) => {
                    setDateTo(e.target.value);
                    setOffset(0);
                  }}
                  aria-label="Payment history to date"
                  className="h-9 rounded-xl border border-stone-300 bg-white px-3 text-xs text-stone-900 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
                />
              </div>
            ) : null}

            <div className="relative flex-1">
              <SearchIcon className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-stone-400" />
              <input
                type="text"
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder="Search by order token or student name..."
                aria-label="Search payment history"
                className="h-9 w-full rounded-xl border border-stone-300 bg-white pl-8 pr-3 text-xs text-stone-900 placeholder:text-stone-400 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
              />
            </div>
          </div>
        </div>

        {errorMessage ? (
          <Alert tone="error" title="Could not load payment history">
            {errorMessage}
          </Alert>
        ) : null}

        {loading && !history ? (
          <div className="space-y-2">
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
          </div>
        ) : rows.length === 0 ? (
          <EmptyState
            icon={<TicketIcon className="h-6 w-6 text-stone-400" />}
            title="No recorded payments match these filters"
            description="Paid orders will appear here once canteen staff record Cash or direct UPI payment at the counter."
          />
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden overflow-x-auto rounded-xl border border-stone-200 md:block">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-stone-200 bg-stone-50 text-[11px] font-semibold uppercase tracking-wide text-stone-500">
                  <tr>
                    <th className="px-3.5 py-2.5">Token</th>
                    <th className="px-3.5 py-2.5">Student</th>
                    <th className="px-3.5 py-2.5">Method</th>
                    <th className="px-3.5 py-2.5">Status</th>
                    <th className="px-3.5 py-2.5">Order State</th>
                    <th className="px-3.5 py-2.5">Paid At</th>
                    <th className="px-3.5 py-2.5">Recorded By</th>
                    <th className="px-3.5 py-2.5 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 bg-white">
                  {rows.map((row) => (
                    <tr key={row.id} className="hover:bg-stone-50/70">
                      <td className="px-3.5 py-2.5 font-mono font-bold text-stone-900">
                        {row.order_number}
                      </td>
                      <td className="px-3.5 py-2.5 font-medium text-stone-800">
                        {row.student_name}
                      </td>
                      <td className="px-3.5 py-2.5">
                        <Badge tone="neutral">
                          {row.payment_method === "upi" ? "UPI" : "Cash"}
                        </Badge>
                      </td>
                      <td className="px-3.5 py-2.5">
                        <PaymentStatusBadge status={row.payment_status} />
                      </td>
                      <td className="px-3.5 py-2.5">
                        <OrderStatusBadge status={row.order_status} />
                      </td>
                      <td className="px-3.5 py-2.5 text-stone-600">
                        {formatTimestampInTimezone(row.paid_at, timezone)}
                      </td>
                      <td className="px-3.5 py-2.5 text-stone-600">
                        {row.recorded_by_name ?? "--"}
                      </td>
                      <td className="px-3.5 py-2.5 text-right font-mono font-bold text-stone-900">
                        {formatINR(row.total_amount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards */}
            <div className="space-y-2.5 md:hidden">
              {rows.map((row) => (
                <div
                  key={row.id}
                  className="rounded-xl border border-stone-200 bg-white p-3 text-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-bold text-stone-900">
                          {row.order_number}
                        </span>
                        <span className="font-medium text-stone-800">
                          {row.student_name}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-stone-500">
                        {formatTimestampInTimezone(row.paid_at, timezone)}
                        {row.recorded_by_name
                          ? ` · By ${row.recorded_by_name}`
                          : ""}
                      </p>
                    </div>
                    <span className="font-mono text-sm font-bold text-stone-900">
                      {formatINR(row.total_amount)}
                    </span>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    <Badge tone="neutral">
                      {row.payment_method === "upi" ? "UPI" : "Cash"}
                    </Badge>
                    <PaymentStatusBadge status={row.payment_status} />
                    <OrderStatusBadge status={row.order_status} />
                  </div>
                </div>
              ))}
            </div>
          </>
        )}

        {/* Pagination */}
        {totalFiltered > PAGE_SIZE ? (
          <div className="flex items-center justify-between border-t border-stone-200 pt-3 text-xs text-stone-600">
            <span>
              Showing {offset + 1}–{Math.min(offset + PAGE_SIZE, totalFiltered)}{" "}
              of {totalFiltered} payments
            </span>
            <div className="flex gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={offset === 0 || refreshing}
                onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}
              >
                Previous
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={offset + PAGE_SIZE >= totalFiltered || refreshing}
                onClick={() => setOffset(offset + PAGE_SIZE)}
              >
                Next
              </Button>
            </div>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
