export interface StudentCategoryTab {
  id: string;
  name: string;
  display_order: number;
}

export interface StudentMenuItem {
  id: string;
  category_id: string;
  category_name: string;
  category_display_order: number;
  name: string;
  description: string | null;
  image_url: string | null;
  signed_image_url?: string | null;
  price: number;
}

export interface StudentCanteenOperationalStatus {
  configured: boolean;
  is_accepting_orders: boolean;
  effective_accepting_orders: boolean;
  reason: "open" | "paused_manually" | "outside_ordering_hours" | "settings_missing";
  ordering_start_time: string | null;
  ordering_end_time: string | null;
  pickup_start_time: string | null;
  pickup_end_time: string | null;
  timezone: string;
}

export interface StudentCanteenMenuPayload {
  canteen: {
    id: string;
    name: string;
    college_name: string;
  };
  operational_status: StudentCanteenOperationalStatus;
  categories: StudentCategoryTab[];
  items: StudentMenuItem[];
}

export interface CartItem {
  menuItemId: string;
  name: string;
  categoryName: string;
  unitPrice: number;
  quantity: number;
  imageUrl: string | null;
  signedImageUrl: string | null;
}

export interface StudentCart {
  canteenId: string;
  canteenName: string;
  items: CartItem[];
  updatedAt: string;
}

export type ValidatedCartItemStatus =
  | "ok"
  | "price_changed"
  | "insufficient_stock"
  | "unavailable";

export interface ValidatedCartItem {
  menu_item_id: string;
  name: string | null;
  category_name: string | null;
  image_url: string | null;
  signed_image_url?: string | null;
  requested_quantity: number;
  expected_unit_price: number | null;
  current_price: number | null;
  status: ValidatedCartItemStatus;
  reason: string;
  max_allowed_quantity: number | null;
  effective_quantity: number;
  line_subtotal: number;
}

export interface ValidatedCartPayload {
  canteen: {
    id: string;
    name: string;
    college_name: string;
  };
  operational_status: StudentCanteenOperationalStatus;
  items: ValidatedCartItem[];
  total_amount: number;
  total_quantity: number;
  has_blocking_issues: boolean;
  has_price_changes: boolean;
}

export interface PickupSlot {
  slot_start: string;
  slot_end: string;
  is_full: boolean;
  is_available: boolean;
}

export interface PickupSlotsPayload {
  operational_status: StudentCanteenOperationalStatus & {
    slot_duration_minutes?: number | null;
    max_orders_per_slot?: number | null;
  };
  slots: PickupSlot[];
}

export type StudentOrderStatus =
  | "placed"
  | "accepted"
  | "preparing"
  | "ready_for_pickup"
  | "completed"
  | "cancelled"
  | "rejected";

export interface StudentOrderItemSnapshot {
  id: string;
  order_id: string;
  menu_item_id: string | null;
  item_name: string;
  quantity: number;
  unit_price: number;
  subtotal: number;
  created_at: string;
}

export interface StudentOrderRecord {
  id: string;
  canteen_id: string;
  student_id: string;
  order_number: string;
  total_amount: number;
  order_status: StudentOrderStatus;
  payment_status: "unpaid" | "paid";
  payment_method: "cash" | "upi" | null;
  requested_pickup_time: string;
  idempotency_key: string;
  cancellation_reason: string | null;
  created_at: string;
  updated_at: string;
  accepted_at: string | null;
  preparing_at: string | null;
  ready_at: string | null;
  completed_at: string | null;
  paid_at: string | null;
}

export interface StudentOrderRich {
  id: string;
  canteen_id: string;
  canteen_name: string;
  canteen_is_active: boolean;
  timezone: string;
  slot_duration_minutes: number;
  pickup_slot_end: string;
  order_number: string;
  total_amount: number;
  order_status: StudentOrderStatus;
  payment_status: "unpaid" | "paid";
  payment_method: "cash" | "upi" | null;
  requested_pickup_time: string;
  cancellation_reason: string | null;
  created_at: string;
  updated_at: string;
  accepted_at: string | null;
  preparing_at: string | null;
  ready_at: string | null;
  completed_at: string | null;
  paid_at: string | null;
  items: StudentOrderItemSnapshot[];
}

export type StudentHistoryStatusFilter =
  | "all"
  | "completed"
  | "cancelled"
  | "rejected";

export type StudentHistoryDateRange = "all" | "last_7_days" | "last_30_days";

export interface StudentOrdersFeedPayload {
  active_orders: StudentOrderRich[];
  history_total_count: number;
  history_orders: StudentOrderRich[];
}

export interface PlaceOrderResponsePayload {
  idempotent_replay: boolean;
  order: StudentOrderRecord;
  items: StudentOrderItemSnapshot[];
}
