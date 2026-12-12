import type { Metadata } from "next";
import { LogoutButton } from "@/components/auth/logout-button";
import { ProfileManager } from "@/components/profile/profile-manager";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { SectionHeader } from "@/components/ui/section-header";
import { requireStudentContext } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Student Profile",
};

export default async function StudentProfilePage() {
  const { profile, college } = await requireStudentContext();

  return (
    <div className="space-y-5">
      <SectionHeader
        title="My Profile"
        description="View your college details and manage your account."
      />
      <ProfileManager
        userId={profile.id}
        initialFullName={profile.full_name}
        email={profile.email}
        role={profile.role}
        collegeName={college?.name ?? "Assigned College"}
      />
      <Card>
        <CardHeader className="pb-2">
          <CardTitle>Session</CardTitle>
          <CardDescription>Sign out of CampusBite on this device.</CardDescription>
        </CardHeader>
        <CardContent>
          <LogoutButton
            variant="outline"
            className="min-h-[44px] w-full"
            redirectTo="/login/student"
          />
        </CardContent>
      </Card>
    </div>
  );
}
