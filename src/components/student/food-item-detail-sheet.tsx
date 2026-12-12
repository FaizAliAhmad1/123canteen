"use client";

import Link from "next/link";
import { useEffect } from "react";
import { useStudentCart } from "@/components/student/cart-context";
import { QuantityStepper } from "@/components/student/quantity-stepper";
import { StudentFoodImage } from "@/components/student/student-food-image";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { XIcon } from "@/components/ui/icons";
import { formatINR } from "@/lib/canteen/format";
import type { StudentMenuItem } from "@/types/student";

interface FoodItemDetailSheetProps {
  item: StudentMenuItem | null;
  canteenId: string | null;
  canteenName: string | null;
  canteenAcceptingOrders: boolean;
  onClose: () => void;
}

export function FoodItemDetailSheet({
  item,
  canteenId,
  canteenName,
  canteenAcceptingOrders,
  onClose,
}: FoodItemDetailSheetProps) {
  const { getItemQuantity, addItem, incrementItem, decrementItem } =
    useStudentCart();

  useEffect(() => {
    if (!item) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [item, onClose]);

  if (!item) return null;

  const quantity = getItemQuantity(item.id, canteenId);

  function handleAdd() {
    if (!item || !canteenId || !canteenName || !canteenAcceptingOrders) return;
    addItem(item, canteenId, canteenName);
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={item.name}
      className="fixed inset-0 z-50 flex items-end justify-center bg-stone-900/50 p-0 sm:items-center sm:p-4"
    >
      <div
        className="fixed inset-0"
        aria-hidden="true"
        onClick={onClose}
      />

      <div className="relative z-10 flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl bg-white shadow-xl sm:rounded-2xl">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close food details"
          className="absolute right-3 top-3 z-20 flex h-10 w-10 items-center justify-center rounded-full bg-white/90 text-stone-700 shadow-sm ring-1 ring-stone-200 backdrop-blur hover:bg-white hover:text-stone-950"
        >
          <XIcon className="h-5 w-5" />
        </button>

        <div className="overflow-y-auto">
          <StudentFoodImage
            src={item.signed_image_url}
            alt={item.name}
            className="h-56 w-full rounded-none border-0 sm:h-64"
            iconClassName="h-12 w-12"
          />

          <div className="space-y-4 p-5">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone="neutral">{item.category_name}</Badge>
              <Badge tone={canteenAcceptingOrders ? "success" : "warning"}>
                {canteenAcceptingOrders ? "Available" : "Orders Closed"}
              </Badge>
            </div>

            <div className="flex items-start justify-between gap-3">
              <h2 className="text-xl font-bold tracking-tight text-stone-900">
                {item.name}
              </h2>
              <span className="shrink-0 font-mono text-xl font-bold text-stone-900">
                {formatINR(Number(item.price))}
              </span>
            </div>

            {item.description ? (
              <p className="text-sm leading-relaxed text-stone-600">
                {item.description}
              </p>
            ) : (
              <p className="text-sm italic text-stone-400">
                No additional description provided.
              </p>
            )}

            {!canteenAcceptingOrders ? (
              <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800">
                This canteen is currently closed for orders. Adding items is
                disabled while ordering is paused or outside ordering hours.
              </div>
            ) : null}

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-stone-100 pt-4">
              <QuantityStepper
                itemName={item.name}
                quantity={quantity}
                disabled={!canteenAcceptingOrders}
                size="md"
                addLabel={`Add · ${formatINR(Number(item.price))}`}
                onAdd={handleAdd}
                onIncrement={() => incrementItem(item.id)}
                onDecrement={() => decrementItem(item.id)}
              />

              <div className="flex items-center gap-2">
                {quantity > 0 ? (
                  <Link
                    href="/student/cart"
                    onClick={onClose}
                    className="inline-flex h-11 items-center justify-center rounded-xl bg-brand-600 px-4 text-sm font-semibold text-white transition-colors hover:bg-brand-700"
                  >
                    View Cart
                  </Link>
                ) : null}
                <Button
                  type="button"
                  variant="outline"
                  onClick={onClose}
                  className="h-11"
                >
                  Close
                </Button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
