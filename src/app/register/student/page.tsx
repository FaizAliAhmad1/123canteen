import type { Metadata } from "next";
import Link from "next/link";
import { AuthShell } from "@/components/auth/auth-shell";
import { RegisterForm } from "@/components/auth/register-form";
import { Badge } from "@/components/ui/badge";
import { SmartphoneIcon } from "@/components/ui/icons";
import { redirectIfAuthenticated } from "@/lib/auth/auth-pages";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Student Sign Up",
};

export default async function StudentRegisterPage() {
  await redirectIfAuthenticated(null);

  return (
    <AuthShell
      badge={
        <Badge tone="brand">
          <SmartphoneIcon className="h-3.5 w-3.5" />
          Student Portal
        </Badge>
      }
      title="Create Student Account"
      description="Sign up with your campus joining code to pre-order food from your college canteen."
      footer={
        <span>
          Setting up a college canteen instead?{" "}
          <Link
            href="/register/canteen"
            className="font-semibold text-stone-800 underline decoration-stone-300 underline-offset-4 hover:text-brand-700"
          >
            Go to Canteen Admin Sign Up
          </Link>
        </span>
      }
    >
      <RegisterForm accountType="student" />
    </AuthShell>
  );
}
