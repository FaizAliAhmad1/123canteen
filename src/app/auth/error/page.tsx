import type { Metadata } from "next";
import { AuthShell } from "@/components/auth/auth-shell";
import { Alert } from "@/components/ui/alert";
import { LinkButton } from "@/components/ui/button";

export const metadata: Metadata = {
  title: "Authentication Link Error",
};

export default async function AuthErrorPage({
  searchParams,
}: {
  searchParams: Promise<{ message?: string }>;
}) {
  const params = await searchParams;
  const message =
    params.message ||
    "The authentication link is invalid or has expired. Please try again.";

  return (
    <AuthShell
      title="Verification Link Issue"
      description="We could not complete your verification or recovery request."
    >
      <Alert tone="error">{message}</Alert>
      <div className="flex flex-col gap-2">
        <LinkButton href="/login" className="w-full">
          Go to Sign In
        </LinkButton>
        <LinkButton href="/forgot-password" variant="outline" className="w-full">
          Request Password Reset
        </LinkButton>
      </div>
    </AuthShell>
  );
}
