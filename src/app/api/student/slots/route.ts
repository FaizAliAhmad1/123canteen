import { type NextRequest } from "next/server";
import { noStoreJson } from "@/lib/canteen/api-auth";
import { requireStudentApiAuth } from "@/lib/canteen/student-api-auth";
import type { PickupSlotsPayload } from "@/types/student";

export const dynamic = "force-dynamic";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(request: NextRequest) {
  const requestedCanteenId = request.nextUrl.searchParams.get("canteenId")?.trim() ?? null;
  if (requestedCanteenId !== null && requestedCanteenId !== "" && !UUID_REGEX.test(requestedCanteenId)) {
    const preAuth = await requireStudentApiAuth();
    if (!preAuth.ok) return preAuth.response;
    return noStoreJson({ error: "Invalid canteen ID." }, 400);
  }

  const auth = await requireStudentApiAuth({
    requestedCanteenId,
    requireSelectedCanteen: true,
  });
  if (!auth.ok) return auth.response;

  const { data, error } = await auth.supabase.rpc("get_student_pickup_slots", {
    p_canteen_id: auth.selectedCanteen!.id,
  });

  if (error || !data) {
    return noStoreJson(
      { error: error?.message ?? "Unable to load pickup time slots." },
      error?.code === "42501" ? 403 : 500
    );
  }

  const slotsPayload = data as unknown as PickupSlotsPayload;
  return noStoreJson({
    canteen: auth.selectedCanteen,
    ...slotsPayload,
    fetchedAt: new Date().toISOString(),
  });
}
