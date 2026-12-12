import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthShell } from "@/components/auth/auth-shell";
import { LogoutButton } from "@/components/auth/logout-button";
import { OnboardingForm } from "@/components/auth/onboarding-form";
import { resolveRoleDestination } from "@/lib/auth/redirects";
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
  const metaAccountType =
    ctx.user.user_metadata?.account_type === "canteen" ? "canteen" : "student";
  const metaCollegeName =
    typeof ctx.user.user_metadata?.college_name === "string"
      ? ctx.user.user_metadata.college_name
      : "";
  const metaCanteenName =
    typeof ctx.user.user_metadata?.canteen_name === "string"
      ? ctx.user.user_metadata.canteen_name
      : "";

  return (
    <AuthShell
      title="Complete College Onboarding"
      description={
        metaAccountType === "canteen"
          ? "Confirm your college and canteen details to unlock your canteen dashboard."
          : "Verify your college joining code to unlock your student dashboard."
      }
      topAction={<LogoutButton label="Sign Out" />}
    >
      <OnboardingForm
        email={ctx.user.email ?? ""}
        initialFullName={metaName}
        initialAccountType={metaAccountType}
        initialCollegeName={metaCollegeName}
        initialCanteenName={metaCanteenName}
      />
    </AuthShell>
  );
}
