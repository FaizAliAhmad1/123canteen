import type { Metadata } from "next";
import { AuthShell } from "@/components/auth/auth-shell";
import { LogoutButton } from "@/components/auth/logout-button";
import { Alert } from "@/components/ui/alert";
import { LinkButton } from "@/components/ui/button";
import { getAuthContext } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Access Denied",
};

export default async function UnauthorizedPage({
  searchParams,
}: {
  searchParams: Promise<{ reason?: string }>;
}) {
  const params = await searchParams;
  const ctx = await getAuthContext();
  const isNoCanteen =
    params.reason === "no_canteen" || ctx.status === "no_canteen_assignment";
  const isUnauthorizedCanteen = params.reason === "unauthorized_canteen";
  const logoutRedirect =
    isNoCanteen || ctx.profile?.role === "canteen_admin"
      ? "/login/canteen"
      : ctx.profile?.role === "student"
        ? "/login/student"
        : "/login";

  return (
    <AuthShell
      title="Access Restricted"
      description="Your account does not have permission to view that workspace."
      topAction={
        ctx.user ? <LogoutButton label="Sign Out" redirectTo={logoutRedirect} /> : undefined
      }
    >
      <Alert tone="warning">
        {isNoCanteen
          ? "Your canteen admin account does not currently have an active canteen assignment. Please contact the platform administrator to assign your canteen."
          : isUnauthorizedCanteen
            ? "You are not authorized to access the selected canteen."
            : "You do not have permission to access the requested page."}
      </Alert>
      <div className="flex flex-col gap-2">
        {ctx.user ? (
          <LogoutButton
            variant="secondary"
            className="w-full"
            redirectTo={logoutRedirect}
          />
        ) : null}
        <LinkButton href="/" variant="outline" className="w-full">
          Return to Home
        </LinkButton>
      </div>
    </AuthShell>
  );
}
