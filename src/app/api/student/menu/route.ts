import { type NextRequest } from "next/server";
import { noStoreJson } from "@/lib/canteen/api-auth";
import {
  requireStudentApiAuth,
  signMenuImageUrls,
} from "@/lib/canteen/student-api-auth";
import type { StudentCanteenMenuPayload } from "@/types/student";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const requestedCanteenId = request.nextUrl.searchParams.get("canteenId");

  const auth = await requireStudentApiAuth({ requestedCanteenId });
  if (!auth.ok) return auth.response;

  if (!auth.selectedCanteen) {
    return noStoreJson({
      menu: null,
      noActiveCanteen: true,
      fetchedAt: new Date().toISOString(),
    });
  }

  const { data, error } = await auth.supabase.rpc("get_student_canteen_menu", {
    p_canteen_id: auth.selectedCanteen.id,
  });

  if (error || !data) {
    return noStoreJson(
      { error: "Unable to load canteen menu from Supabase." },
      error?.code === "42501" ? 403 : 500
    );
  }

  const menu = data as unknown as StudentCanteenMenuPayload;
  menu.items = await signMenuImageUrls(auth.supabase, menu.items);

  return noStoreJson({
    menu,
    noActiveCanteen: false,
    fetchedAt: new Date().toISOString(),
  });
}
