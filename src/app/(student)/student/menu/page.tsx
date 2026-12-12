import type { Metadata } from "next";
import { StudentMenuClient } from "@/components/student/student-menu-client";
import { requireStudentContext } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Food Menu",
};

export default async function StudentMenuPage({
  searchParams,
}: {
  searchParams: Promise<{ canteenId?: string }>;
}) {
  const params = await searchParams;
  const { selectedCanteen } = await requireStudentContext(params.canteenId);

  return (
    <StudentMenuClient
      selectedCanteenId={selectedCanteen?.id ?? null}
      selectedCanteenName={selectedCanteen?.name ?? null}
    />
  );
}
