"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  ArrowDownIcon,
  ArrowUpIcon,
  PencilIcon,
  PlusIcon,
  XIcon,
} from "@/components/ui/icons";
import { TextField } from "@/components/ui/input";
import type { MenuCategoryRecord } from "@/types/menu";

interface CategoryManagerModalProps {
  open: boolean;
  canteenId: string;
  categories: MenuCategoryRecord[];
  onClose: () => void;
  onUpdated: () => Promise<void>;
}

export function CategoryManagerModal({
  open,
  canteenId,
  categories,
  onClose,
  onUpdated,
}: CategoryManagerModalProps) {
  const [newName, setNewName] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [isReordering, setIsReordering] = useState(false);
  const [feedback, setFeedback] = useState<{
    tone: "success" | "error";
    text: string;
  } | null>(null);

  useEffect(() => {
    if (!open) return;
    setFeedback(null);
    setEditingId(null);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  async function handleCreateCategory(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isCreating) return;
    setFeedback(null);

    const cleanName = newName.trim();
    if (!cleanName) {
      setFeedback({ tone: "error", text: "Category name cannot be empty." });
      return;
    }

    setIsCreating(true);
    try {
      const res = await fetch("/api/canteen/categories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ canteenId, name: cleanName, isActive: true }),
      });
      const json = (await res.json().catch(() => null)) as { error?: string } | null;
      if (!res.ok) {
        setFeedback({
          tone: "error",
          text: json?.error ?? "Unable to create category.",
        });
        return;
      }

      setNewName("");
      setFeedback({ tone: "success", text: `Category "${cleanName}" created.` });
      await onUpdated();
    } finally {
      setIsCreating(false);
    }
  }

  async function handleSaveEdit(categoryId: string) {
    if (busyId) return;
    setFeedback(null);

    const cleanName = editingName.trim();
    if (!cleanName) {
      setFeedback({ tone: "error", text: "Category name cannot be empty." });
      return;
    }

    setBusyId(categoryId);
    try {
      const res = await fetch("/api/canteen/categories", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          canteenId,
          action: "update",
          categoryId,
          name: cleanName,
        }),
      });
      const json = (await res.json().catch(() => null)) as { error?: string } | null;
      if (!res.ok) {
        setFeedback({
          tone: "error",
          text: json?.error ?? "Unable to update category.",
        });
        return;
      }

      setEditingId(null);
      setFeedback({ tone: "success", text: "Category updated." });
      await onUpdated();
    } finally {
      setBusyId(null);
    }
  }

  async function handleToggleActive(category: MenuCategoryRecord) {
    if (busyId) return;
    setFeedback(null);
    setBusyId(category.id);

    try {
      const res = await fetch("/api/canteen/categories", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          canteenId,
          action: "update",
          categoryId: category.id,
          isActive: !category.is_active,
        }),
      });
      const json = (await res.json().catch(() => null)) as { error?: string } | null;
      if (!res.ok) {
        setFeedback({
          tone: "error",
          text: json?.error ?? "Unable to update category status.",
        });
        return;
      }

      setFeedback({
        tone: "success",
        text: `Category "${category.name}" ${
          category.is_active ? "deactivated" : "activated"
        }.`,
      });
      await onUpdated();
    } finally {
      setBusyId(null);
    }
  }

  async function handleMove(index: number, direction: -1 | 1) {
    if (isReordering) return;
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= categories.length) return;

    const reordered = [...categories];
    const [moved] = reordered.splice(index, 1);
    reordered.splice(targetIndex, 0, moved);

    setFeedback(null);
    setIsReordering(true);
    try {
      const res = await fetch("/api/canteen/categories", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          canteenId,
          action: "reorder",
          orderedCategoryIds: reordered.map((c) => c.id),
        }),
      });
      const json = (await res.json().catch(() => null)) as { error?: string } | null;
      if (!res.ok) {
        setFeedback({
          tone: "error",
          text: json?.error ?? "Unable to reorder categories.",
        });
        return;
      }

      await onUpdated();
    } finally {
      setIsReordering(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Manage food categories"
      className="fixed inset-0 z-50 flex items-end justify-center bg-stone-900/50 p-0 sm:items-center sm:p-4"
    >
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col rounded-t-3xl bg-white shadow-xl sm:rounded-2xl">
        <div className="flex items-center justify-between border-b border-stone-200 px-5 py-4">
          <div>
            <h2 className="text-lg font-bold text-stone-900">Manage Categories</h2>
            <p className="text-xs text-stone-600">
              Create, rename, reorder, or pause categories. Deactivating hides items
              from students without losing historical records.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close category manager"
            className="flex h-11 w-11 items-center justify-center rounded-xl text-stone-500 hover:bg-stone-100 hover:text-stone-900"
          >
            <XIcon className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {feedback ? <Alert tone={feedback.tone}>{feedback.text}</Alert> : null}

          <form
            onSubmit={handleCreateCategory}
            className="flex flex-col gap-2.5 sm:flex-row sm:items-end"
          >
            <div className="flex-1">
              <TextField
                name="categoryName"
                label="New category name"
                placeholder="e.g., Breakfast, Snacks, Beverages"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                disabled={isCreating}
              />
            </div>
            <Button
              type="submit"
              disabled={isCreating}
              className="min-h-[44px] shrink-0"
            >
              <PlusIcon className="h-4 w-4" />
              <span>{isCreating ? "Adding..." : "Add Category"}</span>
            </Button>
          </form>

          {categories.length === 0 ? (
            <div className="rounded-xl border border-dashed border-stone-300 bg-stone-50 p-6 text-center text-sm text-stone-600">
              No food categories yet. Add your first category above before adding menu
              items.
            </div>
          ) : (
            <div className="divide-y divide-stone-200 rounded-2xl border border-stone-200">
              {categories.map((cat, index) => {
                const isEditing = editingId === cat.id;
                const isBusy = busyId === cat.id;

                return (
                  <div
                    key={cat.id}
                    className="flex flex-col gap-3 p-3.5 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0 flex-1">
                      {isEditing ? (
                        <div className="flex flex-wrap items-center gap-2">
                          <input
                            type="text"
                            aria-label="Edit category name"
                            value={editingName}
                            onChange={(e) => setEditingName(e.target.value)}
                            disabled={isBusy}
                            className="h-10 min-w-[160px] flex-1 rounded-xl border border-stone-300 px-3 text-sm focus:border-brand-500 focus:outline-none"
                          />
                          <Button
                            size="sm"
                            onClick={() => void handleSaveEdit(cat.id)}
                            disabled={isBusy}
                          >
                            Save
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => setEditingId(null)}
                            disabled={isBusy}
                          >
                            Cancel
                          </Button>
                        </div>
                      ) : (
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-stone-900">
                            {cat.name}
                          </span>
                          <Badge tone={cat.is_active ? "success" : "neutral"}>
                            {cat.is_active ? "Active" : "Inactive"}
                          </Badge>
                          <span className="text-xs text-stone-500">
                            {cat.active_item_count} active item
                            {cat.active_item_count === 1 ? "" : "s"}
                          </span>
                        </div>
                      )}
                    </div>

                    {!isEditing ? (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => void handleMove(index, -1)}
                          disabled={index === 0 || isReordering}
                          aria-label={`Move ${cat.name} up`}
                          className="flex h-10 w-10 items-center justify-center rounded-xl border border-stone-200 text-stone-600 hover:bg-stone-100 disabled:opacity-40"
                        >
                          <ArrowUpIcon className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleMove(index, 1)}
                          disabled={index === categories.length - 1 || isReordering}
                          aria-label={`Move ${cat.name} down`}
                          className="flex h-10 w-10 items-center justify-center rounded-xl border border-stone-200 text-stone-600 hover:bg-stone-100 disabled:opacity-40"
                        >
                          <ArrowDownIcon className="h-4 w-4" />
                        </button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setEditingId(cat.id);
                            setEditingName(cat.name);
                          }}
                          disabled={isBusy}
                          className="min-h-[40px]"
                        >
                          <PencilIcon className="h-3.5 w-3.5" />
                          <span>Rename</span>
                        </Button>
                        <Button
                          size="sm"
                          variant={cat.is_active ? "outline" : "secondary"}
                          onClick={() => void handleToggleActive(cat)}
                          disabled={isBusy}
                          className="min-h-[40px]"
                        >
                          {cat.is_active ? "Deactivate" : "Activate"}
                        </Button>
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
