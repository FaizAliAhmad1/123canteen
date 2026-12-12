"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { QuickOrderingToggle } from "@/components/canteen/quick-ordering-toggle";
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
import { ClockIcon, RefreshCwIcon } from "@/components/ui/icons";
import { SectionHeader } from "@/components/ui/section-header";
import { Skeleton } from "@/components/ui/skeleton";
import { formatSqlTime } from "@/lib/canteen/format";
import { cn } from "@/lib/utils";
import type { CanteenSettingsRecord } from "@/types/canteen";

interface CanteenSettingsClientProps {
  canteenId: string;
  canteenName: string;
}

function toInputTime(sqlTime: string | null | undefined, fallback: string): string {
  if (!sqlTime) return fallback;
  const parts = sqlTime.split(":");
  if (parts.length >= 2) {
    return `${parts[0].padStart(2, "0")}:${parts[1].padStart(2, "0")}`;
  }
  return fallback;
}

function parseMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return -1;
  return h * 60 + m;
}

function formatMinutesLabel(totalMins: number): string {
  const hh = String(Math.floor(totalMins / 60)).padStart(2, "0");
  const mm = String(totalMins % 60).padStart(2, "0");
  return formatSqlTime(`${hh}:${mm}:00`);
}

export function CanteenSettingsClient({
  canteenId,
  canteenName,
}: CanteenSettingsClientProps) {
  const router = useRouter();

  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveSuccess, setSaveSuccess] = useState<string | null>(null);
  const [savedRecord, setSavedRecord] = useState<CanteenSettingsRecord | null>(
    null
  );

  const [isAcceptingOrders, setIsAcceptingOrders] = useState(true);
  const [orderingStart, setOrderingStart] = useState("08:00");
  const [orderingEnd, setOrderingEnd] = useState("16:00");
  const [pickupStart, setPickupStart] = useState("08:30");
  const [pickupEnd, setPickupEnd] = useState("17:00");
  const [slotDuration, setSlotDuration] = useState("15");
  const [maxOrdersPerSlot, setMaxOrdersPerSlot] = useState("30");
  const [timezone, setTimezone] = useState("Asia/Kolkata");

  const applyRecord = useCallback((rec: CanteenSettingsRecord | null) => {
    setSavedRecord(rec);
    if (!rec) return;
    setIsAcceptingOrders(rec.is_accepting_orders);
    setOrderingStart(toInputTime(rec.ordering_start_time, "08:00"));
    setOrderingEnd(toInputTime(rec.ordering_end_time, "16:00"));
    setPickupStart(toInputTime(rec.pickup_start_time, "08:30"));
    setPickupEnd(toInputTime(rec.pickup_end_time, "17:00"));
    setSlotDuration(String(rec.slot_duration_minutes));
    setMaxOrdersPerSlot(String(rec.max_orders_per_slot));
    setTimezone(rec.timezone || "Asia/Kolkata");
  }, []);

  const loadSettings = useCallback(
    async (manual = false) => {
      if (manual) {
        setIsRefreshing(true);
      } else {
        setIsLoading(true);
      }
      setLoadError(null);

      try {
        const res = await fetch(
          `/api/canteen/settings?canteenId=${encodeURIComponent(canteenId)}`,
          { cache: "no-store" }
        );
        const json = (await res.json().catch(() => null)) as {
          settings?: CanteenSettingsRecord | null;
          error?: string;
        } | null;

        if (!res.ok) {
          setLoadError(
            json?.error ?? "Unable to load canteen settings from Supabase."
          );
          return;
        }

        applyRecord(json?.settings ?? null);
      } catch {
        setLoadError(
          "Database connection failed while loading canteen settings."
        );
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [canteenId, applyRecord]
  );

  useEffect(() => {
    void loadSettings(false);
  }, [loadSettings]);

  const previewSlots = useMemo(() => {
    const startMins = parseMinutes(pickupStart);
    const endMins = parseMinutes(pickupEnd);
    const dur = Number(slotDuration);
    if (
      startMins < 0 ||
      endMins <= startMins ||
      !Number.isInteger(dur) ||
      dur <= 0
    ) {
      return [];
    }

    const list: string[] = [];
    for (let cursor = startMins; cursor < endMins && list.length < 8; cursor += dur) {
      const slotEnd = Math.min(endMins, cursor + dur);
      if (slotEnd - cursor < 1) break;
      list.push(`${formatMinutesLabel(cursor)} - ${formatMinutesLabel(slotEnd)}`);
    }
    return list;
  }, [pickupStart, pickupEnd, slotDuration]);

  async function handleSave(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (isSaving) return;

    setSaveError(null);
    setSaveSuccess(null);

    const oStart = parseMinutes(orderingStart);
    const oEnd = parseMinutes(orderingEnd);
    const pStart = parseMinutes(pickupStart);
    const pEnd = parseMinutes(pickupEnd);
    const durNum = Number(slotDuration);
    const capNum = Number(maxOrdersPerSlot);

    if (oStart < 0 || oEnd <= oStart) {
      setSaveError("Ordering start time must be earlier than ordering end time.");
      return;
    }

    if (pStart < 0 || pEnd <= pStart) {
      setSaveError("Pickup start time must be earlier than pickup end time.");
      return;
    }

    if (!Number.isInteger(durNum) || durNum <= 0 || durNum > 180) {
      setSaveError("Pickup slot duration must be a whole number between 1 and 180 minutes.");
      return;
    }

    if (pEnd - pStart < durNum) {
      setSaveError("Pickup window must accommodate at least one full pickup slot.");
      return;
    }

    if (!Number.isInteger(capNum) || capNum <= 0 || capNum > 500) {
      setSaveError("Maximum orders per slot must be a positive whole number (1 to 500).");
      return;
    }

    setIsSaving(true);
    try {
      const res = await fetch("/api/canteen/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({
          canteenId,
          isAcceptingOrders,
          orderingStartTime: orderingStart,
          orderingEndTime: orderingEnd,
          pickupStartTime: pickupStart,
          pickupEndTime: pickupEnd,
          slotDurationMinutes: durNum,
          maxOrdersPerSlot: capNum,
          timezone,
        }),
      });

      const json = (await res.json().catch(() => null)) as {
        settings?: CanteenSettingsRecord;
        error?: string;
      } | null;

      if (!res.ok || !json?.settings) {
        setSaveError(
          json?.error ?? "Unable to save operational settings."
        );
        return;
      }

      applyRecord(json.settings);
      setSaveSuccess("Operational settings saved to Supabase.");
      router.refresh();
    } catch {
      setSaveError(
        "Network failure while saving canteen settings. Please retry."
      );
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <SectionHeader
        title={`${canteenName} Settings`}
        description="Configure ordering status, service hours, pickup slot duration, and slot capacity."
        action={
          <div className="flex flex-wrap items-center gap-2.5">
            <Button
              type="button"
              variant="outline"
              size="md"
              disabled={isLoading || isRefreshing}
              onClick={() => void loadSettings(true)}
              className="min-h-[42px]"
            >
              <RefreshCwIcon
                className={cn("h-4 w-4", isRefreshing && "animate-spin")}
              />
              <span>{isRefreshing ? "Refreshing..." : "Refresh"}</span>
            </Button>
            {savedRecord ? (
              <QuickOrderingToggle
                canteenId={canteenId}
                configured
                isAcceptingOrders={savedRecord.is_accepting_orders}
                compact
                onUpdated={() => {
                  void loadSettings(true);
                  router.refresh();
                }}
              />
            ) : null}
          </div>
        }
      />

      {loadError ? (
        <Alert tone="error" title="Could not load settings">
          <p>{loadError}</p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void loadSettings(true)}
            className="mt-2"
          >
            Retry
          </Button>
        </Alert>
      ) : null}

      {isLoading ? (
        <Skeleton className="h-96 w-full rounded-2xl" />
      ) : (
        <form onSubmit={(e) => void handleSave(e)} className="space-y-6">
          {saveError ? (
            <Alert tone="error" title="Settings validation or conflict">
              <p>{saveError}</p>
            </Alert>
          ) : null}

          {saveSuccess ? (
            <Alert tone="success" title="Settings updated">
              <p>{saveSuccess}</p>
            </Alert>
          ) : null}

          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle>Order Intake Status</CardTitle>
                  <CardDescription>
                    Control whether students can place new orders during configured hours.
                  </CardDescription>
                </div>
                <Badge tone={isAcceptingOrders ? "success" : "warning"}>
                  <ClockIcon className="h-3.5 w-3.5" />
                  {isAcceptingOrders ? "Accepting Orders" : "Orders Stopped"}
                </Badge>
              </div>
            </CardHeader>
            <CardContent className="grid gap-3 sm:grid-cols-2">
              <label
                className={cn(
                  "flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 text-sm",
                  isAcceptingOrders
                    ? "border-brand-600 bg-brand-50/50"
                    : "border-stone-200 bg-white"
                )}
              >
                <input
                  type="radio"
                  name="accepting-orders"
                  checked={isAcceptingOrders}
                  onChange={() => setIsAcceptingOrders(true)}
                  className="mt-0.5 h-4 w-4 text-brand-600"
                />
                <div>
                  <p className="font-semibold text-stone-900">Accepting Orders</p>
                  <p className="text-xs text-stone-500">
                    Students can place pre-orders within ordering timings.
                  </p>
                </div>
              </label>

              <label
                className={cn(
                  "flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 text-sm",
                  !isAcceptingOrders
                    ? "border-red-300 bg-red-50/50"
                    : "border-stone-200 bg-white"
                )}
              >
                <input
                  type="radio"
                  name="accepting-orders"
                  checked={!isAcceptingOrders}
                  onChange={() => setIsAcceptingOrders(false)}
                  className="mt-0.5 h-4 w-4 text-red-600"
                />
                <div>
                  <p className="font-semibold text-stone-900">Stop Accepting Orders</p>
                  <p className="text-xs text-stone-500">
                    Blocks new student orders while keeping existing orders active.
                  </p>
                </div>
              </label>
            </CardContent>
          </Card>

          <div className="grid gap-6 md:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Ordering Window ({timezone})</CardTitle>
                <CardDescription>
                  Same-day window when students are allowed to submit orders.
                </CardDescription>
              </CardHeader>
              <CardContent className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="ordering-start"
                    className="block text-xs font-semibold uppercase tracking-wide text-stone-600"
                  >
                    Ordering Start Time
                  </label>
                  <input
                    id="ordering-start"
                    type="time"
                    required
                    value={orderingStart}
                    onChange={(e) => setOrderingStart(e.target.value)}
                    className="mt-1.5 h-11 w-full rounded-xl border border-stone-300 bg-white px-3 text-sm text-stone-900"
                  />
                </div>

                <div>
                  <label
                    htmlFor="ordering-end"
                    className="block text-xs font-semibold uppercase tracking-wide text-stone-600"
                  >
                    Ordering End Time
                  </label>
                  <input
                    id="ordering-end"
                    type="time"
                    required
                    value={orderingEnd}
                    onChange={(e) => setOrderingEnd(e.target.value)}
                    className="mt-1.5 h-11 w-full rounded-xl border border-stone-300 bg-white px-3 text-sm text-stone-900"
                  />
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Pickup Window ({timezone})</CardTitle>
                <CardDescription>
                  Collection hours used to generate available student pickup slots.
                </CardDescription>
              </CardHeader>
              <CardContent className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="pickup-start"
                    className="block text-xs font-semibold uppercase tracking-wide text-stone-600"
                  >
                    Pickup Start Time
                  </label>
                  <input
                    id="pickup-start"
                    type="time"
                    required
                    value={pickupStart}
                    onChange={(e) => setPickupStart(e.target.value)}
                    className="mt-1.5 h-11 w-full rounded-xl border border-stone-300 bg-white px-3 text-sm text-stone-900"
                  />
                </div>

                <div>
                  <label
                    htmlFor="pickup-end"
                    className="block text-xs font-semibold uppercase tracking-wide text-stone-600"
                  >
                    Pickup End Time
                  </label>
                  <input
                    id="pickup-end"
                    type="time"
                    required
                    value={pickupEnd}
                    onChange={(e) => setPickupEnd(e.target.value)}
                    className="mt-1.5 h-11 w-full rounded-xl border border-stone-300 bg-white px-3 text-sm text-stone-900"
                  />
                </div>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle>Pickup Capacity & Timezone</CardTitle>
              <CardDescription>
                Control slot length and maximum orders accepted per pickup window.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-3">
                <div>
                  <label
                    htmlFor="slot-duration"
                    className="block text-xs font-semibold uppercase tracking-wide text-stone-600"
                  >
                    Slot Duration (Minutes)
                  </label>
                  <input
                    id="slot-duration"
                    type="number"
                    min={1}
                    max={180}
                    step={1}
                    required
                    value={slotDuration}
                    onChange={(e) => setSlotDuration(e.target.value)}
                    className="mt-1.5 h-11 w-full rounded-xl border border-stone-300 bg-white px-3 font-mono text-sm text-stone-900"
                  />
                </div>

                <div>
                  <label
                    htmlFor="max-orders-per-slot"
                    className="block text-xs font-semibold uppercase tracking-wide text-stone-600"
                  >
                    Max Orders Per Slot
                  </label>
                  <input
                    id="max-orders-per-slot"
                    type="number"
                    min={1}
                    max={500}
                    step={1}
                    required
                    value={maxOrdersPerSlot}
                    onChange={(e) => setMaxOrdersPerSlot(e.target.value)}
                    className="mt-1.5 h-11 w-full rounded-xl border border-stone-300 bg-white px-3 font-mono text-sm text-stone-900"
                  />
                </div>

                <div>
                  <label
                    htmlFor="canteen-timezone"
                    className="block text-xs font-semibold uppercase tracking-wide text-stone-600"
                  >
                    Timezone
                  </label>
                  <select
                    id="canteen-timezone"
                    value={timezone}
                    onChange={(e) => setTimezone(e.target.value)}
                    className="mt-1.5 h-11 w-full rounded-xl border border-stone-300 bg-white px-3 text-sm text-stone-900"
                  >
                    <option value="Asia/Kolkata">Asia/Kolkata (IST)</option>
                  </select>
                </div>
              </div>

              {previewSlots.length > 0 ? (
                <div className="rounded-xl border border-stone-200 bg-stone-50 p-3.5">
                  <p className="text-xs font-semibold text-stone-600">
                    Sample Pickup Slots Preview (First {previewSlots.length})
                  </p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {previewSlots.map((slotLabel) => (
                      <Badge key={slotLabel} tone="neutral">
                        <span className="font-mono">{slotLabel}</span>
                      </Badge>
                    ))}
                  </div>
                </div>
              ) : null}
            </CardContent>
          </Card>

          <div className="flex justify-end">
            <Button
              type="submit"
              variant="primary"
              size="lg"
              disabled={isSaving}
              className="min-h-[48px] px-8"
            >
              {isSaving ? "Saving Settings..." : "Save Operational Settings"}
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
