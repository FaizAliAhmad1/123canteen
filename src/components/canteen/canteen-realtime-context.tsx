"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { AppNotification } from "@/components/ui/notification-center";
import { formatINR, formatTimeOnlyInTimezone } from "@/lib/canteen/format";
import {
  mapSubscribeStatusToConnectionState,
  REALTIME_FALLBACK_POLL_MS,
  type RealtimeConnectionState,
} from "@/lib/realtime/connection";
import {
  loadCanteenSoundPreference,
  playNewOrderChime,
  saveCanteenSoundPreference,
  unlockNotificationAudio,
} from "@/lib/realtime/sound";
import { createClient } from "@/lib/supabase/client";

interface CanteenRealtimeContextValue {
  connectionState: RealtimeConnectionState;
  ordersRevision: number;
  highlightedOrderIds: string[];
  notifications: AppNotification[];
  soundEnabled: boolean;
  toggleSound: () => Promise<void>;
  dismissNotification: (id: string) => void;
  clearHighlight: (orderId: string) => void;
}

const CanteenRealtimeContext = createContext<CanteenRealtimeContextValue | null>(
  null
);

interface OrderRowPayload {
  id: string;
  canteen_id: string;
  order_number: string;
  total_amount: number;
  order_status: string;
  requested_pickup_time: string;
  updated_at: string;
  created_at: string;
}

export function CanteenRealtimeProvider({
  staffId,
  selectedCanteenId,
  children,
}: {
  staffId: string;
  selectedCanteenId: string;
  children: ReactNode;
}) {
  const [connectionState, setConnectionState] =
    useState<RealtimeConnectionState>("reconnecting");
  const [ordersRevision, setOrdersRevision] = useState(0);
  const [highlightedOrderIds, setHighlightedOrderIds] = useState<string[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [soundEnabled, setSoundEnabled] = useState(false);

  const soundEnabledRef = useRef(false);
  soundEnabledRef.current = soundEnabled;

  const seenAlertsRef = useRef<Set<string>>(new Set());
  const rowFreshnessRef = useRef<Map<string, string>>(new Map());
  const prevConnRef = useRef<RealtimeConnectionState>("reconnecting");
  const batchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const subscriptionStartedAtRef = useRef<number>(Date.now());

  useEffect(() => {
    setSoundEnabled(loadCanteenSoundPreference(staffId));
  }, [staffId]);

  const scheduleBatchedRefresh = useCallback(() => {
    if (batchTimerRef.current) return;
    batchTimerRef.current = setTimeout(() => {
      batchTimerRef.current = null;
      setOrdersRevision((rev) => rev + 1);
    }, 250);
  }, []);

  useEffect(() => {
    // Reset alerts/highlights cleanly when switching canteens so events never bleed across canteens
    setNotifications([]);
    setHighlightedOrderIds([]);
    seenAlertsRef.current.clear();
    rowFreshnessRef.current.clear();
    subscriptionStartedAtRef.current = Date.now();
    setConnectionState(
      typeof navigator !== "undefined" && !navigator.onLine
        ? "offline"
        : "reconnecting"
    );

    const supabase = createClient();
    const channel = supabase
      .channel(`canteen-orders-${selectedCanteenId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "orders",
          filter: `canteen_id=eq.${selectedCanteenId}`,
        },
        (payload) => {
          const row = (payload.new ?? payload.old) as Partial<OrderRowPayload> | null;
          if (!row?.id || row.canteen_id !== selectedCanteenId) return;

          if (payload.eventType === "INSERT" || payload.eventType === "UPDATE") {
            const incomingUpdatedAt = row.updated_at ?? new Date().toISOString();
            const existingUpdatedAt = rowFreshnessRef.current.get(row.id);
            if (existingUpdatedAt && incomingUpdatedAt < existingUpdatedAt) {
              return;
            }
            rowFreshnessRef.current.set(row.id, incomingUpdatedAt);
          }

          scheduleBatchedRefresh();

          if (
            payload.eventType === "INSERT" &&
            row.order_status === "placed" &&
            row.order_number
          ) {
            const dedupeKey = `new-order:${selectedCanteenId}:${row.id}`;
            if (seenAlertsRef.current.has(dedupeKey)) return;
            seenAlertsRef.current.add(dedupeKey);

            // Highlight newly received order temporarily
            setHighlightedOrderIds((prev) =>
              prev.includes(row.id!) ? prev : [row.id!, ...prev].slice(0, 12)
            );
            setTimeout(() => {
              setHighlightedOrderIds((prev) =>
                prev.filter((id) => id !== row.id)
              );
            }, 15_000);

            if (soundEnabledRef.current) {
              playNewOrderChime();
            }

            const pickupLabel = row.requested_pickup_time
              ? formatTimeOnlyInTimezone(row.requested_pickup_time, "Asia/Kolkata")
              : "Scheduled slot";

            setNotifications((prev) => [
              {
                id: `${dedupeKey}-${Date.now()}`,
                dedupeKey,
                variant: "new_order",
                title: `New Order Received · ${row.order_number}`,
                message: `Pickup ${pickupLabel} · Total ${formatINR(
                  Number(row.total_amount ?? 0)
                )}`,
                actionLabel: "View Order",
                actionHref: `/canteen/orders?focus=${encodeURIComponent(row.id!)}`,
                createdAt: new Date().toISOString(),
              },
              ...prev.filter((n) => n.dedupeKey !== dedupeKey),
            ]);
          }
        }
      )
      .subscribe((status) => {
        const nextState = mapSubscribeStatusToConnectionState(status);
        const prevState = prevConnRef.current;
        prevConnRef.current = nextState;
        setConnectionState(nextState);

        if (
          nextState === "live" &&
          prevState !== "live" &&
          Date.now() - subscriptionStartedAtRef.current > 2000
        ) {
          setOrdersRevision((rev) => rev + 1);
        }
      });

    function onOnline() {
      setConnectionState((prev) => (prev === "offline" ? "reconnecting" : prev));
      setOrdersRevision((rev) => rev + 1);
    }

    function onOffline() {
      prevConnRef.current = "offline";
      setConnectionState("offline");
    }

    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);

    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      if (batchTimerRef.current) {
        clearTimeout(batchTimerRef.current);
        batchTimerRef.current = null;
      }
      void supabase.removeChannel(channel);
    };
  }, [selectedCanteenId, staffId, scheduleBatchedRefresh]);

  // Controlled fallback refresh ONLY when Realtime connection is not live
  useEffect(() => {
    if (connectionState === "live") return;
    const timer = setInterval(() => {
      if (typeof navigator !== "undefined" && !navigator.onLine) return;
      setOrdersRevision((rev) => rev + 1);
    }, REALTIME_FALLBACK_POLL_MS);
    return () => clearInterval(timer);
  }, [connectionState]);

  const toggleSound = useCallback(async () => {
    const next = !soundEnabledRef.current;
    if (next) {
      await unlockNotificationAudio();
      playNewOrderChime();
    }
    setSoundEnabled(next);
    saveCanteenSoundPreference(staffId, next);
  }, [staffId]);

  const dismissNotification = useCallback((id: string) => {
    setNotifications((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const clearHighlight = useCallback((orderId: string) => {
    setHighlightedOrderIds((prev) => prev.filter((id) => id !== orderId));
  }, []);

  const value = useMemo<CanteenRealtimeContextValue>(
    () => ({
      connectionState,
      ordersRevision,
      highlightedOrderIds,
      notifications,
      soundEnabled,
      toggleSound,
      dismissNotification,
      clearHighlight,
    }),
    [
      connectionState,
      ordersRevision,
      highlightedOrderIds,
      notifications,
      soundEnabled,
      toggleSound,
      dismissNotification,
      clearHighlight,
    ]
  );

  return (
    <CanteenRealtimeContext.Provider value={value}>
      {children}
    </CanteenRealtimeContext.Provider>
  );
}

export function useCanteenRealtime(): CanteenRealtimeContextValue {
  const ctx = useContext(CanteenRealtimeContext);
  if (!ctx) {
    throw new Error(
      "useCanteenRealtime must be used inside a CanteenRealtimeProvider"
    );
  }
  return ctx;
}
