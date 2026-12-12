import type { Metadata } from "next";
import Link from "next/link";
import { AuthShell } from "@/components/auth/auth-shell";
import { RegisterForm } from "@/components/auth/register-form";
import { Badge } from "@/components/ui/badge";
import { MonitorIcon } from "@/components/ui/icons";
import { redirectIfAuthenticated } from "@/lib/auth/auth-pages";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Canteen Admin Sign Up",
};

export default async function CanteenRegisterPage() {
  await redirectIfAuthenticated(null);

  return (
    <AuthShell
      badge={
        <Badge tone="neutral">
          <MonitorIcon className="h-3.5 w-3.5" />
          Canteen Admin Portal
        </Badge>
      }
      title="Create Canteen Admin Account"
      description="Register your college canteen and receive a campus joining code for your students."
      footer={
        <span>
          Looking to order food as a student?{" "}
          <Link
            href="/register/student"
            className="font-semibold text-stone-800 underline decoration-stone-300 underline-offset-4 hover:text-brand-700"
          >
            Go to Student Sign Up
          </Link>
        </span>
      }
    >
      <RegisterForm accountType="canteen" />
    </AuthShell>
  );
}
