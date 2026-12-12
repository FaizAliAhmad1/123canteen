import type { Metadata } from "next";
import Link from "next/link";
import { AuthShell } from "@/components/auth/auth-shell";
import { LoginForm } from "@/components/auth/login-form";
import { Badge } from "@/components/ui/badge";
import { MonitorIcon } from "@/components/ui/icons";
import { redirectIfAuthenticated } from "@/lib/auth/auth-pages";
import { sanitizeRedirectPath } from "@/lib/auth/redirects";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Canteen Admin Sign In",
};

export default async function CanteenLoginPage({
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
        <Badge tone="neutral">
          <MonitorIcon className="h-3.5 w-3.5" />
          Canteen Admin Portal
        </Badge>
      }
      title="Canteen Admin Sign In"
      description="Sign in to manage your college canteen menu, incoming orders, and counter pickup tokens."
      footer={
        <span>
          Are you a student?{" "}
          <Link
            href="/login/student"
            className="font-semibold text-stone-800 underline decoration-stone-300 underline-offset-4 hover:text-brand-700"
          >
            Go to Student Sign In
          </Link>
        </span>
      }
    >
      <LoginForm
        portal="canteen"
        redirectTo={safeRedirect || undefined}
        initialError={params.error}
      />
    </AuthShell>
  );
}
