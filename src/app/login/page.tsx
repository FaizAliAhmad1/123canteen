import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthShell } from "@/components/auth/auth-shell";
import { LoginForm } from "@/components/auth/login-form";
import { resolveRoleDestination, sanitizeRedirectPath } from "@/lib/auth/redirects";
import { getAuthContext } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Sign In",
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ redirectTo?: string; error?: string }>;
}) {
  const params = await searchParams;
  const safeRedirect = sanitizeRedirectPath(params.redirectTo, "");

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
        safeRedirect,
        ctx.activeCanteens.length > 0
      )
    );
  }

  return (
    <AuthShell
      title="Sign in to CampusBite"
      description="Use your email and password to access your student or canteen staff account."
    >
      <LoginForm redirectTo={safeRedirect || undefined} initialError={params.error} />
    </AuthShell>
  );
}
