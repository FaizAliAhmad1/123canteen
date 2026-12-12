"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Button } from "@/components/ui/button";
import { AlertTriangleIcon } from "@/components/ui/icons";
import {
  getCartStorageKey,
  loadStoredCart,
  saveCheckoutDraft,
  saveStoredCart,
} from "@/lib/student/cart-storage";
import type {
  CartItem,
  StudentCart,
  StudentMenuItem,
  ValidatedCartItem,
  ValidatedCartPayload,
} from "@/types/student";

interface PendingCanteenSwitch {
  item: StudentMenuItem;
  canteenId: string;
  canteenName: string;
  existingCanteenName: string;
}

interface CartContextValue {
  studentId: string;
  cart: StudentCart | null;
  isHydrated: boolean;
  totalQuantity: number;
  estimatedTotal: number;
  lastValidation: ValidatedCartPayload | null;
  isValidating: boolean;
  validationError: string | null;
  getItemQuantity: (menuItemId: string, canteenId?: string | null) => number;
  addItem: (
    item: StudentMenuItem,
    canteenId: string,
    canteenName: string
  ) => "added" | "confirm_switch";
  incrementItem: (menuItemId: string) => void;
  decrementItem: (menuItemId: string) => void;
  setItemQuantity: (menuItemId: string, quantity: number) => void;
  removeItem: (menuItemId: string) => void;
  clearCart: () => void;
  acceptUpdatedPrices: (validatedItems: ValidatedCartItem[]) => void;
  validateCart: (targetCart?: StudentCart | null) => Promise<ValidatedCartPayload | null>;
}

const CartContext = createContext<CartContextValue | null>(null);

function computeTotals(cart: StudentCart | null): {
  totalQuantity: number;
  estimatedTotal: number;
} {
  if (!cart || cart.items.length === 0) {
    return { totalQuantity: 0, estimatedTotal: 0 };
  }
  let qty = 0;
  let total = 0;
  for (const item of cart.items) {
    qty += item.quantity;
    total += Math.round(item.unitPrice * item.quantity * 100) / 100;
  }
  return {
    totalQuantity: qty,
    estimatedTotal: Math.round(total * 100) / 100,
  };
}

function menuItemToCartItem(item: StudentMenuItem): CartItem {
  return {
    menuItemId: item.id,
    name: item.name,
    categoryName: item.category_name,
    unitPrice: Number(Number(item.price).toFixed(2)),
    quantity: 1,
    imageUrl: item.image_url,
    signedImageUrl: item.signed_image_url ?? null,
  };
}

export function CartProvider({
  studentId,
  children,
}: {
  studentId: string;
  children: ReactNode;
}) {
  const [cart, setCart] = useState<StudentCart | null>(null);
  const [isHydrated, setIsHydrated] = useState(false);
  const [pendingSwitch, setPendingSwitch] =
    useState<PendingCanteenSwitch | null>(null);
  const [lastValidation, setLastValidation] =
    useState<ValidatedCartPayload | null>(null);
  const [isValidating, setIsValidating] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const lastActiveRef = useRef<number>(Date.now());
  const cartRef = useRef<StudentCart | null>(null);
  cartRef.current = cart;

  useEffect(() => {
    const stored = loadStoredCart(studentId);
    setCart(stored);
    setIsHydrated(true);
    setLastValidation(null);
    setValidationError(null);
  }, [studentId]);

  // Keep storage in sync when local cart mutates
  const commitCart = useCallback(
    (nextCart: StudentCart | null) => {
      const normalized =
        nextCart && nextCart.items.length > 0 ? nextCart : null;
      setCart(normalized);
      saveStoredCart(studentId, normalized);
      if (!normalized) {
        setLastValidation(null);
      }
    },
    [studentId]
  );

  // Sync changes made in other browser tabs for the same student account
  useEffect(() => {
    const storageKey = getCartStorageKey(studentId);
    function onStorage(event: StorageEvent) {
      if (event.key !== storageKey) return;
      setCart(loadStoredCart(studentId));
      setLastValidation(null);
    }
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [studentId]);

  const validateCart = useCallback(
    async (overrideCart?: StudentCart | null): Promise<ValidatedCartPayload | null> => {
      const target = overrideCart !== undefined ? overrideCart : cartRef.current;
      if (!target || target.items.length === 0) {
        setLastValidation(null);
        setValidationError(null);
        return null;
      }

      setIsValidating(true);
      setValidationError(null);

      try {
        const res = await fetch("/api/student/cart/validate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          cache: "no-store",
          body: JSON.stringify({
            canteenId: target.canteenId,
            items: target.items.map((item) => ({
              menuItemId: item.menuItemId,
              quantity: item.quantity,
              expectedUnitPrice: item.unitPrice,
            })),
          }),
        });

        const json = (await res.json().catch(() => null)) as {
          validation?: ValidatedCartPayload;
          error?: string;
        } | null;

        if (!res.ok || !json?.validation) {
          setValidationError(
            json?.error ?? "Unable to validate cart against the database."
          );
          return null;
        }

        const validation = json.validation;
        setLastValidation(validation);

        // Refresh display metadata (names/images) cleanly while keeping unconfirmed price changes explicit
        const byId = new Map(
          validation.items.map((vi) => [vi.menu_item_id, vi])
        );
        const current = cartRef.current;
        if (current && current.canteenId === validation.canteen.id) {
          const refreshedItems = current.items.map((ci) => {
            const matched = byId.get(ci.menuItemId);
            if (!matched) return ci;
            return {
              ...ci,
              name: matched.name ?? ci.name,
              categoryName: matched.category_name ?? ci.categoryName,
              imageUrl: matched.image_url ?? ci.imageUrl,
              signedImageUrl: matched.signed_image_url ?? ci.signedImageUrl,
            };
          });
          const nextCart: StudentCart = {
            ...current,
            canteenName: validation.canteen.name,
            items: refreshedItems,
          };
          setCart(nextCart);
          saveStoredCart(studentId, nextCart);
        }

        return validation;
      } catch {
        setValidationError(
          "Network error while validating your cart. Please check your connection."
        );
        return null;
      } finally {
        setIsValidating(false);
      }
    },
    [studentId]
  );

  // Revalidate automatically when returning to the app after a period of inactivity (>60s)
  useEffect(() => {
    function onVisibilityChange() {
      if (document.visibilityState === "hidden") {
        lastActiveRef.current = Date.now();
        return;
      }
      if (document.visibilityState === "visible") {
        const elapsedMs = Date.now() - lastActiveRef.current;
        lastActiveRef.current = Date.now();
        if (elapsedMs > 60_000 && cartRef.current && cartRef.current.items.length > 0) {
          void validateCart(cartRef.current);
        }
      }
    }

    document.addEventListener("visibilitychange", onVisibilityChange);
    return () =>
      document.removeEventListener("visibilitychange", onVisibilityChange);
  }, [validateCart]);

  const getItemQuantity = useCallback(
    (menuItemId: string, canteenId?: string | null) => {
      if (!cart) return 0;
      if (canteenId && cart.canteenId !== canteenId) return 0;
      return cart.items.find((i) => i.menuItemId === menuItemId)?.quantity ?? 0;
    },
    [cart]
  );

  const addItem = useCallback(
    (
      item: StudentMenuItem,
      canteenId: string,
      canteenName: string
    ): "added" | "confirm_switch" => {
      const current = cartRef.current;
      if (current && current.items.length > 0 && current.canteenId !== canteenId) {
        setPendingSwitch({
          item,
          canteenId,
          canteenName,
          existingCanteenName: current.canteenName,
        });
        return "confirm_switch";
      }

      const nowIso = new Date().toISOString();
      if (!current || current.canteenId !== canteenId) {
        commitCart({
          canteenId,
          canteenName,
          items: [menuItemToCartItem(item)],
          updatedAt: nowIso,
        });
        return "added";
      }

      const exists = current.items.some((i) => i.menuItemId === item.id);
      const nextItems = exists
        ? current.items.map((i) =>
            i.menuItemId === item.id
              ? {
                  ...i,
                  name: item.name,
                  unitPrice: Number(Number(item.price).toFixed(2)),
                  imageUrl: item.image_url,
                  signedImageUrl: item.signed_image_url ?? i.signedImageUrl,
                  quantity: i.quantity + 1,
                }
              : i
          )
        : [...current.items, menuItemToCartItem(item)];

      commitCart({
        canteenId,
        canteenName,
        items: nextItems,
        updatedAt: nowIso,
      });
      return "added";
    },
    [commitCart]
  );

  const confirmCanteenSwitch = useCallback(() => {
    if (!pendingSwitch) return;
    saveCheckoutDraft(studentId, null);
    commitCart({
      canteenId: pendingSwitch.canteenId,
      canteenName: pendingSwitch.canteenName,
      items: [menuItemToCartItem(pendingSwitch.item)],
      updatedAt: new Date().toISOString(),
    });
    setPendingSwitch(null);
  }, [pendingSwitch, commitCart, studentId]);

  const setItemQuantity = useCallback(
    (menuItemId: string, quantity: number) => {
      const current = cartRef.current;
      if (!current) return;
      const whole = Math.floor(quantity);
      if (!Number.isFinite(whole) || whole <= 0) {
        const filtered = current.items.filter((i) => i.menuItemId !== menuItemId);
        commitCart(
          filtered.length > 0
            ? { ...current, items: filtered, updatedAt: new Date().toISOString() }
            : null
        );
        return;
      }

      const nextItems = current.items.map((i) =>
        i.menuItemId === menuItemId ? { ...i, quantity: whole } : i
      );
      commitCart({
        ...current,
        items: nextItems,
        updatedAt: new Date().toISOString(),
      });
    },
    [commitCart]
  );

  const incrementItem = useCallback(
    (menuItemId: string) => {
      const current = cartRef.current;
      if (!current) return;
      const target = current.items.find((i) => i.menuItemId === menuItemId);
      if (!target) return;
      setItemQuantity(menuItemId, target.quantity + 1);
    },
    [setItemQuantity]
  );

  const decrementItem = useCallback(
    (menuItemId: string) => {
      const current = cartRef.current;
      if (!current) return;
      const target = current.items.find((i) => i.menuItemId === menuItemId);
      if (!target) return;
      setItemQuantity(menuItemId, target.quantity - 1);
    },
    [setItemQuantity]
  );

  const removeItem = useCallback(
    (menuItemId: string) => {
      setItemQuantity(menuItemId, 0);
    },
    [setItemQuantity]
  );

  const clearCart = useCallback(() => {
    saveCheckoutDraft(studentId, null);
    commitCart(null);
  }, [commitCart, studentId]);

  const acceptUpdatedPrices = useCallback(
    (validatedItems: ValidatedCartItem[]) => {
      const current = cartRef.current;
      if (!current) return;
      const priceById = new Map<string, number>();
      for (const vi of validatedItems) {
        if (vi.current_price !== null && vi.current_price !== undefined) {
          priceById.set(vi.menu_item_id, Number(Number(vi.current_price).toFixed(2)));
        }
      }
      const updatedItems = current.items.map((ci) => {
        const updatedPrice = priceById.get(ci.menuItemId);
        return updatedPrice !== undefined
          ? { ...ci, unitPrice: updatedPrice }
          : ci;
      });
      const nextCart: StudentCart = {
        ...current,
        items: updatedItems,
        updatedAt: new Date().toISOString(),
      };
      commitCart(nextCart);
      void validateCart(nextCart);
    },
    [commitCart, validateCart]
  );

  const { totalQuantity, estimatedTotal } = useMemo(
    () => computeTotals(cart),
    [cart]
  );

  const value = useMemo<CartContextValue>(
    () => ({
      studentId,
      cart,
      isHydrated,
      totalQuantity,
      estimatedTotal,
      lastValidation,
      isValidating,
      validationError,
      getItemQuantity,
      addItem,
      incrementItem,
      decrementItem,
      setItemQuantity,
      removeItem,
      clearCart,
      acceptUpdatedPrices,
      validateCart,
    }),
    [
      studentId,
      cart,
      isHydrated,
      totalQuantity,
      estimatedTotal,
      lastValidation,
      isValidating,
      validationError,
      getItemQuantity,
      addItem,
      incrementItem,
      decrementItem,
      setItemQuantity,
      removeItem,
      clearCart,
      acceptUpdatedPrices,
      validateCart,
    ]
  );

  return (
    <CartContext.Provider value={value}>
      {children}

      {pendingSwitch ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Replace items in cart"
          className="fixed inset-0 z-50 flex items-center justify-center bg-stone-900/50 p-4"
        >
          <div className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-xl">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
                <AlertTriangleIcon className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-stone-900">
                  Replace your existing cart?
                </h2>
                <p className="mt-1 text-sm text-stone-600">
                  Your cart currently contains items from{" "}
                  <span className="font-semibold text-stone-900">
                    {pendingSwitch.existingCanteenName}
                  </span>
                  . Pre-orders support one canteen at a time. Clear it and add{" "}
                  <span className="font-semibold text-stone-900">
                    {pendingSwitch.item.name}
                  </span>{" "}
                  from{" "}
                  <span className="font-semibold text-stone-900">
                    {pendingSwitch.canteenName}
                  </span>
                  ?
                </p>
              </div>
            </div>

            <div className="mt-5 flex gap-2.5">
              <Button
                type="button"
                variant="outline"
                onClick={() => setPendingSwitch(null)}
                className="flex-1"
              >
                Keep Existing
              </Button>
              <Button
                type="button"
                variant="primary"
                onClick={confirmCanteenSwitch}
                className="flex-1"
              >
                Clear & Add
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </CartContext.Provider>
  );
}

export function useStudentCart(): CartContextValue {
  const ctx = useContext(CartContext);
  if (!ctx) {
    throw new Error("useStudentCart must be used within a CartProvider");
  }
  return ctx;
}
