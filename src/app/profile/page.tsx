import { redirect } from "next/navigation";
import { getAuthContext } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

export default async function ProfileRedirectPage() {
  const ctx = await getAuthContext();

  if (ctx.status === "unauthenticated" || !ctx.user) {
    redirect("/login?redirectTo=%2Fprofile");
  }
  if (ctx.status === "needs_onboarding" || !ctx.profile) {
    redirect("/onboarding");
  }
  if (ctx.status === "no_canteen_assignment") {
    redirect("/unauthorized?reason=no_canteen");
  }
  if (ctx.profile.role === "canteen_admin") {
    redirect("/canteen/profile");
  }
  redirect("/student/profile");
}
