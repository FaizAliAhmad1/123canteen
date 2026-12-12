import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthShell } from "@/components/auth/auth-shell";
import { PortalSelector } from "@/components/auth/portal-selector";
import { redirectIfAuthenticated } from "@/lib/auth/auth-pages";
import { resolveLoginPathForPath, sanitizeRedirectPath } from "@/lib/auth/redirects";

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

  await redirectIfAuthenticated(safeRedirect || null);

  if (safeRedirect) {
    const portalLogin = resolveLoginPathForPath(safeRedirect);
    if (portalLogin !== "/login") {
      const nextParams = new URLSearchParams({ redirectTo: safeRedirect });
      if (params.error) nextParams.set("error", params.error);
      redirect(`${portalLogin}?${nextParams.toString()}`);
    }
  }

  return (
    <AuthShell
      title="Choose Sign In Portal"
      description="Student and Canteen Admin portals have separate sign-in pages."
    >
      <PortalSelector mode="login" />
    </AuthShell>
  );
}
