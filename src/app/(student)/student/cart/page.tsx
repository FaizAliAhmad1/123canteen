import type { Metadata } from "next";
import { StudentCartClient } from "@/components/student/student-cart-client";
import { SectionHeader } from "@/components/ui/section-header";
import { requireStudentContext } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Cart",
};

export default async function StudentCartPage() {
  await requireStudentContext();

  return (
    <div className="space-y-4">
      <SectionHeader
        title="Your Cart"
        description="Review items, confirm prices, and proceed to select your pickup window."
      />
      <StudentCartClient />
    </div>
  );
}
