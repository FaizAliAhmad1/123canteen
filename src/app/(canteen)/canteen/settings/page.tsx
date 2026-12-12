import type { Metadata } from "next";
import { CanteenSettingsClient } from "@/components/canteen/settings/canteen-settings-client";
import { requireCanteenAdminContext } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Canteen Settings",
};

export default async function CanteenSettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ canteenId?: string }>;
}) {
  const params = await searchParams;
  const { selectedCanteen } = await requireCanteenAdminContext(params.canteenId);

  return (
    <CanteenSettingsClient
      canteenId={selectedCanteen.id}
      canteenName={selectedCanteen.name}
    />
  );
}
