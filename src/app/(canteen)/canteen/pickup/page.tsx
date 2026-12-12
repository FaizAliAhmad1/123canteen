import type { Metadata } from "next";
import { CanteenPickupClient } from "@/components/canteen/pickup/canteen-pickup-client";
import { requireCanteenAdminContext } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Pickup Counter",
};

export default async function CanteenPickupPage({
  searchParams,
}: {
  searchParams: Promise<{ canteenId?: string; token?: string }>;
}) {
  const params = await searchParams;
  const { selectedCanteen } = await requireCanteenAdminContext(params.canteenId);

  return (
    <CanteenPickupClient
      canteenId={selectedCanteen.id}
      canteenName={selectedCanteen.name}
      initialToken={params.token ?? null}
    />
  );
}
