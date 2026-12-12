"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useStudentCart } from "@/components/student/cart-context";
import { useStudentRealtime } from "@/components/student/student-realtime-context";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button, LinkButton } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import {
  ClockIcon,
  RefreshCwIcon,
  ShoppingCartIcon,
  TicketIcon,
} from "@/components/ui/icons";
import { Skeleton } from "@/components/ui/skeleton";
import { formatINR, formatPickupSlotRange } from "@/lib/canteen/format";
import {
  loadCheckoutDraft,
  saveCheckoutDraft,
} from "@/lib/student/cart-storage";
import { cn } from "@/lib/utils";
import type {
  PickupSlot,
  PickupSlotsPayload,
  PlaceOrderResponsePayload,
  StudentOrderRecord,
} from "@/types/student";

interface StudentCheckoutClientProps {
  studentName: string;
  collegeName: string;
}

function buildCheckoutSignature(
  canteenId: string,
  slotStart: string,
  items: Array<{ menuItemId: string; quantity: number; unitPrice: number }>
): string {
  const canonical = [...items]
    .sort((a, b) => a.menuItemId.localeCompare(b.menuItemId))
    .map((i) => `${i.menuItemId}:${i.quantity}:${i.unitPrice.toFixed(2)}`)
    .join(",");
  return `${canteenId}|${slotStart}|${canonical}`;
}

export function StudentCheckoutClient({
  studentName,
  collegeName,
}: StudentCheckoutClientProps) {
  const router = useRouter();
  const {
    studentId,
    cart,
    isHydrated,
    lastValidation,
    isValidating,
    validationError,
    acceptUpdatedPrices,
    validateCart,
    clearCart,
  } = useStudentCart();
  const { canteenStatusRevision } = useStudentRealtime();

  const [slotsData, setSlotsData] = useState<PickupSlotsPayload | null>(null);
  const [slotsLoading, setSlotsLoading] = useState(false);
  const [slotsError, setSlotsError] = useState<string | null>(null);
  const [selectedSlotStart, setSelectedSlotStart] = useState<string>("");

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [interruptedKey, setInterruptedKey] = useState<string | null>(null);
  const submitLockRef = useRef(false);

  const loadSlots = useCallback(async (canteenId: string) => {
    setSlotsLoading(true);
    setSlotsError(null);
    try {
      const res = await fetch(
        `/api/student/slots?canteenId=${encodeURIComponent(canteenId)}`,
        { cache: "no-store" }
      );
      const json = (await res.json().catch(() => null)) as
        | (PickupSlotsPayload & { error?: string })
        | null;

      if (!res.ok || !json || !Array.isArray(json.slots)) {
        setSlotsError(
          json?.error ?? "Unable to load pickup time slots right now."
        );
        return;
      }

      setSlotsData({
        operational_status: json.operational_status,
        slots: json.slots,
      });

      setSelectedSlotStart((prev) => {
        const stillAvailable = json.slots.some(
          (slot) => slot.slot_start === prev && slot.is_available
        );
        if (stillAvailable) return prev;
        const firstAvailable = json.slots.find((slot) => slot.is_available);
        return firstAvailable?.slot_start ?? "";
      });
    } catch {
      setSlotsError(
        "Unable to load pickup slots. Please check your connection."
      );
    } finally {
      setSlotsLoading(false);
    }
  }, []);

  const refreshCheckout = useCallback(async () => {
    if (!cart || cart.items.length === 0) return;
    await Promise.all([validateCart(cart), loadSlots(cart.canteenId)]);
  }, [cart, validateCart, loadSlots]);

  useEffect(() => {
    if (!isHydrated || !cart || cart.items.length === 0) return;
    void validateCart(cart);
    void loadSlots(cart.canteenId);
    // Revalidate cart & slots when entering checkout or switching canteen
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isHydrated, cart?.canteenId]);

  useEffect(() => {
    if (canteenStatusRevision > 0 && cart && cart.items.length > 0) {
      void refreshCheckout();
    }
  }, [canteenStatusRevision, cart, refreshCheckout]);

  const timezone =
    slotsData?.operational_status.timezone ??
    lastValidation?.operational_status.timezone ??
    "Asia/Kolkata";

  const validationMatchesCart =
    lastValidation && cart && lastValidation.canteen.id === cart.canteenId;

  const hasBlockingIssues = Boolean(
    validationMatchesCart && lastValidation.has_blocking_issues
  );
  const hasPriceChanges = Boolean(
    validationMatchesCart && lastValidation.has_price_changes
  );
  const effectiveOpen = Boolean(
    (slotsData?.operational_status.effective_accepting_orders ?? true) &&
      (validationMatchesCart
        ? lastValidation.operational_status.effective_accepting_orders
        : true)
  );

  const availableSlots = useMemo(
    () => (slotsData?.slots ?? []).filter((slot) => slot.is_available),
    [slotsData]
  );

  const checkoutTotal = validationMatchesCart
    ? Number(lastValidation.total_amount)
    : cart
      ? Math.round(
          cart.items.reduce((acc, i) => acc + i.unitPrice * i.quantity, 0) * 100
        ) / 100
      : 0;

  async function verifyOrderCreatedByKey(
    key: string
  ): Promise<StudentOrderRecord | null> {
    try {
      const res = await fetch(
        `/api/student/orders?idempotencyKey=${encodeURIComponent(key)}`,
        { cache: "no-store" }
      );
      if (!res.ok) return null;
      const json = (await res.json().catch(() => null)) as {
        found?: boolean;
        order?: StudentOrderRecord;
      } | null;
      return json?.found && json.order ? json.order : null;
    } catch {
      return null;
    }
  }

  async function handlePlaceOrder() {
    if (submitLockRef.current || isSubmitting || !cart || cart.items.length === 0) {
      return;
    }

    if (!selectedSlotStart) {
      setSubmitError("Please select an available pickup time slot.");
      return;
    }

    if (!effectiveOpen) {
      setSubmitError(
        "The canteen is currently closed for orders. Please try again during ordering hours."
      );
      return;
    }

    if (hasBlockingIssues || hasPriceChanges) {
      setSubmitError(
        "Please resolve the item availability or price updates before placing your order."
      );
      return;
    }

    submitLockRef.current = true;
    setIsSubmitting(true);
    setSubmitError(null);

    const signature = buildCheckoutSignature(
      cart.canteenId,
      selectedSlotStart,
      cart.items.map((item) => ({
        menuItemId: item.menuItemId,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
      }))
    );

    const existingDraft = loadCheckoutDraft(studentId);
    const idempotencyKey =
      existingDraft && existingDraft.signature === signature
        ? existingDraft.idempotencyKey
        : crypto.randomUUID();

    saveCheckoutDraft(studentId, {
      idempotencyKey,
      signature,
      canteenId: cart.canteenId,
      createdAt: new Date().toISOString(),
    });

    try {
      const res = await fetch("/api/student/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({
          canteenId: cart.canteenId,
          requestedPickupTime: selectedSlotStart,
          idempotencyKey,
          expectedTotal: checkoutTotal,
          items: cart.items.map((item) => ({
            menuItemId: item.menuItemId,
            quantity: item.quantity,
            expectedUnitPrice: Number(item.unitPrice.toFixed(2)),
          })),
        }),
      });

      const json = (await res.json().catch(() => null)) as
        | (PlaceOrderResponsePayload & { error?: string; errorCode?: string })
        | null;

      if (!res.ok || !json?.order?.id) {
        const errorCode = json?.errorCode ?? "";
        if (errorCode === "idempotency_conflict") {
          saveCheckoutDraft(studentId, null);
        }
        if (
          errorCode === "price_changed" ||
          errorCode === "insufficient_stock" ||
          errorCode === "item_unavailable" ||
          errorCode === "canteen_closed"
        ) {
          void validateCart(cart);
        }
        if (errorCode === "slot_full" || errorCode === "slot_expired") {
          void loadSlots(cart.canteenId);
        }
        setSubmitError(
          json?.error ?? "Unable to place your order. Please review and try again."
        );
        return;
      }

      saveCheckoutDraft(studentId, null);
      clearCart();
      router.replace(`/student/orders/${json.order.id}`);
    } catch {
      // Connection failed or interrupted after submission: verify if order was already committed
      setInterruptedKey(idempotencyKey);
      const recoveredOrder = await verifyOrderCreatedByKey(idempotencyKey);
      if (recoveredOrder) {
        saveCheckoutDraft(studentId, null);
        clearCart();
        router.replace(`/student/orders/${recoveredOrder.id}`);
        return;
      }
      setSubmitError(
        "Your connection was interrupted while placing the order. Your cart and request reference are preserved—tap Place Order again to safely retry without duplicate orders."
      );
    } finally {
      submitLockRef.current = false;
      setIsSubmitting(false);
    }
  }

  async function handleCheckInterruptedStatus() {
    if (!interruptedKey || isSubmitting) return;
    setIsSubmitting(true);
    const recoveredOrder = await verifyOrderCreatedByKey(interruptedKey);
    if (recoveredOrder) {
      saveCheckoutDraft(studentId, null);
      clearCart();
      router.replace(`/student/orders/${recoveredOrder.id}`);
      return;
    }
    setIsSubmitting(false);
    setSubmitError(
      "No completed order was found for that attempt yet. You can safely tap Place Order to retry."
    );
  }

  if (!isHydrated) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-28 w-full rounded-2xl" />
        <Skeleton className="h-44 w-full rounded-2xl" />
        <Skeleton className="h-36 w-full rounded-2xl" />
      </div>
    );
  }

  if (!cart || cart.items.length === 0) {
    return (
      <EmptyState
        icon={<ShoppingCartIcon className="h-6 w-6" />}
        title="Your cart is empty"
        description="Add items from the canteen menu before checking out."
        action={
          <LinkButton href="/student" variant="primary" size="md">
            Browse Food Menu
          </LinkButton>
        }
      />
    );
  }

  const canSubmit =
    !isSubmitting &&
    !isValidating &&
    !slotsLoading &&
    !validationError &&
    !slotsError &&
    effectiveOpen &&
    !hasBlockingIssues &&
    !hasPriceChanges &&
    Boolean(selectedSlotStart) &&
    availableSlots.length > 0;

  return (
    <div className="space-y-4 pb-6">
      {/* 1. Student & Canteen Info */}
      <Card className="p-4">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-stone-900">
              Student & Canteen Details
            </h2>
            <dl className="mt-2.5 space-y-1 text-xs text-stone-600">
              <div>
                <dt className="inline font-medium text-stone-500">Student: </dt>
                <dd className="inline font-semibold text-stone-900">
                  {studentName}
                </dd>
              </div>
              <div>
                <dt className="inline font-medium text-stone-500">College: </dt>
                <dd className="inline font-semibold text-stone-900">
                  {collegeName}
                </dd>
              </div>
              <div>
                <dt className="inline font-medium text-stone-500">Canteen: </dt>
                <dd className="inline font-semibold text-brand-700">
                  {lastValidation?.canteen.name ?? cart.canteenName}
                </dd>
              </div>
            </dl>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void refreshCheckout()}
            disabled={isValidating || slotsLoading}
          >
            <RefreshCwIcon
              className={cn(
                "h-3.5 w-3.5",
                (isValidating || slotsLoading) && "animate-spin"
              )}
            />
            <span>Refresh</span>
          </Button>
        </div>
      </Card>

      {validationError ? (
        <Alert tone="error" title="Cart verification error">
          <p>{validationError}</p>
        </Alert>
      ) : null}

      {!effectiveOpen ? (
        <Alert tone="warning" title="Canteen ordering closed">
          <p>
            {lastValidation?.operational_status.reason === "paused_manually" ||
            slotsData?.operational_status.reason === "paused_manually"
              ? "Ordering is temporarily paused by canteen staff."
              : "Ordering is closed outside canteen ordering hours."}
          </p>
        </Alert>
      ) : null}

      {hasPriceChanges && validationMatchesCart ? (
        <Alert tone="warning" title="Item prices changed">
          <p>
            One or more item prices changed since you added them. Review and
            confirm the updated prices before placing your order.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button
              type="button"
              variant="primary"
              size="sm"
              onClick={() => acceptUpdatedPrices(lastValidation.items)}
            >
              Confirm Updated Prices ({formatINR(checkoutTotal)})
            </Button>
            <LinkButton href="/student/cart" variant="outline" size="sm">
              Review Cart
            </LinkButton>
          </div>
        </Alert>
      ) : null}

      {hasBlockingIssues ? (
        <Alert tone="error" title="Cart needs attention">
          <p>
            An item in your cart became unavailable or lacks enough stock for
            your requested quantity.
          </p>
          <LinkButton href="/student/cart" variant="outline" size="sm" className="mt-3">
            Update Cart
          </LinkButton>
        </Alert>
      ) : null}

      {/* 2. Pickup Time Selection */}
      <Card className="p-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-stone-900">
              Select Pickup Time Slot
            </h2>
            <p className="mt-0.5 text-xs text-stone-500">
              Today&apos;s available windows ({timezone})
            </p>
          </div>
          <ClockIcon className="h-4 w-4 text-stone-400" />
        </div>

        {slotsLoading && !slotsData ? (
          <div className="mt-3 grid grid-cols-2 gap-2">
            {Array.from({ length: 4 }).map((_, idx) => (
              <Skeleton key={idx} className="h-12 rounded-xl" />
            ))}
          </div>
        ) : slotsError ? (
          <Alert tone="error" title="Could not load pickup slots" className="mt-3">
            <p>{slotsError}</p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void loadSlots(cart.canteenId)}
              className="mt-2"
            >
              Retry Slots
            </Button>
          </Alert>
        ) : slotsData && slotsData.slots.length === 0 ? (
          <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
            No upcoming pickup time slots are available today. Orders cannot be
            placed once today&apos;s pickup windows have passed.
          </div>
        ) : slotsData && availableSlots.length === 0 ? (
          <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
            All remaining pickup time slots for today are fully booked. Please
            check back later or contact the canteen.
          </div>
        ) : (
          <div
            role="radiogroup"
            aria-label="Pickup time slots"
            className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2"
          >
            {(slotsData?.slots ?? []).map((slot: PickupSlot) => {
              const isSelected = selectedSlotStart === slot.slot_start;
              const disabled = !slot.is_available;
              const label = formatPickupSlotRange(
                slot.slot_start,
                slot.slot_end,
                timezone
              );

              return (
                <button
                  key={slot.slot_start}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  disabled={disabled}
                  onClick={() => setSelectedSlotStart(slot.slot_start)}
                  className={cn(
                    "flex min-h-[48px] items-center justify-between gap-2 rounded-xl border px-3.5 py-2 text-left text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500",
                    disabled
                      ? "cursor-not-allowed border-stone-200 bg-stone-100 text-stone-400"
                      : isSelected
                        ? "border-brand-600 bg-brand-50 text-brand-800 ring-1 ring-brand-600"
                        : "border-stone-200 bg-white text-stone-800 hover:border-stone-300 hover:bg-stone-50"
                  )}
                >
                  <span className="font-mono">{label}</span>
                  {disabled ? (
                    <Badge tone="neutral">Full</Badge>
                  ) : isSelected ? (
                    <Badge tone="brand">Selected</Badge>
                  ) : null}
                </button>
              );
            })}
          </div>
        )}

        <p className="mt-2.5 text-[11px] leading-relaxed text-stone-500">
          Your selected slot is a requested collection window. Preparation
          completes once the canteen accepts and prepares your order.
        </p>
      </Card>

      {/* 3. Order Summary */}
      <Card className="p-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-stone-900">Order Summary</h2>
          <Link
            href="/student/cart"
            className="text-xs font-semibold text-brand-700 hover:text-brand-800"
          >
            Edit Cart
          </Link>
        </div>

        <ul className="mt-3 divide-y divide-stone-100">
          {cart.items.map((item) => {
            const matched = validationMatchesCart
              ? lastValidation.items.find(
                  (vi) => vi.menu_item_id === item.menuItemId
                )
              : undefined;
            const unitPrice =
              matched?.current_price !== null &&
              matched?.current_price !== undefined
                ? Number(matched.current_price)
                : item.unitPrice;
            const lineTotal = Math.round(unitPrice * item.quantity * 100) / 100;

            return (
              <li
                key={item.menuItemId}
                className="flex items-center justify-between gap-3 py-2.5 text-sm"
              >
                <div className="min-w-0">
                  <p className="truncate font-medium text-stone-900">
                    {matched?.name ?? item.name}{" "}
                    <span className="font-mono text-xs text-stone-500">
                      × {item.quantity}
                    </span>
                  </p>
                  <p className="text-xs text-stone-500 font-mono">
                    {formatINR(unitPrice)} each
                  </p>
                </div>
                <span className="shrink-0 font-mono font-semibold text-stone-900">
                  {formatINR(lineTotal)}
                </span>
              </li>
            );
          })}
        </ul>

        <div className="mt-2 flex items-center justify-between border-t border-stone-200 pt-3 text-base font-bold text-stone-900">
          <span>Total Payable</span>
          <span className="font-mono">{formatINR(checkoutTotal)}</span>
        </div>
      </Card>

      {/* 4. Payment Method */}
      <Card className="p-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-stone-900">Payment Method</h2>
          <Badge tone="brand">Pay at Pickup</Badge>
        </div>
        <p className="mt-2 text-sm text-stone-600">
          Pay for your order when you collect it from the canteen.
        </p>
        <p className="mt-1 text-xs text-stone-500">
          Cash or direct counter UPI will be collected and recorded by canteen
          staff at pickup.
        </p>
      </Card>

      {submitError ? (
        <Alert tone="error" title="Could not place order">
          <p>{submitError}</p>
          {interruptedKey ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void handleCheckInterruptedStatus()}
              disabled={isSubmitting}
              className="mt-2"
            >
              Check Order Status
            </Button>
          ) : null}
        </Alert>
      ) : null}

      <Button
        type="button"
        variant="primary"
        size="lg"
        disabled={!canSubmit}
        onClick={() => void handlePlaceOrder()}
        className="min-h-[52px] w-full text-base shadow-md"
      >
        <TicketIcon className="h-5 w-5" />
        <span>
          {isSubmitting
            ? "Placing Order..."
            : `Place Order - ${formatINR(checkoutTotal)}`}
        </span>
      </Button>
    </div>
  );
}
