"use client";

import { useEffect } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { XIcon } from "@/components/ui/icons";
import type { MenuItemRecord } from "@/types/menu";

interface ArchiveConfirmModalProps {
  item: MenuItemRecord | null;
  isBusy: boolean;
  onCancel: () => void;
  onConfirm: () => Promise<void>;
}

export function ArchiveConfirmModal({
  item,
  isBusy,
  onCancel,
  onConfirm,
}: ArchiveConfirmModalProps) {
  useEffect(() => {
    if (!item) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onCancel();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [item, onCancel]);

  if (!item) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Archive ${item.name}`}
      className="fixed inset-0 z-50 flex items-end justify-center bg-stone-900/50 p-0 sm:items-center sm:p-4"
    >
      <div className="w-full max-w-md rounded-t-3xl bg-white shadow-xl sm:rounded-2xl">
        <div className="flex items-center justify-between border-b border-stone-200 px-5 py-4">
          <h2 className="text-lg font-bold text-stone-900">Archive Food Item?</h2>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Close confirmation"
            className="flex h-11 w-11 items-center justify-center rounded-xl text-stone-500 hover:bg-stone-100 hover:text-stone-900"
          >
            <XIcon className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-4 p-5">
          <Alert tone="warning">
            Archiving <span className="font-semibold">{item.name}</span> hides it from
            the active menu and prevents students from placing new orders for it.
            Historical orders and pricing snapshots remain preserved, and you can restore
            this item later.
          </Alert>

          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button
              type="button"
              variant="outline"
              onClick={onCancel}
              disabled={isBusy}
              className="min-h-[44px]"
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="secondary"
              onClick={() => void onConfirm()}
              disabled={isBusy}
              className="min-h-[44px]"
            >
              {isBusy ? "Archiving..." : "Confirm Archive"}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
