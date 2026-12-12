import type { ReactNode } from "react";
import { CanteenShell } from "@/components/layout/canteen-shell";
import { requireCanteenAdminContext } from "@/lib/auth/session";
import { getCanteenTopbarStatus } from "@/lib/canteen/context";

export const dynamic = "force-dynamic";

export default async function CanteenGroupLayout({
  children,
}: {
  children: ReactNode;
}) {
  const { profile, college, activeCanteens, selectedCanteen } =
    await requireCanteenAdminContext();
  const { effectiveAcceptingOrders } = await getCanteenTopbarStatus(selectedCanteen);

  return (
    <CanteenShell
      staffId={profile.id}
      staffName={profile.full_name}
      staffEmail={profile.email}
      collegeName={college?.name ?? "Assigned College"}
      activeCanteens={activeCanteens}
      selectedCanteenId={selectedCanteen.id}
      effectiveAcceptingOrders={effectiveAcceptingOrders}
    >
      {children}
    </CanteenShell>
  );
}
