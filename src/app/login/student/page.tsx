import type { Metadata } from "next";
import Link from "next/link";
import { AuthShell } from "@/components/auth/auth-shell";
import { LoginForm } from "@/components/auth/login-form";
import { Badge } from "@/components/ui/badge";
import { SmartphoneIcon } from "@/components/ui/icons";
import { redirectIfAuthenticated } from "@/lib/auth/auth-pages";
import { sanitizeRedirectPath } from "@/lib/auth/redirects";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Student Sign In",
};

export default async function StudentLoginPage({
  searchParams,
}: {
  searchParams: Promise<{ redirectTo?: string; error?: string }>;
}) {
  const params = await searchParams;
  const safeRedirect = sanitizeRedirectPath(params.redirectTo, "");

  await redirectIfAuthenticated(safeRedirect || null);

  return (
    <AuthShell
      badge={
        <Badge tone="brand">
          <SmartphoneIcon className="h-3.5 w-3.5" />
          Student Portal
        </Badge>
      }
      title="Student Sign In"
      description="Sign in with your student email and password to browse menus and pre-order meals."
      footer={
        <span>
          Are you a canteen admin?{" "}
          <Link
            href="/login/canteen"
            className="font-semibold text-stone-800 underline decoration-stone-300 underline-offset-4 hover:text-brand-700"
          >
            Go to Canteen Admin Sign In
          </Link>
        </span>
      }
    >
      <LoginForm
        portal="student"
        redirectTo={safeRedirect || undefined}
        initialError={params.error}
      />
    </AuthShell>
  );
}
