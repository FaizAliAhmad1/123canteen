import type { Metadata } from "next";
import { CanteenMenuClient } from "@/components/canteen/menu/canteen-menu-client";
import { requireCanteenAdminContext } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Menu Management",
};

export default async function CanteenMenuPage({
  searchParams,
}: {
  searchParams: Promise<{ canteenId?: string }>;
}) {
  const params = await searchParams;
  const { selectedCanteen } = await requireCanteenAdminContext(params.canteenId);

  return (
    <CanteenMenuClient
      canteenId={selectedCanteen.id}
      canteenName={selectedCanteen.name}
    />
  );
}
