"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { LogoutButton } from "@/components/auth/logout-button";
import {
  CanteenRealtimeProvider,
  useCanteenRealtime,
} from "@/components/canteen/canteen-realtime-context";
import { BrandMark } from "@/components/layout/brand-mark";
import { Badge } from "@/components/ui/badge";
import {
  ChevronDownIcon,
  ClipboardListIcon,
  LayoutDashboardIcon,
  MenuIcon,
  PanelLeftIcon,
  SettingsIcon,
  TicketIcon,
  UserIcon,
  UtensilsIcon,
  Volume2Icon,
  VolumeXIcon,
  XIcon,
} from "@/components/ui/icons";
import { NotificationCenter } from "@/components/ui/notification-center";
import { RealtimeStatusBadge } from "@/components/ui/realtime-status-badge";
import type { CanteenSummary } from "@/lib/auth/session";
import { cn } from "@/lib/utils";

const CANTEEN_NAV = [
  { label: "Dashboard", href: "/canteen", icon: LayoutDashboardIcon },
  { label: "Orders", href: "/canteen/orders", icon: ClipboardListIcon },
  { label: "Pickup Counter", href: "/canteen/pickup", icon: TicketIcon },
  { label: "Menu", href: "/canteen/menu", icon: UtensilsIcon },
  { label: "Settings", href: "/canteen/settings", icon: SettingsIcon },
  { label: "Profile", href: "/canteen/profile", icon: UserIcon },
];

interface CanteenShellProps {
  children: ReactNode;
  staffId: string;
  staffName: string;
  staffEmail: string;
  collegeName: string;
  activeCanteens: CanteenSummary[];
  selectedCanteenId: string;
  effectiveAcceptingOrders: boolean;
}

export function CanteenShell({
  staffId,
  selectedCanteenId,
  ...rest
}: CanteenShellProps) {
  return (
    <CanteenRealtimeProvider
      staffId={staffId}
      selectedCanteenId={selectedCanteenId}
    >
      <CanteenShellInner selectedCanteenId={selectedCanteenId} {...rest} />
    </CanteenRealtimeProvider>
  );
}

function CanteenShellInner({
  children,
  staffName,
  staffEmail,
  collegeName,
  activeCanteens,
  selectedCanteenId,
  effectiveAcceptingOrders,
}: Omit<CanteenShellProps, "staffId">) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [tabletSidebarOpen, setTabletSidebarOpen] = useState(true);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [isSwitchingCanteen, setIsSwitchingCanteen] = useState(false);
  const profileMenuRef = useRef<HTMLDivElement>(null);
  const {
    connectionState,
    notifications,
    soundEnabled,
    toggleSound,
    dismissNotification,
  } = useCanteenRealtime();

  const selectedCanteen =
    activeCanteens.find((c) => c.id === selectedCanteenId) ?? activeCanteens[0];
  const hasMultipleCanteens = activeCanteens.length > 1;

  useEffect(() => {
    setMobileDrawerOpen(false);
    setProfileMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setMobileDrawerOpen(false);
        setProfileMenuOpen(false);
      }
    }

    function handlePointerDown(event: MouseEvent) {
      if (
        profileMenuRef.current &&
        !profileMenuRef.current.contains(event.target as Node)
      ) {
        setProfileMenuOpen(false);
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("mousedown", handlePointerDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("mousedown", handlePointerDown);
    };
  }, []);

  async function handleSelectCanteen(nextCanteenId: string) {
    if (!nextCanteenId || nextCanteenId === selectedCanteenId || isSwitchingCanteen) {
      return;
    }

    setIsSwitchingCanteen(true);
    try {
      const response = await fetch("/api/canteen/select", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ canteenId: nextCanteenId }),
      });

      if (response.ok) {
        if (pathname === "/canteen") {
          router.replace("/canteen");
        }
        router.refresh();
      }
    } finally {
      setIsSwitchingCanteen(false);
    }
  }

  function renderNavLinks(onNavigate?: () => void) {
    return (
      <nav aria-label="Canteen navigation" className="space-y-1">
        {CANTEEN_NAV.map((item) => {
          const Icon = item.icon;
          const isActive =
            item.href === "/canteen"
              ? pathname === "/canteen"
              : pathname === item.href || pathname.startsWith(`${item.href}/`);

          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={onNavigate}
              aria-current={isActive ? "page" : undefined}
              className={cn(
                "flex min-h-[44px] items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors",
                isActive
                  ? "bg-brand-50 text-brand-700"
                  : "text-stone-600 hover:bg-stone-100 hover:text-stone-900"
              )}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </nav>
    );
  }

  return (
    <div className="min-h-screen bg-stone-50 md:flex">
      {/* Desktop & Tablet Sidebar */}
      <aside
        className={cn(
          "hidden md:flex md:shrink-0 md:flex-col md:border-r md:border-stone-200 md:bg-white",
          tabletSidebarOpen ? "md:w-64" : "md:hidden lg:flex lg:w-64"
        )}
      >
        <div className="flex h-16 items-center justify-between border-b border-stone-200 px-5">
          <BrandMark href="/canteen" subtitle={selectedCanteen?.name ?? "Canteen Desk"} />
        </div>

        <div className="flex flex-1 flex-col justify-between p-4">
          {renderNavLinks()}

          <div className="space-y-3 pt-4">
            <div className="rounded-2xl border border-stone-200 bg-stone-50 p-3.5 text-xs text-stone-600">
              <p className="font-semibold text-stone-800">{collegeName}</p>
              <p className="mt-0.5 truncate text-stone-600">{staffName}</p>
            </div>
            <LogoutButton
              variant="outline"
              className="min-h-[44px] w-full"
              redirectTo="/login/canteen"
            />
          </div>
        </div>
      </aside>

      {/* Mobile Navigation Drawer */}
      {mobileDrawerOpen ? (
        <div className="fixed inset-0 z-50 md:hidden" role="dialog" aria-modal="true" aria-label="Canteen navigation menu">
          <div
            className="fixed inset-0 bg-stone-900/40 backdrop-blur-[1px]"
            onClick={() => setMobileDrawerOpen(false)}
          />
          <div className="fixed inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col bg-white shadow-xl">
            <div className="flex h-16 items-center justify-between border-b border-stone-200 px-4">
              <BrandMark href="/canteen" subtitle={selectedCanteen?.name ?? "Canteen Desk"} />
              <button
                type="button"
                onClick={() => setMobileDrawerOpen(false)}
                aria-label="Close navigation menu"
                className="flex h-11 w-11 items-center justify-center rounded-xl text-stone-600 hover:bg-stone-100 hover:text-stone-900"
              >
                <XIcon className="h-5 w-5" />
              </button>
            </div>

            <div className="flex flex-1 flex-col justify-between overflow-y-auto p-4">
              <div className="space-y-4">
                <div className="rounded-xl border border-stone-200 bg-stone-50 p-3 text-xs">
                  <p className="font-semibold text-stone-900">{selectedCanteen?.name}</p>
                  <p className="mt-0.5 text-stone-600">{collegeName}</p>
                  <div className="mt-2">
                    <Badge tone={effectiveAcceptingOrders ? "success" : "warning"}>
                      {effectiveAcceptingOrders ? "Accepting Orders" : "Orders Closed"}
                    </Badge>
                  </div>
                </div>
                {renderNavLinks(() => setMobileDrawerOpen(false))}
              </div>

              <div className="border-t border-stone-200 pt-4">
                <LogoutButton
                  variant="outline"
                  className="min-h-[44px] w-full"
                  redirectTo="/login/canteen"
                />
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 border-b border-stone-200 bg-white/95 backdrop-blur">
          <div className="mx-auto flex min-h-[4rem] max-w-7xl items-center justify-between gap-3 px-4 py-2 sm:px-6 lg:px-8">
            {/* Left: Drawer/Sidebar toggles + Canteen & College info */}
            <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
              <button
                type="button"
                onClick={() => setMobileDrawerOpen(true)}
                aria-label="Open navigation menu"
                aria-expanded={mobileDrawerOpen}
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-stone-200 text-stone-700 hover:bg-stone-100 md:hidden"
              >
                <MenuIcon className="h-5 w-5" />
              </button>

              <button
                type="button"
                onClick={() => setTabletSidebarOpen((prev) => !prev)}
                aria-label={tabletSidebarOpen ? "Collapse sidebar" : "Expand sidebar"}
                aria-expanded={tabletSidebarOpen}
                className="hidden h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-stone-200 text-stone-700 hover:bg-stone-100 md:flex lg:hidden"
              >
                <PanelLeftIcon className="h-4 w-4" />
              </button>

              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  {hasMultipleCanteens ? (
                    <label className="inline-flex items-center gap-1.5">
                      <span className="sr-only">Select canteen</span>
                      <select
                        aria-label="Select authorized canteen"
                        value={selectedCanteenId}
                        disabled={isSwitchingCanteen}
                        onChange={(e) => handleSelectCanteen(e.target.value)}
                        className="h-9 max-w-[220px] rounded-xl border border-stone-300 bg-white px-2.5 text-sm font-semibold text-stone-900 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20 disabled:opacity-60"
                      >
                        {activeCanteens.map((canteen) => (
                          <option key={canteen.id} value={canteen.id}>
                            {canteen.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  ) : (
                    <span className="truncate text-sm font-semibold text-stone-900 sm:text-base">
                      {selectedCanteen?.name}
                    </span>
                  )}

                  <Badge
                    tone={effectiveAcceptingOrders ? "success" : "warning"}
                    className="hidden sm:inline-flex"
                  >
                    <span
                      className={cn(
                        "h-1.5 w-1.5 rounded-full",
                        effectiveAcceptingOrders ? "bg-emerald-500" : "bg-amber-500"
                      )}
                    />
                    {effectiveAcceptingOrders ? "Accepting Orders" : "Orders Closed"}
                  </Badge>
                </div>
                <p className="truncate text-xs text-stone-500">{collegeName}</p>
              </div>
            </div>

            {/* Right: Connection + Sound + Profile dropdown */}
            <div className="flex items-center gap-2 shrink-0">
              <RealtimeStatusBadge state={connectionState} />

              <button
                type="button"
                onClick={() => void toggleSound()}
                aria-pressed={soundEnabled}
                aria-label={
                  soundEnabled
                    ? "Mute incoming order alert sound"
                    : "Enable incoming order alert sound"
                }
                title={
                  soundEnabled
                    ? "New order alert sound enabled (click to mute)"
                    : "New order alert sound muted (click to enable)"
                }
                className={cn(
                  "flex min-h-[40px] items-center gap-1.5 rounded-xl border px-2.5 text-xs font-semibold transition-colors",
                  soundEnabled
                    ? "border-brand-300 bg-brand-50 text-brand-700 hover:bg-brand-100"
                    : "border-stone-200 bg-white text-stone-600 hover:bg-stone-100"
                )}
              >
                {soundEnabled ? (
                  <Volume2Icon className="h-4 w-4" />
                ) : (
                  <VolumeXIcon className="h-4 w-4" />
                )}
                <span className="hidden lg:inline">
                  {soundEnabled ? "Sound On" : "Muted"}
                </span>
              </button>

              <div className="relative" ref={profileMenuRef}>
              <button
                type="button"
                onClick={() => setProfileMenuOpen((prev) => !prev)}
                aria-expanded={profileMenuOpen}
                aria-haspopup="menu"
                className="flex min-h-[44px] items-center gap-2 rounded-xl border border-stone-200 bg-white px-3 py-1.5 text-left text-sm transition-colors hover:bg-stone-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
              >
                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-brand-50 text-brand-700">
                  <UserIcon className="h-4 w-4" />
                </span>
                <span className="hidden max-w-[140px] truncate font-medium text-stone-800 sm:inline">
                  {staffName}
                </span>
                <ChevronDownIcon className="h-4 w-4 text-stone-500" />
              </button>

              {profileMenuOpen ? (
                <div
                  role="menu"
                  aria-label="Admin profile menu"
                  className="absolute right-0 mt-2 w-60 rounded-2xl border border-stone-200 bg-white p-2 shadow-lg"
                >
                  <div className="border-b border-stone-100 px-3 py-2">
                    <p className="truncate text-sm font-semibold text-stone-900">
                      {staffName}
                    </p>
                    <p className="truncate text-xs text-stone-500">{staffEmail}</p>
                  </div>
                  <div className="py-1">
                    <Link
                      role="menuitem"
                      href="/canteen/profile"
                      onClick={() => setProfileMenuOpen(false)}
                      className="flex min-h-[40px] items-center gap-2 rounded-xl px-3 py-2 text-sm text-stone-700 hover:bg-stone-100"
                    >
                      <UserIcon className="h-4 w-4" />
                      <span>Profile</span>
                    </Link>
                  </div>
                  <div className="border-t border-stone-100 pt-1">
                    <LogoutButton
                      variant="ghost"
                      className="min-h-[40px] w-full justify-start px-3 text-red-700 hover:bg-red-50 hover:text-red-800"
                      redirectTo="/login/canteen"
                    />
                  </div>
                </div>
              ) : null}
              </div>
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
          <NotificationCenter
            notifications={notifications}
            onDismiss={dismissNotification}
            className="mb-5"
          />
          {children}
        </main>
      </div>
    </div>
  );
}
