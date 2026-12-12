"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ArchiveConfirmModal } from "@/components/canteen/menu/archive-confirm-modal";
import { CategoryManagerModal } from "@/components/canteen/menu/category-manager-modal";
import { FoodItemFormModal } from "@/components/canteen/menu/food-item-form-modal";
import { MenuStatusBadge } from "@/components/canteen/menu/menu-status-badge";
import { MenuSummaryCards } from "@/components/canteen/menu/menu-summary-cards";
import { QuickStockModal } from "@/components/canteen/menu/quick-stock-modal";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import {
  ArchiveIcon,
  ClipboardListIcon,
  ImageIcon,
  PencilIcon,
  PlusIcon,
  RefreshCwIcon,
  SearchIcon,
  UtensilsIcon,
} from "@/components/ui/icons";
import { SectionHeader } from "@/components/ui/section-header";
import { Skeleton } from "@/components/ui/skeleton";
import { formatINR } from "@/lib/canteen/format";
import { cn } from "@/lib/utils";
import {
  getEffectiveAvailability,
  type CanteenMenuOverviewPayload,
  type MenuItemRecord,
} from "@/types/menu";

type AvailabilityFilter =
  | "all"
  | "available"
  | "unavailable"
  | "out_of_stock"
  | "archived";

type StockFilter = "all" | "in_stock" | "low_stock" | "out_of_stock";

type SortOption =
  | "recent"
  | "name_asc"
  | "price_asc"
  | "price_desc"
  | "stock_asc";

const LOW_STOCK_THRESHOLD = 5;

interface CanteenMenuClientProps {
  canteenId: string;
  canteenName: string;
}

export function CanteenMenuClient({
  canteenId,
  canteenName,
}: CanteenMenuClientProps) {
  const [menuData, setMenuData] = useState<CanteenMenuOverviewPayload | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [bannerMessage, setBannerMessage] = useState<{
    tone: "success" | "error";
    text: string;
  } | null>(null);

  // Filters & sorting
  const [searchQuery, setSearchQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [availabilityFilter, setAvailabilityFilter] =
    useState<AvailabilityFilter>("all");
  const [stockFilter, setStockFilter] = useState<StockFilter>("all");
  const [sortBy, setSortBy] = useState<SortOption>("recent");

  // Modals & action states
  const [categoryModalOpen, setCategoryModalOpen] = useState(false);
  const [itemModalOpen, setItemModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<MenuItemRecord | null>(null);
  const [stockModalItem, setStockModalItem] = useState<MenuItemRecord | null>(null);
  const [archiveTarget, setArchiveTarget] = useState<MenuItemRecord | null>(null);
  const [busyItemId, setBusyItemId] = useState<string | null>(null);

  const fetchMenu = useCallback(
    async (manual = false) => {
      if (manual) {
        setIsRefreshing(true);
      } else {
        setIsLoading(true);
      }
      setErrorMessage(null);

      try {
        const res = await fetch(
          `/api/canteen/menu?canteenId=${encodeURIComponent(canteenId)}`,
          { cache: "no-store" }
        );
        const json = (await res.json().catch(() => null)) as {
          menu?: CanteenMenuOverviewPayload;
          error?: string;
        } | null;

        if (!res.ok || !json?.menu) {
          setErrorMessage(json?.error ?? "Unable to load menu data from Supabase.");
          return;
        }

        setMenuData(json.menu);
      } catch {
        setErrorMessage(
          "Database connection failed while loading the menu. Please retry."
        );
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [canteenId]
  );

  useEffect(() => {
    setMenuData(null);
    void fetchMenu(false);
  }, [fetchMenu]);

  const hasActiveFilters =
    searchQuery.trim().length > 0 ||
    categoryFilter !== "all" ||
    availabilityFilter !== "all" ||
    stockFilter !== "all" ||
    sortBy !== "recent";

  function clearFilters() {
    setSearchQuery("");
    setCategoryFilter("all");
    setAvailabilityFilter("all");
    setStockFilter("all");
    setSortBy("recent");
  }

  const filteredItems = useMemo(() => {
    if (!menuData) return [];

    const query = searchQuery.trim().toLowerCase();

    const list = menuData.items.filter((item) => {
      // Hide archived items unless explicitly viewing Archived filter
      if (availabilityFilter === "archived") {
        if (!item.is_archived) return false;
      } else if (item.is_archived) {
        return false;
      }

      if (query && !item.name.toLowerCase().includes(query)) {
        return false;
      }

      if (categoryFilter !== "all" && item.category_id !== categoryFilter) {
        return false;
      }

      if (availabilityFilter === "available") {
        if (getEffectiveAvailability(item) !== "available") return false;
      } else if (availabilityFilter === "unavailable") {
        if (item.is_available) return false;
      } else if (availabilityFilter === "out_of_stock") {
        if (item.stock_quantity > 0) return false;
      }

      if (stockFilter === "in_stock" && item.stock_quantity <= 0) {
        return false;
      }
      if (
        stockFilter === "low_stock" &&
        (item.stock_quantity <= 0 || item.stock_quantity > LOW_STOCK_THRESHOLD)
      ) {
        return false;
      }
      if (stockFilter === "out_of_stock" && item.stock_quantity > 0) {
        return false;
      }

      return true;
    });

    list.sort((a, b) => {
      if (sortBy === "name_asc") return a.name.localeCompare(b.name);
      if (sortBy === "price_asc") return Number(a.price) - Number(b.price);
      if (sortBy === "price_desc") return Number(b.price) - Number(a.price);
      if (sortBy === "stock_asc") return a.stock_quantity - b.stock_quantity;
      return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
    });

    return list;
  }, [menuData, searchQuery, categoryFilter, availabilityFilter, stockFilter, sortBy]);

  async function handleToggleAvailability(item: MenuItemRecord) {
    if (busyItemId) return;
    setBannerMessage(null);
    setBusyItemId(item.id);

    try {
      const res = await fetch("/api/canteen/menu", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          canteenId,
          action: "toggle_availability",
          menuItemId: item.id,
          isAvailable: !item.is_available,
        }),
      });
      const json = (await res.json().catch(() => null)) as { error?: string } | null;
      if (!res.ok) {
        setBannerMessage({
          tone: "error",
          text: json?.error ?? "Unable to update availability.",
        });
        return;
      }

      setBannerMessage({
        tone: "success",
        text: `"${item.name}" marked as ${
          item.is_available ? "Unavailable" : "Available"
        }.`,
      });
      await fetchMenu(true);
    } finally {
      setBusyItemId(null);
    }
  }

  async function handleArchiveConfirm(target: MenuItemRecord, archive: boolean) {
    if (busyItemId) return;
    setBannerMessage(null);
    setBusyItemId(target.id);

    try {
      const res = await fetch("/api/canteen/menu", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          canteenId,
          action: "archive",
          menuItemId: target.id,
          archive,
        }),
      });
      const json = (await res.json().catch(() => null)) as { error?: string } | null;
      if (!res.ok) {
        setBannerMessage({
          tone: "error",
          text: json?.error ?? "Unable to update archive status.",
        });
        return;
      }

      setArchiveTarget(null);
      setBannerMessage({
        tone: "success",
        text: archive
          ? `"${target.name}" archived and hidden from the active menu.`
          : `"${target.name}" restored with existing stock and availability settings.`,
      });
      await fetchMenu(true);
    } finally {
      setBusyItemId(null);
    }
  }

  const categories = menuData?.categories ?? [];
  const hasCategories = categories.length > 0;
  const activeMenuCount = menuData?.summary.total_active_items ?? 0;

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Menu Management"
        description={`Manage categories, pricing, stock, images, and availability for ${canteenName}.`}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => void fetchMenu(true)}
              disabled={isLoading || isRefreshing}
              className="min-h-[44px]"
            >
              <RefreshCwIcon
                className={cn("h-4 w-4", isRefreshing && "animate-spin")}
              />
              <span>Refresh</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => setCategoryModalOpen(true)}
              disabled={isLoading}
              className="min-h-[44px]"
            >
              <ClipboardListIcon className="h-4 w-4" />
              <span>Manage Categories</span>
            </Button>
            <Button
              type="button"
              onClick={() => {
                setEditingItem(null);
                setItemModalOpen(true);
              }}
              disabled={isLoading || !hasCategories}
              className="min-h-[44px]"
            >
              <PlusIcon className="h-4 w-4" />
              <span>Add Food Item</span>
            </Button>
          </div>
        }
      />

      {errorMessage ? (
        <Alert tone="error" title="Unable to load menu">
          <p>{errorMessage}</p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void fetchMenu(true)}
            className="mt-3"
          >
            Retry
          </Button>
        </Alert>
      ) : null}

      {bannerMessage ? (
        <Alert tone={bannerMessage.tone}>{bannerMessage.text}</Alert>
      ) : null}

      <MenuSummaryCards
        summary={menuData?.summary ?? null}
        isLoading={isLoading}
      />

      {/* Category Management Overview Section */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle>Food Categories</CardTitle>
              <CardDescription>
                Categories organize your menu in display order. Deactivating a category
                hides its dishes from students.
              </CardDescription>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setCategoryModalOpen(true)}
              disabled={isLoading}
              className="min-h-[40px]"
            >
              Manage Categories
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          {isLoading && !menuData ? (
            <div className="flex flex-wrap gap-2">
              {Array.from({ length: 4 }).map((_, idx) => (
                <Skeleton key={idx} className="h-9 w-32" />
              ))}
            </div>
          ) : categories.length === 0 ? (
            <EmptyState
              icon={<ClipboardListIcon className="h-6 w-6" />}
              title="No food categories created yet"
              description="Create your first category (such as Snacks, Meals, or Beverages) before adding food items."
              action={
                <Button
                  type="button"
                  onClick={() => setCategoryModalOpen(true)}
                  className="min-h-[44px]"
                >
                  <PlusIcon className="h-4 w-4" />
                  <span>Create First Category</span>
                </Button>
              }
            />
          ) : (
            <div className="flex flex-wrap gap-2">
              {categories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() =>
                    setCategoryFilter((prev) => (prev === cat.id ? "all" : cat.id))
                  }
                  className={cn(
                    "inline-flex min-h-[40px] items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors",
                    categoryFilter === cat.id
                      ? "border-brand-500 bg-brand-50 text-brand-800"
                      : cat.is_active
                        ? "border-stone-200 bg-white text-stone-800 hover:bg-stone-50"
                        : "border-stone-200 bg-stone-100 text-stone-500 hover:bg-stone-200/70"
                  )}
                >
                  <span>{cat.name}</span>
                  <span className="rounded-full bg-stone-100 px-1.5 py-0.5 font-mono text-[11px] text-stone-700">
                    {cat.active_item_count}
                  </span>
                  {!cat.is_active ? (
                    <Badge tone="neutral" className="py-0 text-[10px]">
                      Inactive
                    </Badge>
                  ) : null}
                </button>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Food Items Section */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle>Food Items</CardTitle>
              <CardDescription>
                {menuData
                  ? `${filteredItems.length} shown${
                      availabilityFilter === "archived"
                        ? " (archived)"
                        : ` out of ${activeMenuCount} active item${
                            activeMenuCount === 1 ? "" : "s"
                          }`
                    }`
                  : "Loading food items..."}
              </CardDescription>
            </div>
            {menuData &&
            menuData.summary.total_active_items > 0 &&
            menuData.summary.available_items === 0 ? (
              <Badge tone="warning">All active items currently unavailable</Badge>
            ) : null}
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          {/* Search, Filters & Sorting */}
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-6">
            <div className="relative xl:col-span-2">
              <SearchIcon className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
              <input
                type="search"
                aria-label="Search food items by name"
                placeholder="Search food by name..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="h-11 w-full rounded-xl border border-stone-300 bg-white pl-10 pr-3.5 text-sm text-stone-900 placeholder:text-stone-400 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
              />
            </div>

            <select
              aria-label="Filter by category"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="h-11 rounded-xl border border-stone-300 bg-white px-3 text-sm text-stone-800 focus:border-brand-500 focus:outline-none"
            >
              <option value="all">All Categories</option>
              {categories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name}
                  {cat.is_active ? "" : " (Inactive)"}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by availability"
              value={availabilityFilter}
              onChange={(e) =>
                setAvailabilityFilter(e.target.value as AvailabilityFilter)
              }
              className="h-11 rounded-xl border border-stone-300 bg-white px-3 text-sm text-stone-800 focus:border-brand-500 focus:outline-none"
            >
              <option value="all">All Items</option>
              <option value="available">Available</option>
              <option value="unavailable">Unavailable</option>
              <option value="out_of_stock">Out of Stock</option>
              <option value="archived">
                Archived ({menuData?.summary.archived_items ?? 0})
              </option>
            </select>

            <select
              aria-label="Filter by stock level"
              value={stockFilter}
              onChange={(e) => setStockFilter(e.target.value as StockFilter)}
              className="h-11 rounded-xl border border-stone-300 bg-white px-3 text-sm text-stone-800 focus:border-brand-500 focus:outline-none"
            >
              <option value="all">All Stock Levels</option>
              <option value="in_stock">In Stock</option>
              <option value="low_stock">Low Stock (1–5)</option>
              <option value="out_of_stock">Out of Stock (0)</option>
            </select>

            <select
              aria-label="Sort food items"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortOption)}
              className="h-11 rounded-xl border border-stone-300 bg-white px-3 text-sm text-stone-800 focus:border-brand-500 focus:outline-none"
            >
              <option value="recent">Sort: Recently Added</option>
              <option value="name_asc">Sort: Name (A–Z)</option>
              <option value="price_asc">Sort: Price Low to High</option>
              <option value="price_desc">Sort: Price High to Low</option>
              <option value="stock_asc">Sort: Stock Low to High</option>
            </select>
          </div>

          {hasActiveFilters ? (
            <div className="flex items-center justify-between rounded-xl border border-stone-200 bg-stone-50 px-3.5 py-2 text-xs text-stone-600">
              <span>Filters applied</span>
              <button
                type="button"
                onClick={clearFilters}
                className="font-semibold text-brand-700 hover:underline"
              >
                Clear all filters
              </button>
            </div>
          ) : null}

          {isLoading && !menuData ? (
            <div className="space-y-3">
              {Array.from({ length: 4 }).map((_, idx) => (
                <Skeleton key={idx} className="h-20 w-full" />
              ))}
            </div>
          ) : !hasCategories ? (
            <EmptyState
              icon={<UtensilsIcon className="h-6 w-6" />}
              title="Create a category first"
              description="Once you add at least one food category, you can start adding dishes, prices, and stock quantities."
              action={
                <Button
                  type="button"
                  onClick={() => setCategoryModalOpen(true)}
                  className="min-h-[44px]"
                >
                  Manage Categories
                </Button>
              }
            />
          ) : menuData && menuData.items.length === 0 ? (
            <EmptyState
              icon={<UtensilsIcon className="h-6 w-6" />}
              title="No food items added yet"
              description="Add your first dish with its category, price in ₹, stock quantity, and optional photo."
              action={
                <Button
                  type="button"
                  onClick={() => {
                    setEditingItem(null);
                    setItemModalOpen(true);
                  }}
                  className="min-h-[44px]"
                >
                  <PlusIcon className="h-4 w-4" />
                  <span>Add Food Item</span>
                </Button>
              }
            />
          ) : filteredItems.length === 0 ? (
            <EmptyState
              icon={<SearchIcon className="h-6 w-6" />}
              title="No matching food items"
              description="No dishes match your current search or filters."
              action={
                <Button
                  type="button"
                  variant="outline"
                  onClick={clearFilters}
                  className="min-h-[44px]"
                >
                  Clear All Filters
                </Button>
              }
            />
          ) : (
            <>
              {/* Mobile Card List */}
              <div className="space-y-3 md:hidden">
                {filteredItems.map((item) => {
                  const isBusy = busyItemId === item.id;
                  const isLowStock =
                    item.stock_quantity > 0 &&
                    item.stock_quantity <= LOW_STOCK_THRESHOLD;

                  return (
                    <div
                      key={item.id}
                      className="rounded-2xl border border-stone-200 bg-white p-4 shadow-card"
                    >
                      <div className="flex gap-3">
                        {item.signed_image_url ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={item.signed_image_url}
                            alt={item.name}
                            className="h-16 w-16 shrink-0 rounded-xl border border-stone-200 object-cover"
                          />
                        ) : (
                          <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl border border-stone-200 bg-stone-50 text-stone-400">
                            <ImageIcon className="h-6 w-6" />
                          </div>
                        )}

                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <h3 className="font-semibold text-stone-900">
                              {item.name}
                            </h3>
                            <span className="font-mono text-sm font-bold text-stone-900">
                              {formatINR(Number(item.price))}
                            </span>
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-1.5">
                            <Badge tone="neutral">{item.category_name}</Badge>
                            <MenuStatusBadge item={item} />
                            {isLowStock && !item.is_archived ? (
                              <Badge tone="warning">Low Stock</Badge>
                            ) : null}
                          </div>
                          {item.description ? (
                            <p className="mt-1.5 line-clamp-2 text-xs text-stone-600">
                              {item.description}
                            </p>
                          ) : null}
                        </div>
                      </div>

                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-stone-100 pt-3">
                        <span className="text-xs text-stone-600">
                          Stock:{" "}
                          <span className="font-mono text-sm font-bold text-stone-900">
                            {item.stock_quantity}
                          </span>
                        </span>

                        <div className="flex flex-wrap gap-2">
                          {!item.is_archived ? (
                            <>
                              <Button
                                size="sm"
                                variant={item.is_available ? "outline" : "secondary"}
                                onClick={() => void handleToggleAvailability(item)}
                                disabled={isBusy}
                                className="min-h-[40px]"
                              >
                                {item.is_available ? "Mark Unavailable" : "Mark Available"}
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => setStockModalItem(item)}
                                disabled={isBusy}
                                className="min-h-[40px]"
                              >
                                Stock
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => {
                                  setEditingItem(item);
                                  setItemModalOpen(true);
                                }}
                                disabled={isBusy}
                                className="min-h-[40px]"
                              >
                                Edit
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => setArchiveTarget(item)}
                                disabled={isBusy}
                                className="min-h-[40px] text-stone-600"
                              >
                                Archive
                              </Button>
                            </>
                          ) : (
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() => void handleArchiveConfirm(item, false)}
                              disabled={isBusy}
                              className="min-h-[40px]"
                            >
                              Restore Item
                            </Button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Desktop / Tablet Table */}
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-stone-200 text-xs font-semibold uppercase tracking-wide text-stone-500">
                      <th className="py-2.5 pr-4">Food Item</th>
                      <th className="py-2.5 pr-4">Category</th>
                      <th className="py-2.5 pr-4">Price</th>
                      <th className="py-2.5 pr-4">Stock</th>
                      <th className="py-2.5 pr-4">Status</th>
                      <th className="py-2.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {filteredItems.map((item) => {
                      const isBusy = busyItemId === item.id;
                      const isLowStock =
                        item.stock_quantity > 0 &&
                        item.stock_quantity <= LOW_STOCK_THRESHOLD;

                      return (
                        <tr key={item.id} className="align-middle hover:bg-stone-50/70">
                          <td className="py-3 pr-4">
                            <div className="flex items-center gap-3">
                              {item.signed_image_url ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img
                                  src={item.signed_image_url}
                                  alt={item.name}
                                  className="h-11 w-11 shrink-0 rounded-xl border border-stone-200 object-cover"
                                />
                              ) : (
                                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-stone-200 bg-stone-50 text-stone-400">
                                  <ImageIcon className="h-5 w-5" />
                                </div>
                              )}
                              <div className="min-w-0">
                                <p className="font-semibold text-stone-900">
                                  {item.name}
                                </p>
                                {item.description ? (
                                  <p className="max-w-xs truncate text-xs text-stone-500">
                                    {item.description}
                                  </p>
                                ) : null}
                              </div>
                            </div>
                          </td>
                          <td className="whitespace-nowrap py-3 pr-4">
                            <Badge tone={item.category_is_active ? "neutral" : "warning"}>
                              {item.category_name}
                            </Badge>
                          </td>
                          <td className="whitespace-nowrap py-3 pr-4 font-mono font-semibold text-stone-900">
                            {formatINR(Number(item.price))}
                          </td>
                          <td className="whitespace-nowrap py-3 pr-4">
                            <div className="flex items-center gap-2">
                              <span className="font-mono font-bold text-stone-900">
                                {item.stock_quantity}
                              </span>
                              {isLowStock && !item.is_archived ? (
                                <Badge tone="warning">Low</Badge>
                              ) : null}
                            </div>
                          </td>
                          <td className="whitespace-nowrap py-3 pr-4">
                            <div className="flex flex-wrap items-center gap-2">
                              <MenuStatusBadge item={item} />
                              {!item.is_archived ? (
                                <button
                                  type="button"
                                  onClick={() => void handleToggleAvailability(item)}
                                  disabled={isBusy}
                                  className="text-xs font-medium text-brand-700 underline decoration-stone-300 underline-offset-4 hover:text-brand-800 disabled:opacity-50"
                                >
                                  {item.is_available ? "Disable" : "Enable"}
                                </button>
                              ) : null}
                            </div>
                          </td>
                          <td className="whitespace-nowrap py-3 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              {!item.is_archived ? (
                                <>
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    onClick={() => setStockModalItem(item)}
                                    disabled={isBusy}
                                    className="min-h-[38px]"
                                  >
                                    Stock
                                  </Button>
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    onClick={() => {
                                      setEditingItem(item);
                                      setItemModalOpen(true);
                                    }}
                                    disabled={isBusy}
                                    className="min-h-[38px]"
                                  >
                                    <PencilIcon className="h-3.5 w-3.5" />
                                    <span>Edit</span>
                                  </Button>
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    onClick={() => setArchiveTarget(item)}
                                    disabled={isBusy}
                                    aria-label={`Archive ${item.name}`}
                                    className="min-h-[38px] text-stone-600 hover:text-stone-900"
                                  >
                                    <ArchiveIcon className="h-4 w-4" />
                                  </Button>
                                </>
                              ) : (
                                <Button
                                  size="sm"
                                  variant="secondary"
                                  onClick={() => void handleArchiveConfirm(item, false)}
                                  disabled={isBusy}
                                  className="min-h-[38px]"
                                >
                                  Restore
                                </Button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {/* Modals */}
      <CategoryManagerModal
        open={categoryModalOpen}
        canteenId={canteenId}
        categories={categories}
        onClose={() => setCategoryModalOpen(false)}
        onUpdated={async () => {
          await fetchMenu(true);
        }}
      />

      <FoodItemFormModal
        open={itemModalOpen}
        canteenId={canteenId}
        categories={categories}
        editingItem={editingItem}
        onClose={() => {
          setItemModalOpen(false);
          setEditingItem(null);
        }}
        onSaved={async (msg) => {
          setBannerMessage({ tone: "success", text: msg });
          await fetchMenu(true);
        }}
      />

      <QuickStockModal
        item={stockModalItem}
        canteenId={canteenId}
        onClose={() => setStockModalItem(null)}
        onUpdated={async (msg) => {
          setBannerMessage({ tone: "success", text: msg });
          await fetchMenu(true);
        }}
      />

      <ArchiveConfirmModal
        item={archiveTarget}
        isBusy={Boolean(archiveTarget && busyItemId === archiveTarget.id)}
        onCancel={() => setArchiveTarget(null)}
        onConfirm={async () => {
          if (archiveTarget) {
            await handleArchiveConfirm(archiveTarget, true);
          }
        }}
      />
    </div>
  );
}
