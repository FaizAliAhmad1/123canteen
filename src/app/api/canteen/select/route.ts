import { NextResponse, type NextRequest } from "next/server";
import { getAuthContext } from "@/lib/auth/session";
import { SELECTED_CANTEEN_COOKIE } from "@/lib/canteen/context";

export async function POST(request: NextRequest) {
  const ctx = await getAuthContext();

  if (ctx.status === "unauthenticated" || !ctx.user) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  if (ctx.profile?.role !== "canteen_admin" || ctx.activeCanteens.length === 0) {
    return NextResponse.json({ error: "Unauthorized canteen access." }, { status: 403 });
  }

  let body: { canteenId?: unknown } = {};
  try {
    body = (await request.json()) as { canteenId?: unknown };
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  const canteenId = typeof body.canteenId === "string" ? body.canteenId.trim() : "";
  const matched = ctx.activeCanteens.find((c) => c.id === canteenId);

  if (!matched) {
    return NextResponse.json(
      { error: "You are not authorized to manage that canteen." },
      { status: 403 }
    );
  }

  const response = NextResponse.json({ ok: true, canteenId: matched.id });
  response.headers.set("Cache-Control", "private, no-store");
  response.cookies.set(SELECTED_CANTEEN_COOKIE, matched.id, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });

  return response;
}
