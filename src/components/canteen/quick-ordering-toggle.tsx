"use client";

import { useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { AlertTriangleIcon } from "@/components/ui/icons";

interface QuickOrderingToggleProps {
  canteenId: string;
  configured: boolean;
  isAcceptingOrders: boolean;
  onUpdated: () => void;
  compact?: boolean;
}

export function QuickOrderingToggle({
  canteenId,
  configured,
  isAcceptingOrders,
  onUpdated,
  compact = false,
}: QuickOrderingToggleProps) {
  const [confirmPauseOpen, setConfirmPauseOpen] = useState(false);
  const [isUpdating, setIsUpdating] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  async function submitToggle(nextState: boolean) {
    if (isUpdating || !configured) return;
    setIsUpdating(true);
    setErrorMessage(null);

    try {
      const res = await fetch("/api/canteen/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({
          canteenId,
          isAcceptingOrders: nextState,
        }),
      });

      const json = (await res.json().catch(() => null)) as {
        error?: string;
      } | null;

      if (!res.ok) {
        setErrorMessage(
          json?.error ?? "Unable to update canteen ordering status."
        );
        return;
      }

      setConfirmPauseOpen(false);
      onUpdated();
    } catch {
      setErrorMessage(
        "Network failure while updating ordering status. Please try again."
      );
    } finally {
      setIsUpdating(false);
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        {isAcceptingOrders ? (
          <Button
            type="button"
            variant="outline"
            size={compact ? "sm" : "md"}
            disabled={!configured || isUpdating}
            onClick={() => {
              setErrorMessage(null);
              setConfirmPauseOpen(true);
            }}
            className="min-h-[42px] border-red-200 bg-red-50 text-red-700 hover:bg-red-100"
          >
            {isUpdating ? "Updating..." : "Stop Accepting Orders"}
          </Button>
        ) : (
          <Button
            type="button"
            variant="primary"
            size={compact ? "sm" : "md"}
            disabled={!configured || isUpdating}
            onClick={() => void submitToggle(true)}
            className="min-h-[42px]"
          >
            {isUpdating ? "Updating..." : "Start Accepting Orders"}
          </Button>
        )}
      </div>

      {errorMessage ? (
        <Alert tone="error" title="Ordering toggle failed">
          <p>{errorMessage}</p>
        </Alert>
      ) : null}

      {confirmPauseOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Stop accepting new orders"
          className="fixed inset-0 z-50 flex items-center justify-center bg-stone-900/50 p-4"
        >
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
                <AlertTriangleIcon className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-stone-900">
                  Stop accepting new orders?
                </h2>
                <p className="mt-1 text-sm text-stone-600">
                  Students will no longer be able to place new orders until you
                  re-enable ordering. All existing pending, accepted, preparing,
                  and ready orders remain active and unaffected.
                </p>
              </div>
            </div>

            <div className="mt-5 flex justify-end gap-2.5">
              <Button
                type="button"
                variant="outline"
                disabled={isUpdating}
                onClick={() => setConfirmPauseOpen(false)}
              >
                Keep Open
              </Button>
              <Button
                type="button"
                variant="primary"
                disabled={isUpdating}
                onClick={() => void submitToggle(false)}
                className="bg-red-600 hover:bg-red-700"
              >
                {isUpdating ? "Stopping..." : "Stop Accepting Orders"}
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
