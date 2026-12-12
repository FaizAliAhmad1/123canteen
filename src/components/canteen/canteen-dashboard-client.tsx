"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { useCanteenRealtime } from "@/components/canteen/canteen-realtime-context";
import { DashboardSummaryGrid } from "@/components/canteen/dashboard-summary-grid";
import { OperationalStatusCard } from "@/components/canteen/operational-status-card";
import { QuickNavigationGrid } from "@/components/canteen/quick-navigation-grid";
import { QuickOrderingToggle } from "@/components/canteen/quick-ordering-toggle";
import { RecentOrdersCard } from "@/components/canteen/recent-orders-card";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { RefreshCwIcon } from "@/components/ui/icons";
import { SectionHeader } from "@/components/ui/section-header";
import { formatTimeOnlyInTimezone } from "@/lib/canteen/format";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import type { CanteenDashboardPayload } from "@/types/canteen";

interface CanteenDashboardClientProps {
  canteenId: string;
  canteenName: string;
}

export function CanteenDashboardClient({
  canteenId,
  canteenName,
}: CanteenDashboardClientProps) {
  const router = useRouter();
  const [dashboard, setDashboard] = useState<CanteenDashboardPayload | null>(null);
  const [lastUpdated, setLastUpdated] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [joiningCodeHint, setJoiningCodeHint] = useState<string | null>(null);
  const [generatedCode, setGeneratedCode] = useState<string | null>(null);
  const [isRotatingCode, setIsRotatingCode] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const { ordersRevision } = useCanteenRealtime();

  useEffect(() => {
    let active = true;
    async function loadJoiningCodeHint() {
      try {
        const supabase = createClient();
        const { data } = await supabase.rpc("get_canteen_joining_code_hint");
        const res = data as { success?: boolean; code_hint?: string | null } | null;
        if (active && res?.success && res.code_hint) {
          if (res.code_hint.includes("*")) {
            setJoiningCodeHint(res.code_hint);
          } else {
            setGeneratedCode(res.code_hint);
          }
        }
      } catch {
        // Ignore if RPC not yet applied
      }
    }
    void loadJoiningCodeHint();
    return () => {
      active = false;
    };
  }, []);

  async function handleRotateJoiningCode() {
    if (isRotatingCode) return;
    setIsRotatingCode(true);
    setCopiedCode(false);
    try {
      const supabase = createClient();
      const { data } = await supabase.rpc("rotate_canteen_joining_code");
      const res = data as { success?: boolean; joining_code?: string } | null;
      if (res?.success && res.joining_code) {
        setGeneratedCode(res.joining_code);
        setJoiningCodeHint(null);
      }
    } finally {
      setIsRotatingCode(false);
    }
  }

  const fetchDashboard = useCallback(
    async (manual = false) => {
      if (manual) {
        setIsRefreshing(true);
      } else {
        setIsLoading(true);
      }
      setErrorMessage(null);

      try {
        const res = await fetch(
          `/api/canteen/dashboard?canteenId=${encodeURIComponent(canteenId)}`,
          { cache: "no-store" }
        );

        const body = (await res.json().catch(() => null)) as {
          dashboard?: CanteenDashboardPayload;
          fetchedAt?: string;
          error?: string;
        } | null;

        if (!res.ok || !body?.dashboard) {
          setErrorMessage(
            body?.error ?? "Unable to load canteen dashboard data from Supabase."
          );
          return;
        }

        setDashboard(body.dashboard);
        setLastUpdated(body.fetchedAt ?? new Date().toISOString());
      } catch {
        setErrorMessage(
          "Database connection failed while refreshing the dashboard. Please try again."
        );
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [canteenId]
  );

  useEffect(() => {
    setDashboard(null);
    void fetchDashboard(false);
  }, [fetchDashboard]);

  useEffect(() => {
    if (ordersRevision > 0) {
      void fetchDashboard(true);
    }
  }, [ordersRevision, fetchDashboard]);

  useEffect(() => {
    function onVisibilityChange() {
      if (document.visibilityState === "visible") {
        void fetchDashboard(true);
      }
    }
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () =>
      document.removeEventListener("visibilitychange", onVisibilityChange);
  }, [fetchDashboard]);

  const timezone = dashboard?.operational_status.timezone ?? "Asia/Kolkata";

  return (
    <div className="space-y-6">
      <SectionHeader
        title={`${canteenName} Dashboard`}
        description="Operational overview for today's service."
        action={
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-xs text-stone-500">
              {lastUpdated
                ? `Last updated: ${formatTimeOnlyInTimezone(lastUpdated, timezone)}`
                : isLoading
                  ? "Fetching latest data..."
                  : "Not loaded"}
            </span>
            <Button
              type="button"
              variant="outline"
              size="md"
              onClick={() => void fetchDashboard(true)}
              disabled={isLoading || isRefreshing}
              className="min-h-[44px]"
            >
              <RefreshCwIcon
                className={cn("h-4 w-4", isRefreshing && "animate-spin")}
              />
              <span>{isRefreshing ? "Refreshing..." : "Refresh"}</span>
            </Button>
          </div>
        }
      />

      {errorMessage ? (
        <Alert tone="error" title="Unable to load dashboard">
          <p>{errorMessage}</p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void fetchDashboard(true)}
            className="mt-3"
          >
            Retry
          </Button>
        </Alert>
      ) : null}

      <DashboardSummaryGrid
        summary={dashboard?.summary ?? null}
        isLoading={isLoading}
      />

      <OperationalStatusCard
        status={dashboard?.operational_status ?? null}
        isLoading={isLoading}
        action={
          dashboard?.operational_status ? (
            <QuickOrderingToggle
              canteenId={canteenId}
              configured={dashboard.operational_status.configured}
              isAcceptingOrders={dashboard.operational_status.is_accepting_orders}
              compact
              onUpdated={() => {
                void fetchDashboard(true);
                router.refresh();
              }}
            />
          ) : null
        }
      />

      <RecentOrdersCard
        orders={dashboard?.recent_orders ?? null}
        timezone={timezone}
        isLoading={isLoading}
      />

      <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="text-sm font-semibold text-stone-900">
              Student Campus Joining Code
            </h3>
            <p className="mt-0.5 text-xs text-stone-500">
              Students use this code to register and link their account to your college.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {generatedCode ? (
              <>
                <span className="rounded-lg border border-stone-200 bg-stone-50 px-3 py-1.5 font-mono text-sm font-bold tracking-wider text-stone-900">
                  {generatedCode}
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(generatedCode);
                      setCopiedCode(true);
                    } catch {
                      // Ignore clipboard errors
                    }
                  }}
                >
                  {copiedCode ? "Copied!" : "Copy"}
                </Button>
              </>
            ) : joiningCodeHint ? (
              <span className="rounded-lg border border-stone-200 bg-stone-50 px-3 py-1.5 font-mono text-sm font-semibold tracking-wider text-stone-700">
                {joiningCodeHint}
              </span>
            ) : (
              <span className="text-xs text-stone-500">No active code</span>
            )}
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={isRotatingCode}
              onClick={() => void handleRotateJoiningCode()}
            >
              {isRotatingCode
                ? "Generating..."
                : generatedCode || joiningCodeHint
                  ? "Generate New Code"
                  : "Generate Code"}
            </Button>
          </div>
        </div>
      </div>

      <QuickNavigationGrid />
    </div>
  );
}
