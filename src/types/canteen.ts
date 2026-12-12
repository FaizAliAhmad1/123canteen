import type { Enums } from "@/types/database";

export type OrderStatus = Enums<"order_status">;
export type PaymentStatus = Enums<"payment_status">;
export type PaymentMethod = Enums<"payment_method">;

export type OrderStatusFilter = OrderStatus | "all";
export type OrderDatePreset = "today" | "yesterday" | "last_7_days" | "custom" | "all";
export type OrderSortOption = "pickup_asc" | "oldest" | "newest" | "ready_desc";

export interface CanteenOperationalStatus {
  configured: boolean;
  is_accepting_orders: boolean;
  effective_accepting_orders: boolean;
  reason:
    | "open"
    | "paused_manually"
    | "outside_ordering_hours"
    | "canteen_inactive"
    | "settings_missing";
  ordering_start_time: string | null;
  ordering_end_time: string | null;
  pickup_start_time: string | null;
  pickup_end_time: string | null;
  timezone: string;
  local_date: string;
}

export interface CanteenDashboardStats {
  today_orders: number;
  pending_orders: number;
  accepted_orders: number;
  preparing_orders: number;
  ready_for_pickup_orders: number;
  completed_today_orders: number;
  today_revenue: number;
  today_cash_revenue: number;
  today_upi_revenue: number;
  today_paid_orders: number;
  ready_unpaid_amount: number;
  total_items: number;
  unavailable_items: number;
}

export interface RecentOrderItemSummary {
  item_name: string;
  quantity: number;
}

export interface RecentOrderSummary {
  id: string;
  order_number: string;
  student_name: string;
  total_amount: number;
  order_status: OrderStatus;
  payment_status: PaymentStatus;
  requested_pickup_time: string | null;
  created_at: string;
  items: RecentOrderItemSummary[];
}

export interface CanteenDashboardPayload {
  canteen: {
    id: string;
    name: string;
    is_active: boolean;
    college_name: string;
  };
  operational_status: CanteenOperationalStatus;
  summary: CanteenDashboardStats;
  recent_orders: RecentOrderSummary[];
}

export interface CanteenWorkspaceOperationalStatus extends CanteenOperationalStatus {
  slot_duration_minutes: number;
  max_orders_per_slot: number | null;
  server_now: string;
}

export interface CanteenOrderSummaryCounts {
  all: number;
  placed: number;
  accepted: number;
  preparing: number;
  ready_for_pickup: number;
  completed: number;
  cancelled: number;
  rejected: number;
}

export interface KitchenPreparationItemSummary {
  menu_item_id: string | null;
  item_name: string;
  accepted_qty: number;
  preparing_qty: number;
  total_remaining_qty: number;
}

export interface CanteenPickupSlotOption {
  slot_start: string;
  slot_end: string;
  active_order_count: number;
}

export interface CanteenOrderItemDetail {
  id: string;
  menu_item_id: string | null;
  item_name: string;
  quantity: number;
  unit_price: number;
  subtotal: number;
}

export interface CanteenOrderDetail {
  id: string;
  order_number: string;
  order_status: OrderStatus;
  payment_status: PaymentStatus;
  payment_method: PaymentMethod | null;
  total_amount: number;
  requested_pickup_time: string;
  pickup_slot_end: string;
  cancellation_reason: string | null;
  created_at: string;
  accepted_at: string | null;
  preparing_at: string | null;
  ready_at: string | null;
  completed_at: string | null;
  paid_at: string | null;
  student_name: string;
  college_name: string;
  is_overdue: boolean;
  is_approaching: boolean;
  items: CanteenOrderItemDetail[];
}

export interface CanteenOrdersWorkspacePayload {
  canteen: {
    id: string;
    name: string;
    is_active: boolean;
    college_name: string;
  };
  operational_status: CanteenWorkspaceOperationalStatus;
  summary_counts: CanteenOrderSummaryCounts;
  kitchen_summary: KitchenPreparationItemSummary[];
  pickup_slot_options: CanteenPickupSlotOption[];
  total_filtered_count: number;
  orders: CanteenOrderDetail[];
}

export interface CanteenSettingsRecord {
  id: string;
  canteen_id: string;
  is_accepting_orders: boolean;
  ordering_start_time: string;
  ordering_end_time: string;
  pickup_start_time: string;
  pickup_end_time: string;
  slot_duration_minutes: number;
  max_orders_per_slot: number;
  timezone: string;
  updated_at: string;
}

export interface PickupCounterOrder {
  id: string;
  canteen_id: string;
  canteen_name: string;
  order_number: string;
  order_status: OrderStatus;
  payment_status: PaymentStatus;
  payment_method: PaymentMethod | null;
  total_amount: number;
  requested_pickup_time: string;
  pickup_slot_end: string;
  cancellation_reason?: string | null;
  created_at: string;
  updated_at: string;
  accepted_at?: string | null;
  preparing_at?: string | null;
  ready_at: string | null;
  completed_at?: string | null;
  paid_at: string | null;
  student_name: string;
  college_name: string;
  paid_by_name?: string | null;
  completed_by_name?: string | null;
  is_overdue?: boolean;
  overdue_minutes?: number;
  items: CanteenOrderItemDetail[];
}

export interface PickupCounterStats {
  ready_for_pickup_count: number;
  collected_today_count: number;
  payments_collected_today_amount: number;
  payments_collected_today_count: number;
  overdue_pickup_count: number;
}

export interface CanteenPickupWorkspacePayload {
  canteen: {
    id: string;
    name: string;
    college_name: string;
  };
  timezone: string;
  slot_duration_minutes: number;
  server_now: string;
  token_searched: string | null;
  stats: PickupCounterStats;
  verified_order: PickupCounterOrder | null;
  ready_orders: PickupCounterOrder[];
  recent_completed_orders: PickupCounterOrder[];
}

export type PaymentMethodFilter = "all" | PaymentMethod;

export interface CanteenPaymentHistoryRow {
  id: string;
  order_number: string;
  student_name: string;
  total_amount: number;
  payment_method: PaymentMethod;
  payment_status: PaymentStatus;
  order_status: OrderStatus;
  paid_at: string;
  recorded_by_name: string | null;
}

export interface CanteenPaymentHistoryPayload {
  timezone: string;
  summary: {
    total_amount: number;
    total_count: number;
    cash_amount: number;
    cash_count: number;
    upi_amount: number;
    upi_count: number;
  };
  total_filtered_count: number;
  payments: CanteenPaymentHistoryRow[];
}
