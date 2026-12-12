"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ActiveOrdersBanner } from "@/components/student/active-orders-banner";
import { useStudentCart } from "@/components/student/cart-context";
import { FoodItemDetailSheet } from "@/components/student/food-item-detail-sheet";
import { QuantityStepper } from "@/components/student/quantity-stepper";
import { StudentFoodImage } from "@/components/student/student-food-image";
import { useStudentRealtime } from "@/components/student/student-realtime-context";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import {
  ClockIcon,
  RefreshCwIcon,
  SearchIcon,
  UtensilsIcon,
  XIcon,
} from "@/components/ui/icons";
import { Skeleton } from "@/components/ui/skeleton";
import { formatINR, formatSqlTime } from "@/lib/canteen/format";
import { cn } from "@/lib/utils";
import type {
  StudentCanteenMenuPayload,
  StudentMenuItem,
} from "@/types/student";

type StudentSortOption = "default" | "price_asc" | "price_desc" | "name_asc";

interface StudentMenuClientProps {
  selectedCanteenId: string | null;
  selectedCanteenName: string | null;
}

export function StudentMenuClient({
  selectedCanteenId,
  selectedCanteenName,
}: StudentMenuClientProps) {
  const [menuData, setMenuData] = useState<StudentCanteenMenuPayload | null>(null);
  const [isLoading, setIsLoading] = useState(Boolean(selectedCanteenId));
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [selectedCategoryId, setSelectedCategoryId] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [sortBy, setSortBy] = useState<StudentSortOption>("default");
  const [detailItem, setDetailItem] = useState<StudentMenuItem | null>(null);
  const { getItemQuantity, addItem, incrementItem, decrementItem } =
    useStudentCart();
  const { canteenStatusRevision } = useStudentRealtime();

  const fetchMenu = useCallback(
    async (manual = false) => {
      if (!selectedCanteenId) {
        setMenuData(null);
        setIsLoading(false);
        return;
      }

      if (manual) {
        setIsRefreshing(true);
      } else {
        setIsLoading(true);
      }
      setErrorMessage(null);

      try {
        const res = await fetch(
          `/api/student/menu?canteenId=${encodeURIComponent(selectedCanteenId)}`,
          { cache: "no-store" }
        );
        const json = (await res.json().catch(() => null)) as {
          menu?: StudentCanteenMenuPayload | null;
          error?: string;
        } | null;

        if (!res.ok) {
          setErrorMessage(json?.error ?? "Unable to load canteen menu right now.");
          return;
        }

        setMenuData(json?.menu ?? null);
      } catch {
        setErrorMessage(
          "Unable to reach the server. Please check your connection and retry."
        );
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [selectedCanteenId]
  );

  useEffect(() => {
    setSelectedCategoryId("all");
    setSearchQuery("");
    setSortBy("default");
    setDetailItem(null);
    void fetchMenu(false);
  }, [fetchMenu]);

  // Refresh menu silently when live canteen settings change or returning to tab
  useEffect(() => {
    if (canteenStatusRevision > 0) {
      void fetchMenu(true);
    }
  }, [canteenStatusRevision, fetchMenu]);

  useEffect(() => {
    function onVisibilityChange() {
      if (document.visibilityState === "visible") {
        void fetchMenu(true);
      }
    }
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () =>
      document.removeEventListener("visibilitychange", onVisibilityChange);
  }, [fetchMenu]);

  // Reset category if a previously selected category becomes empty/inactive after refresh
  useEffect(() => {
    if (!menuData || selectedCategoryId === "all") return;
    const stillExists = menuData.categories.some(
      (cat) => cat.id === selectedCategoryId
    );
    if (!stillExists) {
      setSelectedCategoryId("all");
    }
  }, [menuData, selectedCategoryId]);

  const filteredItems = useMemo(() => {
    if (!menuData) return [];

    const query = searchQuery.trim().toLowerCase();

    const list = menuData.items.filter((item) => {
      if (
        selectedCategoryId !== "all" &&
        item.category_id !== selectedCategoryId
      ) {
        return false;
      }

      if (query && !item.name.toLowerCase().includes(query)) {
        return false;
      }

      return true;
    });

    if (sortBy === "price_asc") {
      list.sort((a, b) => Number(a.price) - Number(b.price));
    } else if (sortBy === "price_desc") {
      list.sort((a, b) => Number(b.price) - Number(a.price));
    } else if (sortBy === "name_asc") {
      list.sort((a, b) => a.name.localeCompare(b.name));
    } else {
      list.sort(
        (a, b) =>
          a.category_display_order - b.category_display_order ||
          a.name.localeCompare(b.name)
      );
    }

    return list;
  }, [menuData, selectedCategoryId, searchQuery, sortBy]);

  if (!selectedCanteenId) {
    return (
      <EmptyState
        icon={<UtensilsIcon className="h-6 w-6" />}
        title="No active canteen available"
        description="Your college does not currently have an active canteen open on CampusBite. Please check back later."
      />
    );
  }

  const status = menuData?.operational_status;
  const hasFilters = searchQuery.trim().length > 0 || selectedCategoryId !== "all";

  return (
    <div className="space-y-4">
      <ActiveOrdersBanner />

      {/* 1. Operational Status Strip */}
      {isLoading && !menuData ? (
        <Skeleton className="h-20 w-full rounded-2xl" />
      ) : status ? (
        <section
          aria-label="Canteen operational status"
          className="rounded-2xl border border-stone-200 bg-white p-3.5 shadow-card"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Badge
                tone={status.effective_accepting_orders ? "success" : "warning"}
              >
                <ClockIcon className="h-3.5 w-3.5" />
                {status.effective_accepting_orders
                  ? "Accepting Orders"
                  : "Orders Closed"}
              </Badge>
              <span className="text-xs font-medium text-stone-700">
                {selectedCanteenName}
              </span>
            </div>

            <button
              type="button"
              onClick={() => void fetchMenu(true)}
              disabled={isRefreshing}
              aria-label="Refresh menu"
              className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-stone-200 px-2.5 text-xs font-medium text-stone-700 hover:bg-stone-50 disabled:opacity-50"
            >
              <RefreshCwIcon
                className={cn("h-3.5 w-3.5", isRefreshing && "animate-spin")}
              />
              <span>Refresh</span>
            </button>
          </div>

          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-stone-600">
            <span>
              Ordering:{" "}
              <span className="font-mono font-semibold text-stone-800">
                {formatSqlTime(status.ordering_start_time)} –{" "}
                {formatSqlTime(status.ordering_end_time)}
              </span>
            </span>
            <span>
              Pickup:{" "}
              <span className="font-mono font-semibold text-stone-800">
                {formatSqlTime(status.pickup_start_time)} –{" "}
                {formatSqlTime(status.pickup_end_time)}
              </span>
            </span>
          </div>

          {!status.effective_accepting_orders ? (
            <p className="mt-1.5 text-xs text-amber-800">
              {status.reason === "paused_manually"
                ? "Ordering is temporarily paused by canteen staff. You can still browse the menu."
                : status.reason === "outside_ordering_hours"
                  ? "Outside ordering hours right now. Menu browsing remains available."
                  : "Ordering schedule is not configured yet. Menu browsing remains available."}
            </p>
          ) : null}
        </section>
      ) : null}

      {/* Error State (never masked as empty menu) */}
      {errorMessage ? (
        <Alert tone="error" title="Could not load food menu">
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

      {/* 2. Search Bar & Sort */}
      <div className="flex flex-col gap-2 sm:flex-row">
        <div className="relative flex-1">
          <SearchIcon className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
          <input
            type="search"
            aria-label="Search food items"
            placeholder="Search dishes..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="h-11 w-full rounded-xl border border-stone-300 bg-white pl-10 pr-10 text-sm text-stone-900 placeholder:text-stone-400 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
          />
          {searchQuery ? (
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              aria-label="Clear search"
              className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-stone-400 hover:bg-stone-100 hover:text-stone-700"
            >
              <XIcon className="h-4 w-4" />
            </button>
          ) : null}
        </div>

        <select
          aria-label="Sort food items"
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as StudentSortOption)}
          className="h-11 rounded-xl border border-stone-300 bg-white px-3 text-sm font-medium text-stone-800 focus:border-brand-500 focus:outline-none sm:w-48"
        >
          <option value="default">Sort: Default</option>
          <option value="price_asc">Price: Low to High</option>
          <option value="price_desc">Price: High to Low</option>
          <option value="name_asc">Name: A to Z</option>
        </select>
      </div>

      {/* 3. Horizontally Scrollable Food Categories */}
      {isLoading && !menuData ? (
        <div className="flex gap-2 overflow-hidden">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-9 w-24 shrink-0 rounded-full" />
          ))}
        </div>
      ) : menuData && menuData.categories.length > 0 ? (
        <div
          role="tablist"
          aria-label="Food categories"
          className="flex gap-2 overflow-x-auto pb-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={selectedCategoryId === "all"}
            onClick={() => setSelectedCategoryId("all")}
            className={cn(
              "min-h-[40px] shrink-0 rounded-full border px-4 text-xs font-semibold transition-colors",
              selectedCategoryId === "all"
                ? "border-brand-600 bg-brand-600 text-white shadow-sm"
                : "border-stone-200 bg-white text-stone-700 hover:bg-stone-50"
            )}
          >
            All
          </button>
          {menuData.categories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              role="tab"
              aria-selected={selectedCategoryId === cat.id}
              onClick={() => setSelectedCategoryId(cat.id)}
              className={cn(
                "min-h-[40px] shrink-0 rounded-full border px-4 text-xs font-semibold transition-colors",
                selectedCategoryId === cat.id
                  ? "border-brand-600 bg-brand-600 text-white shadow-sm"
                  : "border-stone-200 bg-white text-stone-700 hover:bg-stone-50"
              )}
            >
              {cat.name}
            </button>
          ))}
        </div>
      ) : null}

      {/* 4. Food Menu Cards */}
      {isLoading && !menuData ? (
        <div className="grid gap-3 sm:grid-cols-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-28 w-full rounded-2xl" />
          ))}
        </div>
      ) : !errorMessage && menuData && menuData.items.length === 0 ? (
        <EmptyState
          icon={<UtensilsIcon className="h-6 w-6" />}
          title="No food items available right now"
          description={
            menuData.categories.length === 0
              ? "This canteen has not published any active food categories or dishes yet."
              : "All items are currently sold out or unavailable. Check back shortly."
          }
          action={
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void fetchMenu(true)}
            >
              Refresh Menu
            </Button>
          }
        />
      ) : !errorMessage && filteredItems.length === 0 ? (
        <EmptyState
          icon={<SearchIcon className="h-6 w-6" />}
          title="No matching dishes found"
          description={
            searchQuery
              ? `No available items matched "${searchQuery.trim()}".`
              : "No items found in this category."
          }
          action={
            hasFilters ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setSearchQuery("");
                  setSelectedCategoryId("all");
                }}
              >
                Clear Search & Filters
              </Button>
            ) : null
          }
        />
      ) : (
        <section aria-label="Food menu" className="grid gap-3 sm:grid-cols-2">
          {filteredItems.map((item) => {
            const canteenAcceptingOrders = Boolean(
              status?.effective_accepting_orders
            );
            const resolvedCanteenId = menuData?.canteen.id ?? selectedCanteenId;
            const resolvedCanteenName =
              menuData?.canteen.name ?? selectedCanteenName ?? "Canteen";
            const quantity = getItemQuantity(item.id, resolvedCanteenId);

            return (
              <article
                key={item.id}
                className="flex flex-col justify-between gap-2.5 rounded-2xl border border-stone-200/90 bg-white p-3 shadow-card transition-shadow hover:border-stone-300 hover:shadow-soft"
              >
                <button
                  type="button"
                  onClick={() => setDetailItem(item)}
                  className="flex w-full gap-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 rounded-xl"
                >
                  <StudentFoodImage
                    src={item.signed_image_url}
                    alt={item.name}
                    className="h-24 w-24 shrink-0"
                  />

                  <div className="flex min-w-0 flex-1 flex-col justify-between">
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <h2 className="line-clamp-1 text-sm font-semibold text-stone-900">
                          {item.name}
                        </h2>
                      </div>
                      {item.description ? (
                        <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-stone-600">
                          {item.description}
                        </p>
                      ) : null}
                    </div>

                    <div className="mt-2 flex items-center gap-2">
                      <span className="font-mono text-sm font-bold text-stone-900">
                        {formatINR(Number(item.price))}
                      </span>
                      <Badge
                        tone={canteenAcceptingOrders ? "success" : "neutral"}
                      >
                        {canteenAcceptingOrders ? "Available" : "Closed"}
                      </Badge>
                    </div>
                  </div>
                </button>

                <div className="flex items-center justify-between border-t border-stone-100 pt-2">
                  <button
                    type="button"
                    onClick={() => setDetailItem(item)}
                    className="text-xs font-medium text-stone-500 hover:text-stone-800"
                  >
                    View details
                  </button>
                  <QuantityStepper
                    itemName={item.name}
                    quantity={quantity}
                    disabled={!canteenAcceptingOrders}
                    onAdd={() => {
                      if (!resolvedCanteenId || !canteenAcceptingOrders) return;
                      addItem(item, resolvedCanteenId, resolvedCanteenName);
                    }}
                    onIncrement={() => incrementItem(item.id)}
                    onDecrement={() => decrementItem(item.id)}
                  />
                </div>
              </article>
            );
          })}
        </section>
      )}

      <FoodItemDetailSheet
        item={detailItem}
        canteenId={menuData?.canteen.id ?? selectedCanteenId}
        canteenName={menuData?.canteen.name ?? selectedCanteenName}
        canteenAcceptingOrders={Boolean(status?.effective_accepting_orders)}
        onClose={() => setDetailItem(null)}
      />
    </div>
  );
}
