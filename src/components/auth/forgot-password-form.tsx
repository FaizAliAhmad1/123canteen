"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/input";
import type { AuthPortal } from "@/lib/auth/redirects";
import { createClient } from "@/lib/supabase/client";

interface ForgotPasswordFormProps {
  portal?: AuthPortal;
}

export function ForgotPasswordForm({ portal }: ForgotPasswordFormProps) {
  const loginHref = portal ? `/login/${portal}` : "/login";
  const [email, setEmail] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSubmitting) return;

    setErrorMessage(null);
    const cleanEmail = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setErrorMessage("Please enter a valid email address.");
      return;
    }

    setIsSubmitting(true);
    try {
      const supabase = createClient();
      const origin = window.location.origin;

      const { error } = await supabase.auth.resetPasswordForEmail(cleanEmail, {
        redirectTo: `${origin}/auth/callback?next=/reset-password`,
      });

      if (error && error.message.toLowerCase().includes("rate limit")) {
        setErrorMessage(
          "Too many reset requests. Please wait a few minutes before trying again."
        );
        return;
      }

      // Generic confirmation prevents revealing whether an email is registered
      setSubmitted(true);
    } catch {
      setErrorMessage("Unable to send reset link right now. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  }

  if (submitted) {
    return (
      <div className="space-y-4">
        <Alert tone="success" title="Reset link sent">
          If an account exists for <span className="font-medium">{email.trim().toLowerCase()}</span>,
          you will receive a password reset link shortly. Check your inbox and spam folder.
        </Alert>
        <Link
          href={loginHref}
          className="block text-center text-sm font-semibold text-brand-700 hover:underline"
        >
          Back to Sign In
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4" noValidate>
      {errorMessage ? <Alert tone="error">{errorMessage}</Alert> : null}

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

      <Button type="submit" size="lg" className="w-full" disabled={isSubmitting}>
        {isSubmitting ? "Sending reset link..." : "Send Password Reset Link"}
      </Button>

      <div className="text-center text-sm text-stone-600">
        Remembered your password?{" "}
        <Link
          href={loginHref}
          className="font-semibold text-brand-700 hover:text-brand-800 hover:underline"
        >
          Sign in
        </Link>
      </div>
    </form>
  );
}
