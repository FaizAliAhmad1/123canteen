"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { PasswordField, TextField } from "@/components/ui/input";
import { createClient } from "@/lib/supabase/client";

interface LoginFormProps {
  redirectTo?: string;
  initialError?: string;
}

export function LoginForm({ redirectTo, initialError }: LoginFormProps) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(initialError ?? null);
  const [needsVerification, setNeedsVerification] = useState(false);
  const [resendStatus, setResendStatus] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isResending, setIsResending] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSubmitting) return;

    setErrorMessage(null);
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
      if (redirectTo) {
        params.set("redirectTo", redirectTo);
      }

      const destRes = await fetch(
        `/api/auth/destination${params.toString() ? `?${params.toString()}` : ""}`,
        { cache: "no-store" }
      );
      const destJson = (await destRes.json()) as { destination?: string };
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
        label="Email address"
        placeholder="you@example.com"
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
            href="/forgot-password"
            className="text-xs font-medium text-brand-700 hover:text-brand-800 hover:underline"
          >
            Forgot password?
          </Link>
        </div>
      </div>

      <Button type="submit" size="lg" className="w-full" disabled={isSubmitting}>
        {isSubmitting ? "Signing in..." : "Sign In"}
      </Button>

      <div className="border-t border-stone-200 pt-4 text-center text-sm text-stone-600">
        New student?{" "}
        <Link
          href="/register"
          className="font-semibold text-brand-700 hover:text-brand-800 hover:underline"
        >
          Create a student account
        </Link>
      </div>
    </form>
  );
}
