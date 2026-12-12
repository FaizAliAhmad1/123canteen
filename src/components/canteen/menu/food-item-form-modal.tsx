"use client";

import { useEffect, useState, type ChangeEvent, type FormEvent } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ImageIcon, XIcon } from "@/components/ui/icons";
import { TextField } from "@/components/ui/input";
import { prepareMenuImageFile } from "@/lib/canteen/image-resize";
import type { MenuCategoryRecord, MenuItemRecord } from "@/types/menu";

interface FoodItemFormModalProps {
  open: boolean;
  canteenId: string;
  categories: MenuCategoryRecord[];
  editingItem: MenuItemRecord | null;
  onClose: () => void;
  onSaved: (message: string) => Promise<void>;
}

export function FoodItemFormModal({
  open,
  canteenId,
  categories,
  editingItem,
  onClose,
  onSaved,
}: FoodItemFormModalProps) {
  const isEdit = Boolean(editingItem);

  const [name, setName] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [price, setPrice] = useState("");
  const [stockQuantity, setStockQuantity] = useState("0");
  const [stockEdited, setStockEdited] = useState(false);
  const [isAvailable, setIsAvailable] = useState(true);
  const [description, setDescription] = useState("");

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [removeExistingImage, setRemoveExistingImage] = useState(false);
  const [imageError, setImageError] = useState<string | null>(null);

  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;

    setFormError(null);
    setImageError(null);
    setSelectedFile(null);
    setRemoveExistingImage(false);
    setStockEdited(false);

    if (editingItem) {
      setName(editingItem.name);
      setCategoryId(editingItem.category_id);
      setPrice(String(editingItem.price));
      setStockQuantity(String(editingItem.stock_quantity));
      setIsAvailable(editingItem.is_available);
      setDescription(editingItem.description ?? "");
      setPreviewUrl(editingItem.signed_image_url ?? null);
    } else {
      const firstActiveCat =
        categories.find((c) => c.is_active) ?? categories[0] ?? null;
      setName("");
      setCategoryId(firstActiveCat?.id ?? "");
      setPrice("");
      setStockQuantity("20");
      setIsAvailable(true);
      setDescription("");
      setPreviewUrl(null);
    }
  }, [open, editingItem, categories]);

  useEffect(() => {
    return () => {
      if (previewUrl && previewUrl.startsWith("blob:")) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  async function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    setImageError(null);
    try {
      const prepared = await prepareMenuImageFile(file);
      if (previewUrl && previewUrl.startsWith("blob:")) {
        URL.revokeObjectURL(previewUrl);
      }
      setSelectedFile(prepared);
      setRemoveExistingImage(false);
      setPreviewUrl(URL.createObjectURL(prepared));
    } catch (err) {
      setImageError(
        err instanceof Error ? err.message : "Could not process selected image."
      );
    }
  }

  function handleClearImage() {
    if (previewUrl && previewUrl.startsWith("blob:")) {
      URL.revokeObjectURL(previewUrl);
    }
    setSelectedFile(null);
    setPreviewUrl(null);
    if (editingItem?.image_url) {
      setRemoveExistingImage(true);
    }
    setImageError(null);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSubmitting) return;

    setFormError(null);
    const cleanName = name.trim();
    const parsedPrice = Number(price);
    const parsedStock = Number(stockQuantity);

    if (!cleanName) {
      setFormError("Food name is required.");
      return;
    }
    if (!categoryId) {
      setFormError("Please select a category.");
      return;
    }
    if (!Number.isFinite(parsedPrice) || parsedPrice < 0) {
      setFormError("Price must be a valid amount (₹0 or greater).");
      return;
    }
    if (!Number.isInteger(parsedStock) || parsedStock < 0) {
      setFormError("Available stock must be a whole number (0 or greater).");
      return;
    }

    setIsSubmitting(true);
    try {
      let targetItemId = editingItem?.id ?? "";

      if (editingItem) {
        const res = await fetch("/api/canteen/menu", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            canteenId,
            action: "update_details",
            menuItemId: editingItem.id,
            categoryId,
            name: cleanName,
            description: description.trim(),
            price: parsedPrice,
            stockQuantity: parsedStock,
            updateStock: stockEdited,
            expectedUpdatedAt: editingItem.updated_at,
            isAvailable,
          }),
        });
        const json = (await res.json().catch(() => null)) as {
          error?: string;
        } | null;

        if (!res.ok) {
          setFormError(json?.error ?? "Unable to save food item changes.");
          return;
        }
      } else {
        const res = await fetch("/api/canteen/menu", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            canteenId,
            categoryId,
            name: cleanName,
            description: description.trim(),
            price: parsedPrice,
            stockQuantity: parsedStock,
            isAvailable,
          }),
        });
        const json = (await res.json().catch(() => null)) as {
          item?: { id: string };
          error?: string;
        } | null;

        if (!res.ok || !json?.item?.id) {
          setFormError(json?.error ?? "Unable to create food item.");
          return;
        }
        targetItemId = json.item.id;
      }

      let warningSuffix = "";
      if (selectedFile && targetItemId) {
        const fd = new FormData();
        fd.append("canteenId", canteenId);
        fd.append("menuItemId", targetItemId);
        fd.append("file", selectedFile);

        const imgRes = await fetch("/api/canteen/menu/image", {
          method: "POST",
          body: fd,
        });
        if (!imgRes.ok) {
          const imgErr = (await imgRes.json().catch(() => null)) as {
            error?: string;
          } | null;
          warningSuffix = ` (Image upload failed: ${
            imgErr?.error ?? "please retry via Edit"
          })`;
        }
      } else if (removeExistingImage && editingItem?.id) {
        const delRes = await fetch("/api/canteen/menu/image", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ canteenId, menuItemId: editingItem.id }),
        });
        if (!delRes.ok) {
          warningSuffix = " (Unable to remove old image)";
        }
      }

      await onSaved(
        `${isEdit ? "Updated" : "Added"} "${cleanName}"${warningSuffix}.`
      );
      onClose();
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isEdit ? "Edit food item" : "Add food item"}
      className="fixed inset-0 z-50 flex items-end justify-center bg-stone-900/50 p-0 sm:items-center sm:p-4"
    >
      <div className="flex max-h-[92vh] w-full max-w-xl flex-col rounded-t-3xl bg-white shadow-xl sm:rounded-2xl">
        <div className="flex items-center justify-between border-b border-stone-200 px-5 py-4">
          <div>
            <h2 className="text-lg font-bold text-stone-900">
              {isEdit ? `Edit "${editingItem?.name}"` : "Add Food Item"}
            </h2>
            <p className="text-xs text-stone-600">
              {isEdit
                ? "Price updates apply only to future orders; historical orders stay intact."
                : "Add a dish to your canteen menu."}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close food item form"
            className="flex h-11 w-11 items-center justify-center rounded-xl text-stone-500 hover:bg-stone-100 hover:text-stone-900"
          >
            <XIcon className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 space-y-4 overflow-y-auto p-5" noValidate>
          {formError ? <Alert tone="error">{formError}</Alert> : null}

          <TextField
            name="foodName"
            label="Food name"
            placeholder="e.g., Veg Sandwich"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            disabled={isSubmitting}
          />

          <div className="space-y-1.5">
            <label
              htmlFor="food-category"
              className="block text-sm font-medium text-stone-800"
            >
              Category
            </label>
            <select
              id="food-category"
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              disabled={isSubmitting}
              className="w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm text-stone-900 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
            >
              {categories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name}
                  {cat.is_active ? "" : " (Inactive)"}
                </option>
              ))}
            </select>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <TextField
              name="price"
              type="number"
              step="0.01"
              min="0"
              label="Price (₹)"
              placeholder="40"
              required
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              disabled={isSubmitting}
            />

            <TextField
              name="stockQuantity"
              type="number"
              step="1"
              min="0"
              label="Available stock"
              placeholder="50"
              hint={
                isEdit && !stockEdited
                  ? "Unchanged — live stock will be preserved."
                  : undefined
              }
              required
              value={stockQuantity}
              onChange={(e) => {
                setStockQuantity(e.target.value);
                setStockEdited(true);
              }}
              disabled={isSubmitting}
            />
          </div>

          <div className="space-y-1.5">
            <span className="block text-sm font-medium text-stone-800">
              Availability status
            </span>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setIsAvailable(true)}
                disabled={isSubmitting}
                className={`min-h-[44px] rounded-xl border px-3 py-2 text-sm font-semibold transition-colors ${
                  isAvailable
                    ? "border-emerald-500 bg-emerald-50 text-emerald-900"
                    : "border-stone-200 bg-white text-stone-600 hover:bg-stone-50"
                }`}
              >
                Available
              </button>
              <button
                type="button"
                onClick={() => setIsAvailable(false)}
                disabled={isSubmitting}
                className={`min-h-[44px] rounded-xl border px-3 py-2 text-sm font-semibold transition-colors ${
                  !isAvailable
                    ? "border-amber-500 bg-amber-50 text-amber-900"
                    : "border-stone-200 bg-white text-stone-600 hover:bg-stone-50"
                }`}
              >
                Unavailable
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="food-description"
              className="block text-sm font-medium text-stone-800"
            >
              Description <span className="font-normal text-stone-500">(optional)</span>
            </label>
            <textarea
              id="food-description"
              rows={2}
              placeholder="Short description of ingredients or serving size"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              disabled={isSubmitting}
              className="w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-sm text-stone-900 placeholder:text-stone-400 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
            />
          </div>

          {/* Optional Food Image Upload */}
          <div className="space-y-2 rounded-2xl border border-stone-200 bg-stone-50 p-3.5">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium text-stone-800">
                Food image <span className="font-normal text-stone-500">(optional)</span>
              </span>
              <span className="text-xs text-stone-500">JPEG, PNG, WebP · max 2 MB</span>
            </div>

            {imageError ? <Alert tone="error">{imageError}</Alert> : null}

            <div className="flex flex-wrap items-center gap-3">
              {previewUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={previewUrl}
                  alt="Food preview"
                  className="h-16 w-16 rounded-xl border border-stone-200 object-cover"
                />
              ) : (
                <div className="flex h-16 w-16 items-center justify-center rounded-xl border border-dashed border-stone-300 bg-white text-stone-400">
                  <ImageIcon className="h-6 w-6" />
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex min-h-[40px] cursor-pointer items-center justify-center rounded-xl border border-stone-300 bg-white px-3 text-xs font-semibold text-stone-800 hover:bg-stone-100">
                  <span>{previewUrl ? "Replace Image" : "Upload Image"}</span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={handleFileChange}
                    disabled={isSubmitting}
                    className="sr-only"
                  />
                </label>

                {previewUrl ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={handleClearImage}
                    disabled={isSubmitting}
                    className="min-h-[40px] text-red-700 hover:bg-red-50"
                  >
                    Remove Image
                  </Button>
                ) : null}
              </div>
            </div>
          </div>

          <div className="flex flex-col-reverse gap-2 border-t border-stone-200 pt-4 sm:flex-row sm:justify-end">
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              disabled={isSubmitting}
              className="min-h-[44px]"
            >
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting} className="min-h-[44px]">
              {isSubmitting
                ? isEdit
                  ? "Saving changes..."
                  : "Adding item..."
                : isEdit
                  ? "Save Changes"
                  : "Add Food Item"}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
