"use client";

import { useEffect, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { AlertTriangleIcon, XIcon } from "@/components/ui/icons";

interface CancelOrderModalProps {
  open: boolean;
  orderNumber: string;
  isSubmitting: boolean;
  errorMessage?: string | null;
  onClose: () => void;
  onConfirm: (reason: string) => void;
}

export function CancelOrderModal({
  open,
  orderNumber,
  isSubmitting,
  errorMessage,
  onClose,
  onConfirm,
}: CancelOrderModalProps) {
  const [reason, setReason] = useState("");

  useEffect(() => {
    if (!open) return;
    setReason("");
  }, [open]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Cancel order ${orderNumber}`}
      className="fixed inset-0 z-50 flex items-center justify-center bg-stone-900/50 p-4"
    >
      <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-red-50 text-red-700">
              <AlertTriangleIcon className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-stone-900">
                Cancel Order <span className="font-mono">{orderNumber}</span>?
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-stone-600">
                Your order will be permanently cancelled and your reserved items
                and pickup slot will be released. Orders can only be cancelled
                before canteen staff accept them.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close cancellation dialog"
            className="rounded-lg p-1.5 text-stone-400 hover:bg-stone-100 hover:text-stone-700"
          >
            <XIcon className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4">
          <label
            htmlFor="student-cancel-reason"
            className="block text-xs font-medium text-stone-700"
          >
            Cancellation Reason (optional)
          </label>
          <textarea
            id="student-cancel-reason"
            rows={2}
            maxLength={300}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="E.g. Schedule changed, ordered by mistake..."
            className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-sm text-stone-900 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
          />
        </div>

        {errorMessage ? (
          <Alert tone="error" className="mt-3">
            <p>{errorMessage}</p>
          </Alert>
        ) : null}

        <div className="mt-5 flex gap-2.5">
          <Button
            type="button"
            variant="outline"
            disabled={isSubmitting}
            onClick={onClose}
            className="flex-1"
          >
            Keep Order
          </Button>
          <Button
            type="button"
            variant="primary"
            disabled={isSubmitting}
            onClick={() => onConfirm(reason.trim())}
            className="flex-1 bg-red-600 hover:bg-red-700"
          >
            {isSubmitting ? "Cancelling..." : "Cancel Order"}
          </Button>
        </div>
      </div>
    </div>
  );
}
