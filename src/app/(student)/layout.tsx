import type { ReactNode } from "react";
import { StudentShell } from "@/components/layout/student-shell";
import { requireStudentContext } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

export default async function StudentGroupLayout({
  children,
}: {
  children: ReactNode;
}) {
  const { user, college, activeCanteens, selectedCanteen } =
    await requireStudentContext();

  return (
    <StudentShell
      studentId={user.id}
      collegeName={college?.name}
      activeCanteens={activeCanteens}
      selectedCanteenId={selectedCanteen?.id ?? null}
    >
      {children}
    </StudentShell>
  );
}
