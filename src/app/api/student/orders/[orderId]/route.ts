import { type NextRequest } from "next/server";
import { noStoreJson } from "@/lib/canteen/api-auth";
import { requireStudentApiAuth } from "@/lib/canteen/student-api-auth";
import type { StudentOrderRich } from "@/types/student";

export const dynamic = "force-dynamic";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ orderId: string }> }
) {
  const auth = await requireStudentApiAuth();
  if (!auth.ok) return auth.response;

  const { orderId } = await context.params;
  if (!UUID_REGEX.test(orderId)) {
    return noStoreJson({ error: "Invalid order ID." }, 400);
  }

  const { data, error } = await auth.supabase.rpc("get_student_order_detail", {
    p_order_id: orderId,
  });

  if (error) {
    return noStoreJson(
      { error: "Unable to load order details." },
      error.code === "42501" ? 403 : 500
    );
  }

  if (!data) {
    return noStoreJson({ error: "Order not found." }, 404);
  }

  const order = data as unknown as StudentOrderRich;
  return noStoreJson({
    order,
    items: order.items ?? [],
    fetchedAt: new Date().toISOString(),
  });
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ orderId: string }> }
) {
  const auth = await requireStudentApiAuth();
  if (!auth.ok) return auth.response;

  const { orderId } = await context.params;
  if (!UUID_REGEX.test(orderId)) {
    return noStoreJson({ error: "Invalid order ID." }, 400);
  }

  let body: {
    action?: unknown;
    reason?: unknown;
  } = {};

  try {
    body = (await request.json()) as typeof body;
  } catch {
    return noStoreJson({ error: "Invalid JSON payload." }, 400);
  }

  if (body.action !== "cancel") {
    return noStoreJson(
      { error: "Only order cancellation is allowed for students." },
      400
    );
  }

  const cleanReason =
    typeof body.reason === "string" ? body.reason.trim().slice(0, 300) : "";

  const { data: cancelled, error } = await auth.supabase.rpc(
    "update_order_status",
    {
      p_order_id: orderId,
      p_new_status: "cancelled",
      p_reason: cleanReason || "Cancelled by student",
      p_expected_current_status: "placed",
    }
  );

  if (error || !cancelled) {
    const code = error?.code ?? "";
    const msg = error?.message ?? "Unable to cancel order.";
    if (code === "40001") {
      return noStoreJson(
        {
          error:
            "This order was already accepted or updated by the canteen and can no longer be cancelled.",
          conflict: true,
          errorCode: "already_accepted",
        },
        409
      );
    }
    if (code === "42501") {
      return noStoreJson(
        {
          error: msg,
          errorCode: "unauthorized",
        },
        403
      );
    }
    if (code === "P0002") {
      return noStoreJson({ error: "Order not found.", errorCode: "not_found" }, 404);
    }
    if (code === "P0001") {
      return noStoreJson(
        { error: msg, conflict: true, errorCode: "cannot_cancel" },
        409
      );
    }
    return noStoreJson({ error: msg }, 500);
  }

  const { data: detail } = await auth.supabase.rpc("get_student_order_detail", {
    p_order_id: orderId,
  });

  return noStoreJson({
    order: (detail as unknown as StudentOrderRich | null) ?? cancelled,
  });
}
