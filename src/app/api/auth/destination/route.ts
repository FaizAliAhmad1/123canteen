import { NextResponse, type NextRequest } from "next/server";
import { resolveRoleDestination } from "@/lib/auth/redirects";
import { getAuthContext } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const ctx = await getAuthContext();
  const requested = request.nextUrl.searchParams.get("redirectTo");

  let destination = "/login";
  if (ctx.status === "needs_onboarding") {
    destination = "/onboarding";
  } else if (ctx.status === "no_canteen_assignment") {
    destination = "/unauthorized?reason=no_canteen";
  } else if (ctx.status === "ready" && ctx.profile) {
    destination = resolveRoleDestination(
      ctx.profile.role,
      requested,
      ctx.activeCanteens.length > 0
    );
  }

  const response = NextResponse.json({
    destination,
    status: ctx.status,
  });
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}
