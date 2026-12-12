import type { Metadata } from "next";
import { AuthShell } from "@/components/auth/auth-shell";
import { PortalSelector } from "@/components/auth/portal-selector";
import { redirectIfAuthenticated } from "@/lib/auth/auth-pages";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Create Account",
};

export default async function RegisterPage() {
  await redirectIfAuthenticated(null);

  return (
    <AuthShell
      title="Choose Sign Up Portal"
      description="Select whether you are creating a Student account or a Canteen Admin account."
    >
      <PortalSelector mode="register" />
    </AuthShell>
  );
}
