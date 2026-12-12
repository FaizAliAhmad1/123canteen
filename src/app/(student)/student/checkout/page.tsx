import type { Metadata } from "next";
import { StudentCheckoutClient } from "@/components/student/student-checkout-client";
import { SectionHeader } from "@/components/ui/section-header";
import { requireStudentContext } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Checkout",
};

export default async function StudentCheckoutPage() {
  const { profile, college } = await requireStudentContext();

  return (
    <div className="space-y-4">
      <SectionHeader
        title="Checkout"
        description="Confirm your pickup window and review your Pay at Pickup summary."
      />
      <StudentCheckoutClient
        studentName={profile.full_name}
        collegeName={college?.name ?? "Verified College"}
      />
    </div>
  );
}
