import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { getAuthContext, type CanteenSummary } from "@/lib/auth/session";
import {
  resolveSelectedCanteen,
  SELECTED_CANTEEN_COOKIE,
} from "@/lib/canteen/context";
import { createClient } from "@/lib/supabase/server";

export function noStoreJson(data: unknown, status = 200): NextResponse {
  return NextResponse.json(data, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
}

export async function requireCanteenApiAuth(
  requestedCanteenId?: string | null
): Promise<
  | {
      ok: true;
      supabase: Awaited<ReturnType<typeof createClient>>;
      selectedCanteen: CanteenSummary;
    }
  | { ok: false; response: NextResponse }
> {
  const ctx = await getAuthContext();

  if (ctx.status === "unauthenticated" || !ctx.user) {
    return {
      ok: false,
      response: noStoreJson({ error: "Authentication required." }, 401),
    };
  }

  if (
    ctx.status !== "ready" ||
    ctx.profile?.role !== "canteen_admin" ||
    ctx.activeCanteens.length === 0
  ) {
    return {
      ok: false,
      response: noStoreJson(
        { error: "You are not authorized to manage canteen menus." },
        403
      ),
    };
  }

  const cookieStore = await cookies();
  const cookieCanteenId = cookieStore.get(SELECTED_CANTEEN_COOKIE)?.value;

  const { authorized, selectedCanteen } = resolveSelectedCanteen(
    ctx.activeCanteens,
    requestedCanteenId,
    cookieCanteenId
  );

  if (!authorized || !selectedCanteen) {
    return {
      ok: false,
      response: noStoreJson(
        { error: "You are not authorized to access the requested canteen." },
        403
      ),
    };
  }

  const supabase = await createClient();
  return { ok: true, supabase, selectedCanteen };
}
