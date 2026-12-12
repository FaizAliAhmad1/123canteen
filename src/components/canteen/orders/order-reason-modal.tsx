"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { AlertTriangleIcon, XIcon } from "@/components/ui/icons";

const REJECT_PRESETS = [
  "Food item unavailable",
  "Kitchen capacity exceeded",
  "Canteen closing early",
  "Unable to prepare within pickup time",
  "Other reason",
];

const CANCEL_PRESETS = [
  "Food item unavailable",
  "Kitchen preparation issue",
  "Student requested cancellation",
  "Canteen closing early",
  "Other reason",
];

interface OrderReasonModalProps {
  open: boolean;
  mode: "reject" | "cancel";
  orderNumber: string;
  isSubmitting: boolean;
  onClose: () => void;
  onConfirm: (reason: string) => void;
}

export function OrderReasonModal({
  open,
  mode,
  orderNumber,
  isSubmitting,
  onClose,
  onConfirm,
}: OrderReasonModalProps) {
  const presets = mode === "reject" ? REJECT_PRESETS : CANCEL_PRESETS;
  const [selectedPreset, setSelectedPreset] = useState<string>(presets[0]);
  const [customReason, setCustomReason] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setSelectedPreset(presets[0]);
    setCustomReason("");
    setError(null);
  }, [open, presets]);

  if (!open) return null;

  const isOther = selectedPreset === "Other reason";

  function handleSubmit() {
    const finalReason = isOther ? customReason.trim() : selectedPreset;
    if (!finalReason) {
      setError(
        mode === "reject"
          ? "Please enter a rejection reason."
          : "Please enter a cancellation reason."
      );
      return;
    }
    setError(null);
    onConfirm(finalReason);
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={mode === "reject" ? "Reject order" : "Cancel order"}
      className="fixed inset-0 z-50 flex items-center justify-center bg-stone-900/50 p-4"
    >
      <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-red-50 text-red-700">
              <AlertTriangleIcon className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-stone-900">
                {mode === "reject" ? "Reject Order" : "Cancel Accepted Order"}{" "}
                <span className="font-mono">{orderNumber}</span>
              </h2>
              <p className="text-xs text-stone-500">
                Reserved stock and pickup slot capacity will be released atomically.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close reason modal"
            className="rounded-lg p-1.5 text-stone-400 hover:bg-stone-100 hover:text-stone-700"
          >
            <XIcon className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">
            Select Reason
          </p>
          <div className="space-y-1.5">
            {presets.map((preset) => (
              <label
                key={preset}
                className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-stone-200 px-3 py-2 text-sm hover:bg-stone-50"
              >
                <input
                  type="radio"
                  name="order-reason"
                  checked={selectedPreset === preset}
                  onChange={() => {
                    setSelectedPreset(preset);
                    setError(null);
                  }}
                  className="h-4 w-4 text-brand-600 focus:ring-brand-500"
                />
                <span className="text-stone-800">{preset}</span>
              </label>
            ))}
          </div>
        </div>

        {isOther ? (
          <div className="mt-3">
            <label
              htmlFor="custom-order-reason"
              className="block text-xs font-medium text-stone-700"
            >
              Reason Details
            </label>
            <textarea
              id="custom-order-reason"
              rows={3}
              value={customReason}
              onChange={(e) => setCustomReason(e.target.value)}
              placeholder="Enter reason for student..."
              className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-sm text-stone-900 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
            />
          </div>
        ) : null}

        {error ? <p className="mt-2 text-xs font-medium text-red-600">{error}</p> : null}

        <div className="mt-5 flex justify-end gap-2.5">
          <Button
            type="button"
            variant="outline"
            disabled={isSubmitting}
            onClick={onClose}
          >
            Back
          </Button>
          <Button
            type="button"
            variant="primary"
            disabled={isSubmitting}
            onClick={handleSubmit}
            className="bg-red-600 hover:bg-red-700"
          >
            {isSubmitting
              ? "Saving..."
              : mode === "reject"
                ? "Confirm Reject"
                : "Confirm Cancellation"}
          </Button>
        </div>
      </div>
    </div>
  );
}
