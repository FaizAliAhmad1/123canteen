"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Alert } from "@/components/ui/alert";
import { Button, LinkButton } from "@/components/ui/button";
import { PasswordField } from "@/components/ui/input";
import { createClient } from "@/lib/supabase/client";

interface ResetPasswordFormProps {
  hasValidSession: boolean;
}

export function ResetPasswordForm({ hasValidSession }: ResetPasswordFormProps) {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [updated, setUpdated] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  if (!hasValidSession) {
    return (
      <div className="space-y-4">
        <Alert tone="error" title="Reset link expired or missing">
          Your password reset session is missing or has expired. Please request a new
          password reset link.
        </Alert>
        <LinkButton href="/forgot-password" className="w-full">
          Request New Reset Link
        </LinkButton>
        <Link
          href="/login"
          className="block text-center text-sm font-medium text-stone-600 hover:underline"
        >
          Back to Sign In
        </Link>
      </div>
    );
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSubmitting) return;

    setErrorMessage(null);

    if (password.length < 8) {
      setErrorMessage("New password must be at least 8 characters long.");
      return;
    }

    if (password !== confirmPassword) {
      setErrorMessage("Passwords do not match.");
      return;
    }

    setIsSubmitting(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.updateUser({ password });

      if (error) {
        setErrorMessage(
          error.message || "Unable to update password. Please request a fresh reset link."
        );
        return;
      }

      setUpdated(true);
    } catch {
      setErrorMessage("Unable to update password right now. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleContinue() {
    const res = await fetch("/api/auth/destination", { cache: "no-store" });
    const data = (await res.json()) as { destination?: string };
    router.replace(data.destination ?? "/login");
    router.refresh();
  }

  if (updated) {
    return (
      <div className="space-y-4">
        <Alert tone="success" title="Password updated">
          Your password has been updated successfully. You can now continue to your
          dashboard.
        </Alert>
        <Button type="button" size="lg" className="w-full" onClick={handleContinue}>
          Continue to Dashboard
        </Button>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4" noValidate>
      {errorMessage ? <Alert tone="error">{errorMessage}</Alert> : null}

      <PasswordField
        name="password"
        label="New password"
        placeholder="Minimum 8 characters"
        autoComplete="new-password"
        required
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        disabled={isSubmitting}
      />

      <PasswordField
        name="confirmPassword"
        label="Confirm new password"
        placeholder="Re-enter your new password"
        autoComplete="new-password"
        required
        value={confirmPassword}
        onChange={(e) => setConfirmPassword(e.target.value)}
        disabled={isSubmitting}
      />

      <Button type="submit" size="lg" className="w-full" disabled={isSubmitting}>
        {isSubmitting ? "Updating password..." : "Update Password"}
      </Button>
    </form>
  );
}
