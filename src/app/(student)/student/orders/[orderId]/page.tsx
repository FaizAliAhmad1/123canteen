import type { Metadata } from "next";
import { StudentOrderTrackingClient } from "@/components/student/student-order-tracking-client";
import { LinkButton } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { TicketIcon } from "@/components/ui/icons";
import { requireStudentContext } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import type { StudentOrderRich } from "@/types/student";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Order Tracking",
};

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function StudentOrderConfirmationPage({
  params,
}: {
  params: Promise<{ orderId: string }>;
}) {
  await requireStudentContext();
  const { orderId } = await params;

  if (!UUID_REGEX.test(orderId)) {
    return (
      <EmptyState
        icon={<TicketIcon className="h-6 w-6" />}
        title="Order not found"
        description="The requested order reference is invalid."
        action={
          <LinkButton href="/student" variant="primary" size="sm">
            Continue Browsing
          </LinkButton>
        }
      />
    );
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_student_order_detail", {
    p_order_id: orderId,
  });

  if (error || !data) {
    return (
      <EmptyState
        icon={<TicketIcon className="h-6 w-6" />}
        title="Order not found"
        description="We could not find this order under your student account."
        action={
          <LinkButton href="/student" variant="primary" size="sm">
            Continue Browsing
          </LinkButton>
        }
      />
    );
  }

  return (
    <StudentOrderTrackingClient
      initialOrder={data as unknown as StudentOrderRich}
    />
  );
}
