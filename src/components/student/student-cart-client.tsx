"use client";

import Link from "next/link";
import { useEffect } from "react";
import { useStudentCart } from "@/components/student/cart-context";
import { QuantityStepper } from "@/components/student/quantity-stepper";
import { StudentFoodImage } from "@/components/student/student-food-image";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button, LinkButton } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import {
  AlertTriangleIcon,
  ArrowRightIcon,
  ClockIcon,
  RefreshCwIcon,
  ShoppingCartIcon,
  TrashIcon,
} from "@/components/ui/icons";
import { Skeleton } from "@/components/ui/skeleton";
import { formatINR } from "@/lib/canteen/format";
import { cn } from "@/lib/utils";
import type { ValidatedCartItem } from "@/types/student";

function unavailableReasonLabel(reason: string): string {
  switch (reason) {
    case "archived":
      return "This item has been archived by the canteen.";
    case "category_inactive":
      return "This item's category is currently inactive.";
    case "manually_unavailable":
      return "Marked unavailable by the canteen right now.";
    case "out_of_stock":
      return "Currently out of stock.";
    default:
      return "This item is no longer available.";
  }
}

export function StudentCartClient() {
  const {
    cart,
    isHydrated,
    totalQuantity,
    estimatedTotal,
    lastValidation,
    isValidating,
    validationError,
    incrementItem,
    decrementItem,
    setItemQuantity,
    removeItem,
    clearCart,
    acceptUpdatedPrices,
    validateCart,
  } = useStudentCart();

  useEffect(() => {
    if (!isHydrated || !cart || cart.items.length === 0) return;
    void validateCart(cart);
    // Validate on initial mount / canteen change; explicit actions trigger further checks
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isHydrated, cart?.canteenId]);

  if (!isHydrated) {
    return (
      <div className="space-y-3">
        <Skeleton className="h-24 w-full rounded-2xl" />
        <Skeleton className="h-24 w-full rounded-2xl" />
        <Skeleton className="h-40 w-full rounded-2xl" />
      </div>
    );
  }

  if (!cart || cart.items.length === 0) {
    return (
      <EmptyState
        icon={<ShoppingCartIcon className="h-6 w-6" />}
        title="Your cart is empty"
        description="Add dishes from your canteen menu to review quantities, select a lunch pickup window, and place your pre-order."
        action={
          <LinkButton href="/student" variant="primary" size="md">
            Browse Food Menu
          </LinkButton>
        }
      />
    );
  }

  const validationMatchesCart =
    lastValidation && lastValidation.canteen.id === cart.canteenId;
  const validatedMap = new Map<string, ValidatedCartItem>(
    validationMatchesCart
      ? lastValidation.items.map((vi) => [vi.menu_item_id, vi])
      : []
  );

  const hasBlockingIssues = Boolean(
    validationMatchesCart && lastValidation.has_blocking_issues
  );
  const hasPriceChanges = Boolean(
    validationMatchesCart && lastValidation.has_price_changes
  );
  const canteenClosed = Boolean(
    validationMatchesCart &&
      !lastValidation.operational_status.effective_accepting_orders
  );

  const summaryTotal = validationMatchesCart
    ? Number(lastValidation.total_amount)
    : estimatedTotal;
  const summaryCount = validationMatchesCart
    ? Number(lastValidation.total_quantity)
    : totalQuantity;

  const canCheckout =
    !isValidating &&
    !validationError &&
    Boolean(validationMatchesCart) &&
    !hasBlockingIssues &&
    !hasPriceChanges &&
    !canteenClosed &&
    summaryCount > 0;

  return (
    <div className="space-y-4">
      <Card className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-stone-500">
              Ordering From
            </p>
            <h2 className="text-base font-bold text-stone-900">
              {cart.canteenName}
            </h2>
          </div>

          <div className="flex items-center gap-2">
            {validationMatchesCart ? (
              <Badge tone={canteenClosed ? "warning" : "success"}>
                <ClockIcon className="h-3.5 w-3.5" />
                {canteenClosed ? "Orders Closed" : "Accepting Orders"}
              </Badge>
            ) : null}
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isValidating}
              onClick={() => void validateCart(cart)}
            >
              <RefreshCwIcon
                className={cn("h-3.5 w-3.5", isValidating && "animate-spin")}
              />
              <span>{isValidating ? "Checking..." : "Refresh"}</span>
            </Button>
          </div>
        </div>
      </Card>

      {validationError ? (
        <Alert tone="error" title="Could not verify cart availability">
          <p>{validationError}</p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void validateCart(cart)}
            className="mt-2"
          >
            Retry Validation
          </Button>
        </Alert>
      ) : null}

      {canteenClosed ? (
        <Alert tone="warning" title="Canteen is not accepting orders right now">
          <p>
            Ordering is currently paused or outside canteen ordering hours. Your
            cart is saved for when ordering opens.
          </p>
        </Alert>
      ) : null}

      {hasPriceChanges && validationMatchesCart ? (
        <Alert tone="warning" title="Menu prices updated">
          <p>
            One or more items in your cart changed price on the canteen menu.
            Confirm the updated prices below before continuing to checkout.
          </p>
          <Button
            type="button"
            variant="primary"
            size="sm"
            onClick={() => acceptUpdatedPrices(lastValidation.items)}
            className="mt-3"
          >
            Confirm Updated Prices
          </Button>
        </Alert>
      ) : null}

      {hasBlockingIssues ? (
        <Alert tone="error" title="Action needed on your cart">
          <p>
            Some items are unavailable or exceed remaining stock. Update or
            remove those items to proceed to checkout.
          </p>
        </Alert>
      ) : null}

      <div className="space-y-3" aria-label="Cart items">
        {cart.items.map((item) => {
          const validated = validatedMap.get(item.menuItemId);
          const status = validated?.status ?? "ok";
          const displayPrice =
            validated?.current_price !== null &&
            validated?.current_price !== undefined
              ? Number(validated.current_price)
              : item.unitPrice;
          const lineSubtotal =
            Math.round(displayPrice * item.quantity * 100) / 100;
          const isUnavailable = status === "unavailable";
          const isInsufficient = status === "insufficient_stock";
          const isPriceChanged = status === "price_changed";

          return (
            <Card
              key={item.menuItemId}
              className={cn(
                "p-3.5",
                isUnavailable && "border-red-200 bg-red-50/40",
                isInsufficient && "border-amber-200 bg-amber-50/40",
                isPriceChanged && "border-amber-200 bg-amber-50/30"
              )}
            >
              <div className="flex gap-3">
                <StudentFoodImage
                  src={validated?.signed_image_url ?? item.signedImageUrl}
                  alt={validated?.name ?? item.name}
                  className="h-20 w-20 shrink-0"
                />

                <div className="flex min-w-0 flex-1 flex-col justify-between">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="truncate text-sm font-semibold text-stone-900">
                        {validated?.name ?? item.name}
                      </h3>
                      <p className="mt-0.5 text-xs text-stone-600">
                        <span className="font-mono font-semibold text-stone-800">
                          {formatINR(displayPrice)}
                        </span>{" "}
                        each
                        {isPriceChanged ? (
                          <span className="ml-1.5 font-mono text-[11px] text-stone-400 line-through">
                            {formatINR(item.unitPrice)}
                          </span>
                        ) : null}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => removeItem(item.menuItemId)}
                      aria-label={`Remove ${item.name}`}
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-stone-400 hover:bg-stone-100 hover:text-red-600"
                    >
                      <TrashIcon className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                    <QuantityStepper
                      itemName={item.name}
                      quantity={item.quantity}
                      disabled={isUnavailable}
                      maxQuantity={
                        isInsufficient ? validated?.max_allowed_quantity ?? null : null
                      }
                      onAdd={() => incrementItem(item.menuItemId)}
                      onIncrement={() => {
                        incrementItem(item.menuItemId);
                        if (isInsufficient) {
                          void validateCart();
                        }
                      }}
                      onDecrement={() => {
                        decrementItem(item.menuItemId);
                        if (isInsufficient) {
                          setTimeout(() => void validateCart(), 0);
                        }
                      }}
                    />

                    <span className="font-mono text-sm font-bold text-stone-900">
                      {isUnavailable ? "--" : formatINR(lineSubtotal)}
                    </span>
                  </div>
                </div>
              </div>

              {isUnavailable && validated ? (
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-200 bg-white px-3 py-2 text-xs text-red-700">
                  <span className="inline-flex items-center gap-1.5 font-medium">
                    <AlertTriangleIcon className="h-3.5 w-3.5 shrink-0" />
                    {unavailableReasonLabel(validated.reason)}
                  </span>
                  <button
                    type="button"
                    onClick={() => removeItem(item.menuItemId)}
                    className="font-semibold underline hover:text-red-900"
                  >
                    Remove item
                  </button>
                </div>
              ) : null}

              {isInsufficient && validated?.max_allowed_quantity !== null && validated ? (
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-white px-3 py-2 text-xs text-amber-800">
                  <span>
                    Only{" "}
                    <span className="font-semibold">
                      {validated.max_allowed_quantity}
                    </span>{" "}
                    remaining for your order right now. Please reduce quantity.
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const nextQty = validated.max_allowed_quantity ?? 1;
                      setItemQuantity(item.menuItemId, nextQty);
                      setTimeout(() => void validateCart(), 0);
                    }}
                    className="font-semibold underline hover:text-amber-950"
                  >
                    Set to {validated.max_allowed_quantity}
                  </button>
                </div>
              ) : null}

              {isPriceChanged && validated?.current_price !== null ? (
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-white px-3 py-2 text-xs text-amber-800">
                  <span>
                    Price updated from {formatINR(item.unitPrice)} to{" "}
                    {formatINR(Number(validated?.current_price))}.
                  </span>
                </div>
              ) : null}
            </Card>
          );
        })}
      </div>

      <Card className="p-4">
        <h3 className="text-sm font-bold text-stone-900">Order Summary</h3>
        <dl className="mt-3 space-y-2 text-sm">
          <div className="flex items-center justify-between text-stone-600">
            <dt>Total Items</dt>
            <dd className="font-mono font-semibold text-stone-900">
              {summaryCount}
            </dd>
          </div>
          <div className="flex items-center justify-between text-stone-600">
            <dt>Food Subtotal</dt>
            <dd className="font-mono font-semibold text-stone-900">
              {formatINR(summaryTotal)}
            </dd>
          </div>
          <div className="flex items-center justify-between border-t border-stone-200 pt-2 text-base font-bold text-stone-900">
            <dt>Total Payable</dt>
            <dd className="font-mono">{formatINR(summaryTotal)}</dd>
          </div>
        </dl>
        <p className="mt-2 text-xs text-stone-500">
          Pay at Pickup only. No delivery, platform, or packaging charges.
        </p>

        <div className="mt-4 flex flex-col gap-2.5 sm:flex-row">
          {canCheckout ? (
            <LinkButton
              href="/student/checkout"
              variant="primary"
              size="lg"
              className="flex-1"
            >
              <span>Proceed to Checkout</span>
              <ArrowRightIcon className="h-4 w-4" />
            </LinkButton>
          ) : (
            <Button
              type="button"
              variant="primary"
              size="lg"
              disabled
              className="flex-1"
            >
              Proceed to Checkout
            </Button>
          )}
        </div>

        <div className="mt-3 flex items-center justify-between gap-3">
          <Link
            href="/student"
            className="text-xs font-semibold text-brand-700 hover:text-brand-800"
          >
            Continue Shopping
          </Link>
          <button
            type="button"
            onClick={clearCart}
            className="text-xs font-semibold text-stone-500 hover:text-red-600"
          >
            Clear Cart
          </button>
        </div>
      </Card>
    </div>
  );
}
