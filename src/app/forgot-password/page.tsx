import type { Metadata } from "next";
import { AuthShell } from "@/components/auth/auth-shell";
import { ForgotPasswordForm } from "@/components/auth/forgot-password-form";
import { redirectIfAuthenticated } from "@/lib/auth/auth-pages";
import { parseAuthPortal } from "@/lib/auth/redirects";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Forgot Password",
};

export default async function ForgotPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ portal?: string }>;
}) {
  await redirectIfAuthenticated(null);
  const params = await searchParams;
  const portal = parseAuthPortal(params.portal);

  return (
    <AuthShell
      title="Reset your password"
      description="Enter your registered email address and we will send you a password reset link."
    >
      <ForgotPasswordForm portal={portal ?? undefined} />
    </AuthShell>
  );
}
