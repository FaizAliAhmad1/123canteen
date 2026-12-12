import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ChefHatIcon } from "@/components/ui/icons";
import type { KitchenPreparationItemSummary } from "@/types/canteen";

interface KitchenPrepSummaryCardProps {
  items: KitchenPreparationItemSummary[];
  filteredSlotLabel?: string | null;
}

export function KitchenPrepSummaryCard({
  items,
  filteredSlotLabel,
}: KitchenPrepSummaryCardProps) {
  const totalUnitsRemaining = items.reduce(
    (sum, item) => sum + item.total_remaining_qty,
    0
  );

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ChefHatIcon className="h-5 w-5 text-brand-600" />
            <div>
              <CardTitle>Kitchen Preparation Summary</CardTitle>
              <p className="mt-0.5 text-xs text-stone-500">
                Aggregated quantities from Accepted and Preparing orders
                {filteredSlotLabel ? ` · Slot: ${filteredSlotLabel}` : " · All active slots"}
              </p>
            </div>
          </div>
          <Badge tone={totalUnitsRemaining > 0 ? "brand" : "neutral"}>
            {totalUnitsRemaining} {totalUnitsRemaining === 1 ? "portion" : "portions"} remaining
          </Badge>
        </div>
      </CardHeader>

      <CardContent>
        {items.length === 0 ? (
          <p className="rounded-xl border border-stone-200 bg-stone-50 px-3.5 py-3 text-xs text-stone-600">
            No items queued for kitchen preparation right now.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-stone-200 text-xs font-semibold uppercase tracking-wide text-stone-500">
                  <th className="py-2 pr-4">Food Item</th>
                  <th className="py-2 pr-4 text-right">Accepted</th>
                  <th className="py-2 pr-4 text-right">Preparing</th>
                  <th className="py-2 text-right">Total Remaining</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {items.map((row) => (
                  <tr key={`${row.menu_item_id ?? "legacy"}-${row.item_name}`}>
                    <td className="py-2.5 pr-4 font-medium text-stone-900">
                      {row.item_name}
                    </td>
                    <td className="py-2.5 pr-4 text-right font-mono text-purple-700">
                      {row.accepted_qty}
                    </td>
                    <td className="py-2.5 pr-4 text-right font-mono text-orange-700">
                      {row.preparing_qty}
                    </td>
                    <td className="py-2.5 text-right font-mono font-bold text-stone-900">
                      {row.total_remaining_qty}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
