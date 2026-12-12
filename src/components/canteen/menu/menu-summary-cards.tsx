import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import type { MenuSummaryStats } from "@/types/menu";

export function MenuSummaryCards({
  summary,
  isLoading,
}: {
  summary: MenuSummaryStats | null;
  isLoading: boolean;
}) {
  if (isLoading && !summary) {
    return (
      <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-5">
        {Array.from({ length: 5 }).map((_, i) => (
          <Card key={i}>
            <CardHeader className="pb-2">
              <Skeleton className="h-4 w-28" />
              <Skeleton className="mt-2 h-8 w-16" />
            </CardHeader>
            <CardContent className="pt-0">
              <Skeleton className="h-3.5 w-32" />
            </CardContent>
          </Card>
        ))}
      </div>
    );
  }

  if (!summary) return null;

  const cards = [
    {
      label: "Active Food Items",
      value: summary.total_active_items,
      hint: `${summary.archived_items} archived`,
    },
    {
      label: "Available Now",
      value: summary.available_items,
      hint: "Orderable by students",
      tone: summary.available_items > 0 ? "success" : "warning",
    },
    {
      label: "Manually Unavailable",
      value: summary.manually_unavailable_items,
      hint: "Paused via availability toggle",
      tone: summary.manually_unavailable_items > 0 ? "warning" : undefined,
    },
    {
      label: "Out of Stock",
      value: summary.out_of_stock_items,
      hint: "Zero units remaining",
      tone: summary.out_of_stock_items > 0 ? "danger" : undefined,
    },
    {
      label: "Active Categories",
      value: summary.active_categories,
      hint: `Out of ${summary.total_categories} categories`,
    },
  ];

  return (
    <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-5">
      {cards.map((card) => (
        <Card
          key={card.label}
          className={
            card.tone === "success"
              ? "border-emerald-200 bg-emerald-50/30"
              : card.tone === "warning"
                ? "border-amber-200 bg-amber-50/30"
                : card.tone === "danger"
                  ? "border-red-200 bg-red-50/30"
                  : undefined
          }
        >
          <CardHeader className="pb-1.5">
            <CardDescription className="text-xs font-medium uppercase tracking-wide text-stone-500">
              {card.label}
            </CardDescription>
            <CardTitle className="font-mono text-2xl font-bold text-stone-900">
              {card.value}
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-0">
            <p className="text-xs text-stone-600">{card.hint}</p>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
