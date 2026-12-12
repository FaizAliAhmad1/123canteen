import type { Metadata } from "next";
import { CanteenDashboardClient } from "@/components/canteen/canteen-dashboard-client";
import { requireCanteenAdminContext } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Canteen Dashboard",
};

export default async function CanteenDashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ canteenId?: string }>;
}) {
  const params = await searchParams;
  const { selectedCanteen } = await requireCanteenAdminContext(params.canteenId);

  return (
    <CanteenDashboardClient
      canteenId={selectedCanteen.id}
      canteenName={selectedCanteen.name}
    />
  );
}
