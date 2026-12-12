import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthShell } from "@/components/auth/auth-shell";
import { LogoutButton } from "@/components/auth/logout-button";
import { OnboardingForm } from "@/components/auth/onboarding-form";
import { Badge } from "@/components/ui/badge";
import { MonitorIcon, SmartphoneIcon } from "@/components/ui/icons";
import { parseAuthPortal, resolveRoleDestination } from "@/lib/auth/redirects";
import { getAuthContext } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Complete College Onboarding",
};

export default async function OnboardingPage() {
  const ctx = await getAuthContext();

  if (ctx.status === "unauthenticated" || !ctx.user) {
    redirect("/login");
  }

  if (ctx.status === "no_canteen_assignment") {
    redirect("/unauthorized?reason=no_canteen");
  }

  if (ctx.status === "ready" && ctx.profile) {
    redirect(
      resolveRoleDestination(ctx.profile.role, null, ctx.activeCanteens.length > 0)
    );
  }

  const metaName =
    typeof ctx.user.user_metadata?.full_name === "string"
      ? ctx.user.user_metadata.full_name
      : "";
  const lockedAccountType = parseAuthPortal(
    typeof ctx.user.user_metadata?.account_type === "string"
      ? ctx.user.user_metadata.account_type
      : null
  );
  const metaAccountType = lockedAccountType ?? "student";
  const metaCollegeName =
    typeof ctx.user.user_metadata?.college_name === "string"
      ? ctx.user.user_metadata.college_name
      : "";
  const metaCanteenName =
    typeof ctx.user.user_metadata?.canteen_name === "string"
      ? ctx.user.user_metadata.canteen_name
      : "";

  const isCanteen = metaAccountType === "canteen";
  const logoutRedirect = lockedAccountType
    ? `/login/${lockedAccountType}`
    : "/login";

  return (
    <AuthShell
      badge={
        lockedAccountType ? (
          <Badge tone={isCanteen ? "neutral" : "brand"}>
            {isCanteen ? (
              <MonitorIcon className="h-3.5 w-3.5" />
            ) : (
              <SmartphoneIcon className="h-3.5 w-3.5" />
            )}
            {isCanteen ? "Canteen Admin Onboarding" : "Student Onboarding"}
          </Badge>
        ) : undefined
      }
      title={
        lockedAccountType === "canteen"
          ? "Complete Canteen Setup"
          : lockedAccountType === "student"
            ? "Complete Student Onboarding"
            : "Complete College Onboarding"
      }
      description={
        isCanteen
          ? "Confirm your college and canteen details to unlock your canteen dashboard."
          : "Verify your college joining code to unlock your student dashboard."
      }
      topAction={<LogoutButton label="Sign Out" redirectTo={logoutRedirect} />}
    >
      <OnboardingForm
        email={ctx.user.email ?? ""}
        initialFullName={metaName}
        initialAccountType={metaAccountType}
        lockedAccountType={lockedAccountType ?? undefined}
        initialCollegeName={metaCollegeName}
        initialCanteenName={metaCanteenName}
      />
    </AuthShell>
  );
}
