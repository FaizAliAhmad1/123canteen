import type { Metadata } from "next";
import { ProfileManager } from "@/components/profile/profile-manager";
import { SectionHeader } from "@/components/ui/section-header";
import { requireCanteenAdminContext } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Canteen Admin Profile",
};

export default async function CanteenProfilePage() {
  const { profile, college, activeCanteens } = await requireCanteenAdminContext();

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Staff Profile"
        description="View your assigned canteen and manage your account password."
      />
      <ProfileManager
        userId={profile.id}
        initialFullName={profile.full_name}
        email={profile.email}
        role={profile.role}
        collegeName={college?.name ?? "Assigned College"}
        assignedCanteens={activeCanteens.map((c) => c.name)}
      />
    </div>
  );
}
