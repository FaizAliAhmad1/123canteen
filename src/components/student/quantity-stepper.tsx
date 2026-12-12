"use client";

import { MinusIcon, PlusIcon } from "@/components/ui/icons";
import { cn } from "@/lib/utils";

interface QuantityStepperProps {
  itemName: string;
  quantity: number;
  disabled?: boolean;
  maxQuantity?: number | null;
  onAdd: () => void;
  onIncrement: () => void;
  onDecrement: () => void;
  size?: "sm" | "md";
  addLabel?: string;
}

export function QuantityStepper({
  itemName,
  quantity,
  disabled = false,
  maxQuantity = null,
  onAdd,
  onIncrement,
  onDecrement,
  size = "sm",
  addLabel = "Add",
}: QuantityStepperProps) {
  const heightClass = size === "md" ? "h-11" : "h-9";
  const btnWidth = size === "md" ? "w-10" : "w-8";
  const atMax = maxQuantity !== null && quantity >= maxQuantity;

  if (quantity <= 0) {
    return (
      <button
        type="button"
        onClick={onAdd}
        disabled={disabled}
        aria-label={`Add ${itemName} to cart`}
        className={cn(
          "inline-flex items-center justify-center gap-1 rounded-xl border border-brand-600 bg-brand-50 px-3.5 text-xs font-bold text-brand-700 transition-colors hover:bg-brand-600 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 disabled:cursor-not-allowed disabled:border-stone-200 disabled:bg-stone-100 disabled:text-stone-400",
          heightClass
        )}
      >
        <PlusIcon className="h-3.5 w-3.5" />
        <span>{addLabel}</span>
      </button>
    );
  }

  return (
    <div
      role="group"
      aria-label={`Quantity controls for ${itemName}`}
      className={cn(
        "inline-flex items-center overflow-hidden rounded-xl border border-brand-600 bg-white shadow-xs",
        heightClass
      )}
    >
      <button
        type="button"
        onClick={onDecrement}
        disabled={disabled}
        aria-label={`Decrease quantity of ${itemName}`}
        className={cn(
          "flex h-full items-center justify-center text-brand-700 transition-colors hover:bg-brand-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-500 disabled:cursor-not-allowed disabled:text-stone-300",
          btnWidth
        )}
      >
        <MinusIcon className="h-3.5 w-3.5" />
      </button>
      <span
        aria-live="polite"
        className="min-w-[1.75rem] px-1 text-center font-mono text-xs font-bold text-stone-900"
      >
        {quantity}
      </span>
      <button
        type="button"
        onClick={onIncrement}
        disabled={disabled || atMax}
        aria-label={`Increase quantity of ${itemName}`}
        className={cn(
          "flex h-full items-center justify-center text-brand-700 transition-colors hover:bg-brand-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-500 disabled:cursor-not-allowed disabled:text-stone-300",
          btnWidth
        )}
      >
        <PlusIcon className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
