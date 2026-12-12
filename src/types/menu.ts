export interface MenuSummaryStats {
  total_active_items: number;
  available_items: number;
  manually_unavailable_items: number;
  out_of_stock_items: number;
  archived_items: number;
  active_categories: number;
  total_categories: number;
}

export interface MenuCategoryRecord {
  id: string;
  canteen_id: string;
  name: string;
  display_order: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  active_item_count: number;
  total_item_count: number;
}

export interface MenuItemRecord {
  id: string;
  canteen_id: string;
  category_id: string;
  category_name: string;
  category_is_active: boolean;
  name: string;
  description: string | null;
  image_url: string | null;
  signed_image_url?: string | null;
  price: number;
  stock_quantity: number;
  is_available: boolean;
  is_archived: boolean;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface CanteenMenuOverviewPayload {
  summary: MenuSummaryStats;
  categories: MenuCategoryRecord[];
  items: MenuItemRecord[];
}

export type EffectiveAvailabilityState =
  | "available"
  | "unavailable"
  | "out_of_stock"
  | "inactive_category"
  | "archived";

export function getEffectiveAvailability(
  item: Pick<
    MenuItemRecord,
    "is_archived" | "category_is_active" | "is_available" | "stock_quantity"
  >
): EffectiveAvailabilityState {
  if (item.is_archived) return "archived";
  if (!item.category_is_active) return "inactive_category";
  if (!item.is_available) return "unavailable";
  if (item.stock_quantity <= 0) return "out_of_stock";
  return "available";
}
