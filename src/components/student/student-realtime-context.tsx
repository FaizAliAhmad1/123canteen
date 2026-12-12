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
import type { AppNotification, NotificationVariant } from "@/components/ui/notification-center";
import { formatINR } from "@/lib/canteen/format";
import {
  mapSubscribeStatusToConnectionState,
  REALTIME_FALLBACK_POLL_MS,
  type RealtimeConnectionState,
} from "@/lib/realtime/connection";
import { createClient } from "@/lib/supabase/client";
import type {
  StudentOrderRich,
  StudentOrdersFeedPayload,
  StudentOrderStatus,
} from "@/types/student";

interface StudentRealtimeContextValue {
  connectionState: RealtimeConnectionState;
  activeOrders: StudentOrderRich[];
  isLoadingActiveOrders: boolean;
  ordersRevision: number;
  canteenStatusRevision: number;
  notifications: AppNotification[];
  dismissNotification: (id: string) => void;
  refreshActiveOrders: () => Promise<void>;
  notifyLocalOrderUpdate: (orderId?: string) => void;
}

const StudentRealtimeContext =
  createContext<StudentRealtimeContextValue | null>(null);

interface OrderEventRow {
  id: string;
  student_id: string;
  canteen_id: string;
  order_number: string;
  order_status: StudentOrderStatus;
  total_amount: number;
  updated_at: string;
}

function buildStatusNotification(row: OrderEventRow): {
  variant: NotificationVariant;
  title: string;
  message: string;
} | null {
  switch (row.order_status) {
    case "ready_for_pickup":
      return {
        variant: "order_ready",
        title: `Your Food Is Ready! · ${row.order_number}`,
        message: `Collect your order from the canteen and pay ${formatINR(
          Number(row.total_amount ?? 0)
        )} at the pickup counter.`,
      };
    case "accepted":
      return {
        variant: "info",
        title: `Order Accepted · ${row.order_number}`,
        message: "The canteen has accepted your order.",
      };
    case "rejected":
      return {
        variant: "warning",
        title: `Order Rejected · ${row.order_number}`,
        message: "The canteen was unable to accept your order. Tap View Order for details.",
      };
    case "cancelled":
      return {
        variant: "info",
        title: `Order Cancelled · ${row.order_number}`,
        message: "Your order has been cancelled.",
      };
    case "completed":
      return {
        variant: "success",
        title: `Order Collected · ${row.order_number}`,
        message: "Your order has been collected successfully.",
      };
    default:
      // Avoid noisy toast notifications for minor intermediate transitions like preparing
      return null;
  }
}

export function StudentRealtimeProvider({
  studentId,
  selectedCanteenId,
  children,
}: {
  studentId: string;
  selectedCanteenId: string | null;
  children: ReactNode;
}) {
  const [connectionState, setConnectionState] =
    useState<RealtimeConnectionState>("reconnecting");
  const [activeOrders, setActiveOrders] = useState<StudentOrderRich[]>([]);
  const [isLoadingActiveOrders, setIsLoadingActiveOrders] = useState(true);
  const [ordersRevision, setOrdersRevision] = useState(0);
  const [canteenStatusRevision, setCanteenStatusRevision] = useState(0);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);

  const knownOrdersRef = useRef<
    Map<string, { status: StudentOrderStatus; updatedAt: string }>
  >(new Map());
  const seenNotificationsRef = useRef<Set<string>>(new Set());
  const initializedRef = useRef(false);
  const prevConnRef = useRef<RealtimeConnectionState>("reconnecting");
  const subscriptionStartedAtRef = useRef<number>(Date.now());
  const batchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const fetchActiveOrders = useCallback(async () => {
    try {
      const res = await fetch("/api/student/orders?limit=1&offset=0", {
        cache: "no-store",
      });
      if (!res.ok) return;
      const json = (await res.json().catch(() => null)) as {
        feed?: StudentOrdersFeedPayload;
      } | null;

      if (!json?.feed) return;
      const list = json.feed.active_orders ?? [];
      setActiveOrders(list);

      // Seed known statuses on initial load or catch-up without triggering false historical alerts
      for (const order of list) {
        const existing = knownOrdersRef.current.get(order.id);
        if (!existing || order.updated_at >= existing.updatedAt) {
          knownOrdersRef.current.set(order.id, {
            status: order.order_status,
            updatedAt: order.updated_at,
          });
        }
      }
      initializedRef.current = true;
    } finally {
      setIsLoadingActiveOrders(false);
    }
  }, []);

  const scheduleBatchedOrderSync = useCallback(() => {
    if (batchTimerRef.current) return;
    batchTimerRef.current = setTimeout(() => {
      batchTimerRef.current = null;
      void fetchActiveOrders();
      setOrdersRevision((rev) => rev + 1);
    }, 220);
  }, [fetchActiveOrders]);

  // Initial load + reset when studentId changes
  useEffect(() => {
    knownOrdersRef.current.clear();
    seenNotificationsRef.current.clear();
    setNotifications([]);
    initializedRef.current = false;
    setIsLoadingActiveOrders(true);
    void fetchActiveOrders();
  }, [studentId, fetchActiveOrders]);

  // Primary subscription: student's own orders
  useEffect(() => {
    subscriptionStartedAtRef.current = Date.now();
    setConnectionState(
      typeof navigator !== "undefined" && !navigator.onLine
        ? "offline"
        : "reconnecting"
    );

    const supabase = createClient();
    const channel = supabase
      .channel(`student-orders-${studentId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "orders",
          filter: `student_id=eq.${studentId}`,
        },
        (payload) => {
          const row = (payload.new ?? payload.old) as Partial<OrderEventRow> | null;
          if (!row?.id || row.student_id !== studentId) return;

          if (
            (payload.eventType === "INSERT" || payload.eventType === "UPDATE") &&
            row.order_status
          ) {
            const incomingUpdatedAt =
              row.updated_at ?? new Date().toISOString();
            const existing = knownOrdersRef.current.get(row.id);

            // Prevent older out-of-order events from overwriting newer state
            if (existing && incomingUpdatedAt < existing.updatedAt) {
              return;
            }

            const statusChanged =
              !existing || existing.status !== row.order_status;
            knownOrdersRef.current.set(row.id, {
              status: row.order_status,
              updatedAt: incomingUpdatedAt,
            });

            if (
              initializedRef.current &&
              payload.eventType === "UPDATE" &&
              statusChanged &&
              row.order_number
            ) {
              const alertSpec = buildStatusNotification(row as OrderEventRow);
              if (alertSpec) {
                const dedupeKey = `student-order:${row.id}:${row.order_status}`;
                if (!seenNotificationsRef.current.has(dedupeKey)) {
                  seenNotificationsRef.current.add(dedupeKey);
                  setNotifications((prev) => [
                    {
                      id: `${dedupeKey}-${Date.now()}`,
                      dedupeKey,
                      variant: alertSpec.variant,
                      title: alertSpec.title,
                      message: alertSpec.message,
                      actionLabel: "View Order",
                      actionHref: `/student/orders/${row.id}`,
                      createdAt: new Date().toISOString(),
                    },
                    ...prev.filter((n) => n.dedupeKey !== dedupeKey),
                  ]);
                }
              }
            }
          }

          scheduleBatchedOrderSync();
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
          void fetchActiveOrders();
          setOrdersRevision((rev) => rev + 1);
          setCanteenStatusRevision((rev) => rev + 1);
        }
      });

    function onOnline() {
      setConnectionState((prev) => (prev === "offline" ? "reconnecting" : prev));
      void fetchActiveOrders();
      setOrdersRevision((rev) => rev + 1);
      setCanteenStatusRevision((rev) => rev + 1);
    }

    function onOffline() {
      prevConnRef.current = "offline";
      setConnectionState("offline");
    }

    function onVisibilityChange() {
      if (document.visibilityState === "visible") {
        void fetchActiveOrders();
        setOrdersRevision((rev) => rev + 1);
      }
    }

    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    document.addEventListener("visibilitychange", onVisibilityChange);

    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      if (batchTimerRef.current) {
        clearTimeout(batchTimerRef.current);
        batchTimerRef.current = null;
      }
      void supabase.removeChannel(channel);
    };
  }, [studentId, fetchActiveOrders, scheduleBatchedOrderSync]);

  // Targeted lightweight subscription: operational status updates on currently selected canteen only
  useEffect(() => {
    if (!selectedCanteenId) return;
    const supabase = createClient();
    const channel = supabase
      .channel(`student-canteen-settings-${selectedCanteenId}`)
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "canteen_settings",
          filter: `canteen_id=eq.${selectedCanteenId}`,
        },
        () => {
          setCanteenStatusRevision((rev) => rev + 1);
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [selectedCanteenId]);

  // Controlled fallback refresh ONLY while Realtime connection is interrupted
  useEffect(() => {
    if (connectionState === "live") return;
    const timer = setInterval(() => {
      if (typeof navigator !== "undefined" && !navigator.onLine) return;
      void fetchActiveOrders();
      setOrdersRevision((rev) => rev + 1);
      setCanteenStatusRevision((rev) => rev + 1);
    }, REALTIME_FALLBACK_POLL_MS);

    return () => clearInterval(timer);
  }, [connectionState, fetchActiveOrders]);

  const dismissNotification = useCallback((id: string) => {
    setNotifications((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const notifyLocalOrderUpdate = useCallback(
    (orderId?: string) => {
      if (orderId) {
        knownOrdersRef.current.set(orderId, {
          status: "cancelled",
          updatedAt: new Date().toISOString(),
        });
      }
      void fetchActiveOrders();
      setOrdersRevision((rev) => rev + 1);
    },
    [fetchActiveOrders]
  );

  const value = useMemo<StudentRealtimeContextValue>(
    () => ({
      connectionState,
      activeOrders,
      isLoadingActiveOrders,
      ordersRevision,
      canteenStatusRevision,
      notifications,
      dismissNotification,
      refreshActiveOrders: fetchActiveOrders,
      notifyLocalOrderUpdate,
    }),
    [
      connectionState,
      activeOrders,
      isLoadingActiveOrders,
      ordersRevision,
      canteenStatusRevision,
      notifications,
      dismissNotification,
      fetchActiveOrders,
      notifyLocalOrderUpdate,
    ]
  );

  return (
    <StudentRealtimeContext.Provider value={value}>
      {children}
    </StudentRealtimeContext.Provider>
  );
}

export function useStudentRealtime(): StudentRealtimeContextValue {
  const ctx = useContext(StudentRealtimeContext);
  if (!ctx) {
    throw new Error(
      "useStudentRealtime must be used within a StudentRealtimeProvider"
    );
  }
  return ctx;
}
