import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthShell } from "@/components/auth/auth-shell";
import { ForgotPasswordForm } from "@/components/auth/forgot-password-form";
import { resolveRoleDestination } from "@/lib/auth/redirects";
import { getAuthContext } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Forgot Password",
};

export default async function ForgotPasswordPage() {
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
      title="Reset your password"
      description="Enter your registered email address and we will send you a password reset link."
    >
      <ForgotPasswordForm />
    </AuthShell>
  );
}
