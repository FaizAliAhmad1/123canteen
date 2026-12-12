import type { CartItem, StudentCart } from "@/types/student";

const CART_STORAGE_PREFIX = "campusbite_cart_";
const CHECKOUT_DRAFT_PREFIX = "campusbite_checkout_draft_";

export function getCartStorageKey(studentId: string): string {
  return `${CART_STORAGE_PREFIX}${studentId}`;
}

export function getCheckoutDraftStorageKey(studentId: string): string {
  return `${CHECKOUT_DRAFT_PREFIX}${studentId}`;
}

export interface CheckoutDraft {
  idempotencyKey: string;
  signature: string;
  canteenId: string;
  createdAt: string;
}

export function loadStoredCart(studentId: string): StudentCart | null {
  if (typeof window === "undefined" || !studentId) return null;
  try {
    const raw = window.localStorage.getItem(getCartStorageKey(studentId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StudentCart>;
    if (
      !parsed ||
      typeof parsed.canteenId !== "string" ||
      typeof parsed.canteenName !== "string" ||
      !Array.isArray(parsed.items)
    ) {
      return null;
    }

    const sanitizedItems: CartItem[] = [];
    for (const item of parsed.items) {
      if (
        !item ||
        typeof item.menuItemId !== "string" ||
        typeof item.name !== "string" ||
        !Number.isInteger(item.quantity) ||
        item.quantity <= 0 ||
        !Number.isFinite(item.unitPrice) ||
        item.unitPrice < 0
      ) {
        continue;
      }
      sanitizedItems.push({
        menuItemId: item.menuItemId,
        name: item.name,
        categoryName:
          typeof item.categoryName === "string" ? item.categoryName : "Menu",
        unitPrice: Number(Number(item.unitPrice).toFixed(2)),
        quantity: item.quantity,
        imageUrl: typeof item.imageUrl === "string" ? item.imageUrl : null,
        signedImageUrl:
          typeof item.signedImageUrl === "string" ? item.signedImageUrl : null,
      });
    }

    if (sanitizedItems.length === 0) return null;

    return {
      canteenId: parsed.canteenId,
      canteenName: parsed.canteenName,
      items: sanitizedItems,
      updatedAt:
        typeof parsed.updatedAt === "string"
          ? parsed.updatedAt
          : new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export function saveStoredCart(studentId: string, cart: StudentCart | null): void {
  if (typeof window === "undefined" || !studentId) return;
  try {
    const key = getCartStorageKey(studentId);
    if (!cart || cart.items.length === 0) {
      window.localStorage.removeItem(key);
      return;
    }
    window.localStorage.setItem(key, JSON.stringify(cart));
  } catch {
    // Ignore storage quota errors safely
  }
}

export function loadCheckoutDraft(studentId: string): CheckoutDraft | null {
  if (typeof window === "undefined" || !studentId) return null;
  try {
    const raw = window.localStorage.getItem(getCheckoutDraftStorageKey(studentId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CheckoutDraft>;
    if (
      !parsed ||
      typeof parsed.idempotencyKey !== "string" ||
      typeof parsed.signature !== "string" ||
      typeof parsed.canteenId !== "string"
    ) {
      return null;
    }
    return {
      idempotencyKey: parsed.idempotencyKey,
      signature: parsed.signature,
      canteenId: parsed.canteenId,
      createdAt:
        typeof parsed.createdAt === "string"
          ? parsed.createdAt
          : new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export function saveCheckoutDraft(
  studentId: string,
  draft: CheckoutDraft | null
): void {
  if (typeof window === "undefined" || !studentId) return;
  try {
    const key = getCheckoutDraftStorageKey(studentId);
    if (!draft) {
      window.localStorage.removeItem(key);
      return;
    }
    window.localStorage.setItem(key, JSON.stringify(draft));
  } catch {
    // Ignore storage quota errors safely
  }
}

/**
 * Clears all locally persisted CampusBite student cart and checkout draft keys.
 * Called on logout so different student accounts never see another student's cart.
 */
export function clearAllStudentCartStorage(): void {
  if (typeof window === "undefined") return;
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const key = window.localStorage.key(i);
      if (
        key &&
        (key.startsWith(CART_STORAGE_PREFIX) ||
          key.startsWith(CHECKOUT_DRAFT_PREFIX))
      ) {
        keysToRemove.push(key);
      }
    }
    for (const key of keysToRemove) {
      window.localStorage.removeItem(key);
    }
  } catch {
    // Ignore storage access failures
  }
}
