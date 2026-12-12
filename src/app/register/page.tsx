import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthShell } from "@/components/auth/auth-shell";
import { RegisterForm } from "@/components/auth/register-form";
import { resolveRoleDestination } from "@/lib/auth/redirects";
import { getAuthContext } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Create Account",
};

export default async function RegisterPage() {
  const ctx = await getAuthContext();
  if (ctx.status === "needs_onboarding") {
    redirect("/onboarding");
  }
  if (ctx.status === "no_canteen_assignment") {
    redirect("/unauthorized?reason=no_canteen");
  }
  if (ctx.status === "ready" && ctx.profile) {
    redirect(
      resolveRoleDestination(ctx.profile.role, null, ctx.activeCanteens.length > 0)
    );
  }

  return (
    <AuthShell
      title="Create Your Account"
      description="Sign up as a student with your campus joining code or register your college canteen."
    >
      <RegisterForm />
    </AuthShell>
  );
}
