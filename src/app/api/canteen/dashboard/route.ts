import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { getAuthContext } from "@/lib/auth/session";
import {
  resolveSelectedCanteen,
  SELECTED_CANTEEN_COOKIE,
} from "@/lib/canteen/context";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const ctx = await getAuthContext();

  if (ctx.status === "unauthenticated" || !ctx.user) {
    return NextResponse.json(
      { error: "Authentication required." },
      { status: 401, headers: { "Cache-Control": "private, no-store" } }
    );
  }

  if (
    ctx.status !== "ready" ||
    ctx.profile?.role !== "canteen_admin" ||
    ctx.activeCanteens.length === 0
  ) {
    return NextResponse.json(
      { error: "You are not authorized to access canteen dashboard data." },
      { status: 403, headers: { "Cache-Control": "private, no-store" } }
    );
  }

  const requestedCanteenId = request.nextUrl.searchParams.get("canteenId");
  const cookieStore = await cookies();
  const cookieCanteenId = cookieStore.get(SELECTED_CANTEEN_COOKIE)?.value;

  const { authorized, selectedCanteen } = resolveSelectedCanteen(
    ctx.activeCanteens,
    requestedCanteenId,
    cookieCanteenId
  );

  if (!authorized || !selectedCanteen) {
    return NextResponse.json(
      { error: "You are not authorized to access the requested canteen." },
      { status: 403, headers: { "Cache-Control": "private, no-store" } }
    );
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_canteen_dashboard_summary", {
    p_canteen_id: selectedCanteen.id,
  });

  if (error || !data) {
    return NextResponse.json(
      { error: "Unable to load canteen dashboard metrics from Supabase." },
      { status: 500, headers: { "Cache-Control": "private, no-store" } }
    );
  }

  return NextResponse.json(
    {
      dashboard: data,
      fetchedAt: new Date().toISOString(),
    },
    {
      status: 200,
      headers: { "Cache-Control": "private, no-store" },
    }
  );
}
