"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { PasswordField, TextField } from "@/components/ui/input";
import type { AuthPortal } from "@/lib/auth/redirects";
import { createClient } from "@/lib/supabase/client";

interface LoginFormProps {
  portal: AuthPortal;
  redirectTo?: string;
  initialError?: string;
}

export function LoginForm({ portal, redirectTo, initialError }: LoginFormProps) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(initialError ?? null);
  const [mismatchLoginHref, setMismatchLoginHref] = useState<string | null>(null);
  const [needsVerification, setNeedsVerification] = useState(false);
  const [resendStatus, setResendStatus] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isResending, setIsResending] = useState(false);

  const isCanteen = portal === "canteen";
  const registerHref = isCanteen ? "/register/canteen" : "/register/student";

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSubmitting) return;

    setErrorMessage(null);
    setMismatchLoginHref(null);
    setResendStatus(null);
    setNeedsVerification(false);

    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail || !password) {
      setErrorMessage("Please enter both your email address and password.");
      return;
    }

    setIsSubmitting(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.signInWithPassword({
        email: normalizedEmail,
        password,
      });

      if (error) {
        if (error.message.toLowerCase().includes("email not confirmed")) {
          setNeedsVerification(true);
          setErrorMessage(
            "Your email address is not verified yet. Please check your inbox or resend the verification link."
          );
        } else {
          // Generic message avoids revealing whether an email is registered
          setErrorMessage("Invalid email or password.");
        }
        return;
      }

      const params = new URLSearchParams();
      params.set("portal", portal);
      if (redirectTo) {
        params.set("redirectTo", redirectTo);
      }

      const destRes = await fetch(`/api/auth/destination?${params.toString()}`, {
        cache: "no-store",
      });
      const destJson = (await destRes.json()) as {
        destination?: string;
        mismatch?: boolean;
        message?: string;
        loginPath?: string;
      };

      if (destJson.mismatch) {
        await supabase.auth.signOut().catch(() => null);
        await fetch("/api/auth/logout", { method: "POST" }).catch(() => null);
        setMismatchLoginHref(
          destJson.loginPath ?? (isCanteen ? "/login/student" : "/login/canteen")
        );
        setErrorMessage(
          destJson.message ??
            "This account belongs to the other portal. Please use its dedicated sign-in page."
        );
        return;
      }

      const target = destJson.destination ?? "/";
      router.replace(target);
      router.refresh();
    } catch {
      setErrorMessage("Unable to sign in right now. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleResendVerification() {
    if (isResending || !email.trim()) return;
    setIsResending(true);
    setResendStatus(null);

    try {
      const supabase = createClient();
      const origin = window.location.origin;
      const { error } = await supabase.auth.resend({
        type: "signup",
        email: email.trim().toLowerCase(),
        options: {
          emailRedirectTo: `${origin}/auth/callback?next=/onboarding`,
        },
      });

      if (error) {
        setResendStatus(
          "Unable to send verification email right now. Please wait a moment and try again."
        );
      } else {
        setResendStatus(
          "A new verification link has been sent to your email address."
        );
      }
    } finally {
      setIsResending(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4" noValidate>
      {errorMessage ? (
        <Alert tone="error">
          <p>{errorMessage}</p>
          {mismatchLoginHref ? (
            <Link
              href={mismatchLoginHref}
              className="mt-2 inline-block text-xs font-semibold underline underline-offset-4 hover:text-red-950"
            >
              {isCanteen
                ? "Go to Student Sign In →"
                : "Go to Canteen Admin Sign In →"}
            </Link>
          ) : null}
          {needsVerification ? (
            <button
              type="button"
              onClick={handleResendVerification}
              disabled={isResending}
              className="mt-2 text-xs font-semibold underline underline-offset-4 hover:text-red-950 disabled:opacity-50"
            >
              {isResending ? "Sending verification email..." : "Resend verification email"}
            </button>
          ) : null}
        </Alert>
      ) : null}

      {resendStatus ? <Alert tone="info">{resendStatus}</Alert> : null}

      <TextField
        name="email"
        type="email"
        label={isCanteen ? "Canteen admin email" : "Student email address"}
        placeholder={isCanteen ? "admin@canteen.edu" : "student@example.com"}
        autoComplete="email"
        required
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        disabled={isSubmitting}
      />

      <div className="space-y-1.5">
        <PasswordField
          name="password"
          label="Password"
          placeholder="Enter your password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          disabled={isSubmitting}
        />
        <div className="flex justify-end">
          <Link
            href={`/forgot-password?portal=${portal}`}
            className="text-xs font-medium text-brand-700 hover:text-brand-800 hover:underline"
          >
            Forgot password?
          </Link>
        </div>
      </div>

      <Button
        type="submit"
        variant={isCanteen ? "secondary" : "primary"}
        size="lg"
        className="w-full"
        disabled={isSubmitting}
      >
        {isSubmitting
          ? "Signing in..."
          : isCanteen
            ? "Sign In as Canteen Admin"
            : "Sign In as Student"}
      </Button>

      <div className="border-t border-stone-200 pt-4 text-center text-sm text-stone-600">
        {isCanteen ? "New college canteen?" : "New student?"}{" "}
        <Link
          href={registerHref}
          className="font-semibold text-brand-700 hover:text-brand-800 hover:underline"
        >
          {isCanteen ? "Create a canteen admin account" : "Create a student account"}
        </Link>
      </div>
    </form>
  );
}
