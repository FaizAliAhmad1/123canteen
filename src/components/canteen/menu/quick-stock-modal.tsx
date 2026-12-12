"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { XIcon } from "@/components/ui/icons";
import { TextField } from "@/components/ui/input";
import type { MenuItemRecord } from "@/types/menu";

interface QuickStockModalProps {
  item: MenuItemRecord | null;
  canteenId: string;
  onClose: () => void;
  onUpdated: (message: string) => Promise<void>;
}

export function QuickStockModal({
  item,
  canteenId,
  onClose,
  onUpdated,
}: QuickStockModalProps) {
  const [mode, setMode] = useState<"delta" | "set">("delta");
  const [amountInput, setAmountInput] = useState("10");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!item) return;
    setMode("delta");
    setAmountInput("10");
    setErrorMessage(null);
  }, [item]);

  useEffect(() => {
    if (!item) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [item, onClose]);

  if (!item) return null;

  const parsedAmount = Number(amountInput);
  const isValidWholeNumber = Number.isInteger(parsedAmount);
  const previewStock = !isValidWholeNumber
    ? null
    : mode === "set"
      ? parsedAmount
      : item.stock_quantity + parsedAmount;

  async function submitAdjustment(nextMode: "delta" | "set", nextAmount: number) {
    if (!item || isSubmitting) return;
    setErrorMessage(null);

    if (!Number.isInteger(nextAmount)) {
      setErrorMessage("Please enter a valid whole number.");
      return;
    }

    const projected =
      nextMode === "set" ? nextAmount : item.stock_quantity + nextAmount;
    if (projected < 0) {
      setErrorMessage("Updated stock quantity cannot be negative.");
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await fetch("/api/canteen/menu", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          canteenId,
          action: "adjust_stock",
          menuItemId: item.id,
          mode: nextMode,
          amount: nextAmount,
        }),
      });
      const json = (await res.json().catch(() => null)) as {
        item?: { stock_quantity: number };
        error?: string;
      } | null;

      if (!res.ok) {
        setErrorMessage(json?.error ?? "Unable to update stock quantity.");
        return;
      }

      const finalStock = json?.item?.stock_quantity ?? projected;
      await onUpdated(`Updated "${item.name}" stock to ${finalStock}.`);
      onClose();
    } finally {
      setIsSubmitting(false);
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void submitAdjustment(mode, parsedAmount);
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Quick stock update for ${item.name}`}
      className="fixed inset-0 z-50 flex items-end justify-center bg-stone-900/50 p-0 sm:items-center sm:p-4"
    >
      <div className="w-full max-w-md rounded-t-3xl bg-white shadow-xl sm:rounded-2xl">
        <div className="flex items-center justify-between border-b border-stone-200 px-5 py-4">
          <div>
            <h2 className="text-lg font-bold text-stone-900">Quick Stock Update</h2>
            <p className="text-xs text-stone-600">{item.name}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close stock modal"
            className="flex h-11 w-11 items-center justify-center rounded-xl text-stone-500 hover:bg-stone-100 hover:text-stone-900"
          >
            <XIcon className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-5" noValidate>
          {errorMessage ? <Alert tone="error">{errorMessage}</Alert> : null}

          <div className="flex items-center justify-between rounded-xl border border-stone-200 bg-stone-50 px-4 py-3 text-sm">
            <span className="text-stone-600">Current available stock</span>
            <span className="font-mono text-lg font-bold text-stone-900">
              {item.stock_quantity}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                setMode("delta");
                setAmountInput("10");
              }}
              className={`min-h-[44px] rounded-xl border px-3 text-sm font-semibold ${
                mode === "delta"
                  ? "border-brand-500 bg-brand-50 text-brand-800"
                  : "border-stone-200 bg-white text-stone-600"
              }`}
            >
              Adjust (+/-)
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("set");
                setAmountInput(String(item.stock_quantity));
              }}
              className={`min-h-[44px] rounded-xl border px-3 text-sm font-semibold ${
                mode === "set"
                  ? "border-brand-500 bg-brand-50 text-brand-800"
                  : "border-stone-200 bg-white text-stone-600"
              }`}
            >
              Set Exact Qty
            </button>
          </div>

          <div className="flex flex-wrap gap-2">
            {[
              { label: "+5", mode: "delta" as const, amount: 5 },
              { label: "+10", mode: "delta" as const, amount: 10 },
              { label: "+20", mode: "delta" as const, amount: 20 },
              { label: "-5", mode: "delta" as const, amount: -5 },
              { label: "Set 0", mode: "set" as const, amount: 0 },
            ].map((preset) => (
              <Button
                key={preset.label}
                type="button"
                size="sm"
                variant="outline"
                disabled={isSubmitting}
                onClick={() => void submitAdjustment(preset.mode, preset.amount)}
                className="min-h-[38px]"
              >
                {preset.label}
              </Button>
            ))}
          </div>

          <TextField
            name="stockAdjustment"
            type="number"
            step="1"
            label={
              mode === "delta"
                ? "Stock change (positive to add, negative to deduct)"
                : "New available stock quantity"
            }
            value={amountInput}
            onChange={(e) => setAmountInput(e.target.value)}
            disabled={isSubmitting}
          />

          <div className="flex items-center justify-between rounded-xl border border-stone-200 px-4 py-2.5 text-sm">
            <span className="text-stone-600">Updated available stock</span>
            <span
              className={`font-mono font-bold ${
                previewStock !== null && previewStock < 0
                  ? "text-red-600"
                  : "text-stone-900"
              }`}
            >
              {previewStock === null ? "--" : previewStock}
            </span>
          </div>

          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              disabled={isSubmitting}
              className="min-h-[44px]"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={isSubmitting || previewStock === null || previewStock < 0}
              className="min-h-[44px]"
            >
              {isSubmitting ? "Updating..." : "Apply Stock Update"}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
