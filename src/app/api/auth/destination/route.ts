import { NextResponse, type NextRequest } from "next/server";
import { parseAuthPortal, resolveRoleDestination } from "@/lib/auth/redirects";
import { getAuthContext } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const ctx = await getAuthContext();
  const requested = request.nextUrl.searchParams.get("redirectTo");
  const portal = parseAuthPortal(request.nextUrl.searchParams.get("portal"));

  let destination = portal ? `/login/${portal}` : "/login";
  let mismatch = false;
  let expectedPortal: "student" | "canteen" | null = null;
  let message: string | undefined;
  let loginPath: string | undefined;

  if (ctx.status === "needs_onboarding") {
    const metaAccountType = parseAuthPortal(
      typeof ctx.user?.user_metadata?.account_type === "string"
        ? ctx.user.user_metadata.account_type
        : null
    );

    if (portal && metaAccountType && metaAccountType !== portal) {
      mismatch = true;
      expectedPortal = metaAccountType;
      loginPath = `/login/${metaAccountType}`;
      destination = loginPath;
      message =
        metaAccountType === "canteen"
          ? "This account was registered for Canteen Admin onboarding. Please sign in on the Canteen Admin Sign In page."
          : "This account was registered for Student onboarding. Please sign in on the Student Sign In page.";
    } else {
      destination = "/onboarding";
    }
  } else if (ctx.status === "no_canteen_assignment") {
    if (portal === "student") {
      mismatch = true;
      expectedPortal = "canteen";
      loginPath = "/login/canteen";
      destination = loginPath;
      message =
        "This email belongs to a Canteen Admin account. Please sign in on the Canteen Admin Sign In page.";
    } else {
      destination = "/unauthorized?reason=no_canteen";
    }
  } else if (ctx.status === "ready" && ctx.profile) {
    const actualPortal =
      ctx.profile.role === "canteen_admin" ? "canteen" : "student";

    if (portal && portal !== actualPortal) {
      mismatch = true;
      expectedPortal = actualPortal;
      loginPath = `/login/${actualPortal}`;
      destination = loginPath;
      message =
        actualPortal === "canteen"
          ? "This email belongs to a Canteen Admin account. Please sign in on the Canteen Admin Sign In page."
          : "This email belongs to a Student account. Please sign in on the Student Sign In page.";
    } else {
      destination = resolveRoleDestination(
        ctx.profile.role,
        requested,
        ctx.activeCanteens.length > 0
      );
    }
  }

  const response = NextResponse.json({
    destination,
    status: ctx.status,
    mismatch,
    expectedPortal,
    loginPath,
    message,
  });
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}
