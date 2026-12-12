import type { Metadata } from "next";
import { CanteenOrdersClient } from "@/components/canteen/orders/canteen-orders-client";
import { requireCanteenAdminContext } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Canteen Orders",
};

export default async function CanteenOrdersPage({
  searchParams,
}: {
  searchParams: Promise<{ canteenId?: string; focus?: string }>;
}) {
  const params = await searchParams;
  const { selectedCanteen } = await requireCanteenAdminContext(params.canteenId);

  return (
    <CanteenOrdersClient
      canteenId={selectedCanteen.id}
      canteenName={selectedCanteen.name}
      focusOrderId={params.focus ?? null}
    />
  );
}
