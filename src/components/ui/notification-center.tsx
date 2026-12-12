"use client";

import Link from "next/link";
import {
  AlertTriangleIcon,
  BellIcon,
  CheckCircleIcon,
  TicketIcon,
  XIcon,
} from "@/components/ui/icons";
import { cn } from "@/lib/utils";

export type NotificationVariant =
  | "info"
  | "success"
  | "warning"
  | "error"
  | "new_order"
  | "order_ready";

export interface AppNotification {
  id: string;
  dedupeKey: string;
  variant: NotificationVariant;
  title: string;
  message: string;
  actionLabel?: string;
  actionHref?: string;
  createdAt: string;
}

const VARIANT_STYLES: Record<
  NotificationVariant,
  { container: string; iconWrap: string; button: string }
> = {
  order_ready: {
    container: "border-emerald-300 bg-emerald-50 text-emerald-950 shadow-md ring-1 ring-emerald-400/40",
    iconWrap: "bg-emerald-600 text-white",
    button: "bg-emerald-700 text-white hover:bg-emerald-800",
  },
  new_order: {
    container: "border-blue-300 bg-blue-50 text-blue-950 shadow-md ring-1 ring-blue-400/30",
    iconWrap: "bg-blue-600 text-white",
    button: "bg-blue-700 text-white hover:bg-blue-800",
  },
  success: {
    container: "border-emerald-200 bg-emerald-50 text-emerald-900 shadow-sm",
    iconWrap: "bg-emerald-100 text-emerald-700",
    button: "bg-emerald-700 text-white hover:bg-emerald-800",
  },
  info: {
    container: "border-sky-200 bg-sky-50 text-sky-900 shadow-sm",
    iconWrap: "bg-sky-100 text-sky-700",
    button: "bg-sky-700 text-white hover:bg-sky-800",
  },
  warning: {
    container: "border-amber-200 bg-amber-50 text-amber-900 shadow-sm",
    iconWrap: "bg-amber-100 text-amber-700",
    button: "bg-amber-700 text-white hover:bg-amber-800",
  },
  error: {
    container: "border-red-200 bg-red-50 text-red-900 shadow-sm",
    iconWrap: "bg-red-100 text-red-700",
    button: "bg-red-700 text-white hover:bg-red-800",
  },
};

function renderIcon(variant: NotificationVariant) {
  switch (variant) {
    case "order_ready":
    case "success":
      return <CheckCircleIcon className="h-4 w-4" />;
    case "new_order":
      return <TicketIcon className="h-4 w-4" />;
    case "warning":
    case "error":
      return <AlertTriangleIcon className="h-4 w-4" />;
    default:
      return <BellIcon className="h-4 w-4" />;
  }
}

export function NotificationCenter({
  notifications,
  onDismiss,
  onActionClick,
  className,
}: {
  notifications: AppNotification[];
  onDismiss: (id: string) => void;
  onActionClick?: (notification: AppNotification) => void;
  className?: string;
}) {
  if (notifications.length === 0) return null;

  // Prioritize order_ready & new_order notifications at the top
  const sorted = [...notifications]
    .sort((a, b) => {
      const rank = (v: NotificationVariant) =>
        v === "order_ready" ? 0 : v === "new_order" ? 1 : v === "error" ? 2 : 3;
      const diff = rank(a.variant) - rank(b.variant);
      if (diff !== 0) return diff;
      return b.createdAt.localeCompare(a.createdAt);
    })
    .slice(0, 3);

  return (
    <div
      aria-label="Live notifications"
      className={cn("space-y-2.5", className)}
    >
      {sorted.map((item) => {
        const style = VARIANT_STYLES[item.variant];
        const assertive =
          item.variant === "order_ready" ||
          item.variant === "new_order" ||
          item.variant === "error";

        return (
          <div
            key={item.id}
            role={assertive ? "alert" : "status"}
            aria-live={assertive ? "assertive" : "polite"}
            className={cn(
              "flex items-start justify-between gap-3 rounded-2xl border p-3.5",
              style.container
            )}
          >
            <div className="flex min-w-0 items-start gap-3">
              <div
                className={cn(
                  "flex h-8 w-8 shrink-0 items-center justify-center rounded-xl",
                  style.iconWrap
                )}
              >
                {renderIcon(item.variant)}
              </div>

              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold leading-snug">{item.title}</p>
                <p className="mt-0.5 text-xs leading-relaxed opacity-90">
                  {item.message}
                </p>

                {item.actionLabel && item.actionHref ? (
                  <div className="mt-2">
                    <Link
                      href={item.actionHref}
                      onClick={() => {
                        onActionClick?.(item);
                        onDismiss(item.id);
                      }}
                      className={cn(
                        "inline-flex min-h-[34px] items-center rounded-lg px-3 py-1 text-xs font-semibold transition-colors",
                        style.button
                      )}
                    >
                      {item.actionLabel}
                    </Link>
                  </div>
                ) : null}
              </div>
            </div>

            <button
              type="button"
              onClick={() => onDismiss(item.id)}
              aria-label={`Dismiss notification: ${item.title}`}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg opacity-70 transition-opacity hover:bg-black/5 hover:opacity-100"
            >
              <XIcon className="h-4 w-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
