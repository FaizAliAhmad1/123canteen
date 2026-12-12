import type { Metadata } from "next";
import { StudentOrdersClient } from "@/components/student/student-orders-client";
import { requireStudentContext } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "My Orders",
};

export default async function StudentOrdersPage() {
  await requireStudentContext();

  return <StudentOrdersClient />;
}
