import { redirect } from "next/navigation";
import { resolveRoleDestination } from "@/lib/auth/redirects";
import { getAuthContext } from "@/lib/auth/session";

export async function redirectIfAuthenticated(
  requestedRedirect?: string | null
): Promise<void> {
  const ctx = await getAuthContext();
  if (ctx.status === "needs_onboarding") {
    redirect("/onboarding");
  }
  if (ctx.status === "no_canteen_assignment") {
    redirect("/unauthorized?reason=no_canteen");
  }
  if (ctx.status === "ready" && ctx.profile) {
    redirect(
      resolveRoleDestination(
        ctx.profile.role,
        requestedRedirect,
        ctx.activeCanteens.length > 0
      )
    );
  }
}
