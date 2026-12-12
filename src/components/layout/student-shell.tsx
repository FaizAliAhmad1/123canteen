"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import {
  CartProvider,
  useStudentCart,
} from "@/components/student/cart-context";
import {
  StudentRealtimeProvider,
  useStudentRealtime,
} from "@/components/student/student-realtime-context";
import {
  ArrowRightIcon,
  ShoppingCartIcon,
  TicketIcon,
  UserIcon,
  UtensilsIcon,
} from "@/components/ui/icons";
import { NotificationCenter } from "@/components/ui/notification-center";
import { RealtimeStatusBadge } from "@/components/ui/realtime-status-badge";
import type { CanteenSummary } from "@/lib/auth/session";
import { formatINR } from "@/lib/canteen/format";
import { cn } from "@/lib/utils";

const STUDENT_NAV = [
  { label: "Home", href: "/student", icon: UtensilsIcon },
  { label: "Cart", href: "/student/cart", icon: ShoppingCartIcon },
  { label: "Orders", href: "/student/orders", icon: TicketIcon },
  { label: "Profile", href: "/student/profile", icon: UserIcon },
];

interface StudentShellProps {
  children: ReactNode;
  studentId: string;
  collegeName?: string;
  activeCanteens: CanteenSummary[];
  selectedCanteenId: string | null;
}

export function StudentShell({
  children,
  studentId,
  collegeName,
  activeCanteens,
  selectedCanteenId,
}: StudentShellProps) {
  return (
    <CartProvider studentId={studentId}>
      <StudentRealtimeProvider
        studentId={studentId}
        selectedCanteenId={selectedCanteenId}
      >
        <StudentShellInner
          collegeName={collegeName}
          activeCanteens={activeCanteens}
          selectedCanteenId={selectedCanteenId}
        >
          {children}
        </StudentShellInner>
      </StudentRealtimeProvider>
    </CartProvider>
  );
}

function StudentShellInner({
  children,
  collegeName,
  activeCanteens,
  selectedCanteenId,
}: Omit<StudentShellProps, "studentId">) {
  const pathname = usePathname();
  const router = useRouter();
  const [isSwitching, setIsSwitching] = useState(false);
  const { cart, isHydrated, totalQuantity, estimatedTotal } = useStudentCart();
  const { connectionState, notifications, dismissNotification } =
    useStudentRealtime();

  const selectedCanteen =
    activeCanteens.find((c) => c.id === selectedCanteenId) ?? activeCanteens[0] ?? null;
  const hasMultipleCanteens = activeCanteens.length > 1;

  async function handleSelectCanteen(nextCanteenId: string) {
    if (!nextCanteenId || nextCanteenId === selectedCanteenId || isSwitching) {
      return;
    }

    setIsSwitching(true);
    try {
      const res = await fetch("/api/student/canteen/select", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ canteenId: nextCanteenId }),
      });

      if (res.ok) {
        if (pathname === "/student" || pathname === "/student/menu") {
          router.replace(pathname);
        }
        router.refresh();
      }
    } finally {
      setIsSwitching(false);
    }
  }

  const hideFloatingCart =
    pathname === "/student/cart" ||
    pathname.startsWith("/student/checkout") ||
    pathname.startsWith("/student/orders/");

  const showFloatingCart =
    isHydrated && totalQuantity > 0 && !hideFloatingCart;

  return (
    <div
      className={cn(
        "min-h-screen bg-stone-100/80",
        showFloatingCart ? "pb-36 sm:pb-40" : "pb-20 sm:pb-24"
      )}
    >
      <header className="sticky top-0 z-30 border-b border-stone-200/90 bg-white/95 backdrop-blur">
        <div className="mx-auto flex min-h-[3.75rem] max-w-2xl items-center justify-between gap-3 px-4 py-2">
          <div className="flex min-w-0 items-center gap-2.5">
            <Link
              href="/student"
              aria-label="CampusBite Home"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-600 text-white shadow-sm"
            >
              <UtensilsIcon className="h-5 w-5" />
            </Link>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <Link
                  href="/student"
                  className="text-sm font-bold tracking-tight text-stone-900"
                >
                  CampusBite
                </Link>
                <span className="text-stone-300" aria-hidden="true">
                  ·
                </span>
                {hasMultipleCanteens && selectedCanteen ? (
                  <label className="inline-flex items-center">
                    <span className="sr-only">Select canteen</span>
                    <select
                      aria-label="Select college canteen"
                      value={selectedCanteen.id}
                      disabled={isSwitching}
                      onChange={(e) => void handleSelectCanteen(e.target.value)}
                      className="min-h-[36px] max-w-[165px] rounded-lg border border-stone-300 bg-stone-50 px-2.5 text-xs font-semibold text-stone-900 focus:border-brand-500 focus:outline-none disabled:opacity-60"
                    >
                      {activeCanteens.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : (
                  <span className="truncate text-xs font-semibold text-brand-700">
                    {selectedCanteen?.name ?? "No Active Canteen"}
                  </span>
                )}
              </div>
              <p className="truncate text-[11px] text-stone-500">
                {collegeName ?? "Verified Student"}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <RealtimeStatusBadge state={connectionState} />
            <Link
              href="/student/profile"
              aria-label="Student profile"
              className={cn(
                "flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border transition-colors",
                pathname.startsWith("/student/profile")
                  ? "border-brand-300 bg-brand-50 text-brand-700"
                  : "border-stone-200 bg-white text-stone-700 hover:bg-stone-100"
              )}
            >
              <UserIcon className="h-5 w-5" />
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-2xl px-4 py-4">
        <NotificationCenter
          notifications={notifications}
          onDismiss={dismissNotification}
          className="mb-4"
        />
        {children}
      </main>

      {showFloatingCart ? (
        <div
          aria-label="Cart summary bar"
          className="fixed inset-x-0 bottom-[4.35rem] z-20 px-4 pointer-events-none"
        >
          <div className="mx-auto max-w-2xl pointer-events-auto">
            <Link
              href="/student/cart"
              className="flex min-h-[52px] items-center justify-between gap-3 rounded-2xl bg-brand-600 px-4 py-2.5 text-white shadow-lg ring-1 ring-brand-700/20 transition-colors hover:bg-brand-700"
            >
              <div className="min-w-0">
                <p className="text-sm font-bold tracking-tight">
                  {totalQuantity} {totalQuantity === 1 ? "Item" : "Items"} |{" "}
                  <span className="font-mono">{formatINR(estimatedTotal)}</span>
                </p>
                {cart?.canteenName ? (
                  <p className="truncate text-[11px] text-brand-100">
                    From {cart.canteenName}
                  </p>
                ) : null}
              </div>
              <span className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-white/15 px-3 py-1.5 text-xs font-semibold">
                <span>View Cart</span>
                <ArrowRightIcon className="h-3.5 w-3.5" />
              </span>
            </Link>
          </div>
        </div>
      ) : null}

      <nav
        aria-label="Student navigation"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-stone-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur"
      >
        <div className="mx-auto grid h-16 max-w-2xl grid-cols-4 px-2">
          {STUDENT_NAV.map((item) => {
            const Icon = item.icon;
            const isActive =
              item.href === "/student"
                ? pathname === "/student" || pathname === "/student/menu"
                : pathname === item.href || pathname.startsWith(`${item.href}/`);
            const showCartBadge =
              item.href === "/student/cart" && isHydrated && totalQuantity > 0;

            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={isActive ? "page" : undefined}
                className={cn(
                  "flex flex-col items-center justify-center gap-1 rounded-xl text-[11px] font-medium transition-colors",
                  isActive
                    ? "text-brand-600"
                    : "text-stone-500 hover:text-stone-900"
                )}
              >
                <span className="relative inline-flex">
                  <Icon className="h-5 w-5" />
                  {showCartBadge ? (
                    <span
                      aria-label={`${totalQuantity} items in cart`}
                      className="absolute -right-2.5 -top-1.5 flex h-4 min-w-[1rem] items-center justify-center rounded-full bg-brand-600 px-1 text-[10px] font-bold leading-none text-white"
                    >
                      {totalQuantity > 99 ? "99+" : totalQuantity}
                    </span>
                  ) : null}
                </span>
                <span>{item.label}</span>
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
