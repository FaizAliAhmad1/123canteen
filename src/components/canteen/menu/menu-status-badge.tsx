import { cn } from "@/lib/utils";
import {
  getEffectiveAvailability,
  type EffectiveAvailabilityState,
  type MenuItemRecord,
} from "@/types/menu";

const STATE_STYLES: Record<
  EffectiveAvailabilityState,
  { label: string; className: string }
> = {
  available: {
    label: "Available",
    className: "border-emerald-200 bg-emerald-50 text-emerald-800",
  },
  unavailable: {
    label: "Unavailable",
    className: "border-amber-200 bg-amber-50 text-amber-800",
  },
  out_of_stock: {
    label: "Out of Stock",
    className: "border-red-200 bg-red-50 text-red-800",
  },
  inactive_category: {
    label: "Inactive Category",
    className: "border-stone-300 bg-stone-100 text-stone-700",
  },
  archived: {
    label: "Archived",
    className: "border-stone-300 bg-stone-200/70 text-stone-700",
  },
};

export function MenuStatusBadge({
  item,
}: {
  item: Pick<
    MenuItemRecord,
    "is_archived" | "category_is_active" | "is_available" | "stock_quantity"
  >;
}) {
  const state = getEffectiveAvailability(item);
  const cfg = STATE_STYLES[state];

  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold",
        cfg.className
      )}
    >
      {cfg.label}
    </span>
  );
}
