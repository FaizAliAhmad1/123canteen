"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { PasswordField, TextField } from "@/components/ui/input";
import { createClient } from "@/lib/supabase/client";

export const PENDING_JOINING_CODE_STORAGE_KEY = "campusbite_pending_joining_code";
export const PENDING_CANTEEN_ONBOARDING_STORAGE_KEY =
  "campusbite_pending_canteen_onboarding";

type AccountType = "student" | "canteen";

export function RegisterForm() {
  const [accountType, setAccountType] = useState<AccountType>("student");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [joiningCode, setJoiningCode] = useState("");
  const [collegeName, setCollegeName] = useState("");
  const [canteenName, setCanteenName] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submittedEmail, setSubmittedEmail] = useState<string | null>(null);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [resendMessage, setResendMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isResending, setIsResending] = useState(false);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = setTimeout(() => setResendCooldown((c) => c - 1), 1000);
    return () => clearTimeout(timer);
  }, [resendCooldown]);

  function validate(): boolean {
    const errors: Record<string, string> = {};
    const cleanName = fullName.trim();
    const cleanEmail = email.trim().toLowerCase();
    const cleanCode = joiningCode.replace(/[^A-Za-z0-9]/g, "");

    if (cleanName.length < 2) {
      errors.fullName = "Please enter your full name (at least 2 characters).";
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      errors.email = "Please enter a valid email address.";
    }
    if (password.length < 8) {
      errors.password = "Password must be at least 8 characters long.";
    }
    if (password !== confirmPassword) {
      errors.confirmPassword = "Passwords do not match.";
    }
    if (accountType === "student") {
      if (cleanCode.length < 6) {
        errors.joiningCode = "Enter the college joining code provided by your campus.";
      }
    } else {
      if (collegeName.trim().length < 2) {
        errors.collegeName = "Enter your college or university name (at least 2 characters).";
      }
      if (canteenName.trim().length < 2) {
        errors.canteenName = "Enter your canteen name (at least 2 characters).";
      }
    }

    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSubmitting) return;

    setFormError(null);
    setResendMessage(null);

    if (!validate()) {
      return;
    }

    setIsSubmitting(true);
    try {
      const normalizedEmail = email.trim().toLowerCase();
      const normalizedName = fullName.trim();
      const normalizedCode = joiningCode.trim().toUpperCase();
      const normalizedCollegeName = collegeName.trim();
      const normalizedCanteenName = canteenName.trim();

      // Store pending onboarding details locally so /onboarding can complete setup after email verification.
      try {
        if (accountType === "student") {
          window.localStorage.setItem(PENDING_JOINING_CODE_STORAGE_KEY, normalizedCode);
          window.localStorage.removeItem(PENDING_CANTEEN_ONBOARDING_STORAGE_KEY);
        } else {
          window.localStorage.setItem(
            PENDING_CANTEEN_ONBOARDING_STORAGE_KEY,
            JSON.stringify({
              collegeName: normalizedCollegeName,
              canteenName: normalizedCanteenName,
            })
          );
          window.localStorage.removeItem(PENDING_JOINING_CODE_STORAGE_KEY);
        }
      } catch {
        // Safe to ignore if storage is unavailable; user can re-enter details on /onboarding.
      }

      const supabase = createClient();
      const origin = window.location.origin;

      const { data, error } = await supabase.auth.signUp({
        email: normalizedEmail,
        password,
        options: {
          emailRedirectTo: `${origin}/auth/callback?next=/onboarding`,
          data:
            accountType === "canteen"
              ? {
                  full_name: normalizedName,
                  account_type: "canteen",
                  college_name: normalizedCollegeName,
                  canteen_name: normalizedCanteenName,
                }
              : {
                  full_name: normalizedName,
                  account_type: "student",
                },
        },
      });

      if (error) {
        if (error.message.toLowerCase().includes("rate limit")) {
          setFormError(
            "Too many email requests right now. Please wait a few minutes and try again."
          );
        } else {
          setFormError(
            error.message ||
              "Unable to start registration. Please check your details and try again."
          );
        }
        return;
      }

      if (data.session) {
        window.location.assign("/onboarding");
        return;
      }

      // Always show a neutral verification notice without revealing whether email was already registered.
      setSubmittedEmail(normalizedEmail);
      setResendCooldown(60);
    } catch {
      setFormError("Something went wrong while creating your account. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleResend() {
    if (isResending || resendCooldown > 0 || !submittedEmail) return;
    setIsResending(true);
    setResendMessage(null);

    try {
      const supabase = createClient();
      const origin = window.location.origin;
      const { error } = await supabase.auth.resend({
        type: "signup",
        email: submittedEmail,
        options: {
          emailRedirectTo: `${origin}/auth/callback?next=/onboarding`,
        },
      });

      if (error) {
        setResendMessage(
          "Could not resend the verification email right now. Please wait a few minutes."
        );
      } else {
        setResendMessage("Verification email resent. Please check your inbox and spam folder.");
        setResendCooldown(60);
      }
    } finally {
      setIsResending(false);
    }
  }

  if (submittedEmail) {
    return (
      <div className="space-y-4">
        <Alert tone="success" title="Check your email to verify your account">
          If <span className="font-medium">{submittedEmail}</span> is eligible for
          registration, a verification link has been sent. Open the link in that email to
          verify your address and complete your college onboarding.
        </Alert>

        {resendMessage ? <Alert tone="info">{resendMessage}</Alert> : null}

        <div className="flex flex-col gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={handleResend}
            disabled={isResending || resendCooldown > 0}
          >
            {isResending
              ? "Sending..."
              : resendCooldown > 0
                ? `Resend verification email (${resendCooldown}s)`
                : "Resend verification email"}
          </Button>
          <Link
            href="/login"
            className="text-center text-sm font-medium text-brand-700 hover:underline"
          >
            Return to Sign In
          </Link>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4" noValidate>
      {formError ? <Alert tone="error">{formError}</Alert> : null}

      <div className="grid grid-cols-2 gap-2 rounded-xl bg-stone-100 p-1">
        <button
          type="button"
          onClick={() => {
            setAccountType("student");
            setFieldErrors({});
            setFormError(null);
          }}
          className={`rounded-lg px-3 py-2 text-sm font-semibold transition ${
            accountType === "student"
              ? "bg-white text-stone-900 shadow-sm"
              : "text-stone-600 hover:text-stone-900"
          }`}
          disabled={isSubmitting}
        >
          Student
        </button>
        <button
          type="button"
          onClick={() => {
            setAccountType("canteen");
            setFieldErrors({});
            setFormError(null);
          }}
          className={`rounded-lg px-3 py-2 text-sm font-semibold transition ${
            accountType === "canteen"
              ? "bg-white text-stone-900 shadow-sm"
              : "text-stone-600 hover:text-stone-900"
          }`}
          disabled={isSubmitting}
        >
          College Canteen
        </button>
      </div>

      <TextField
        name="fullName"
        type="text"
        label="Full name"
        placeholder="Aarav Sharma"
        autoComplete="name"
        required
        value={fullName}
        onChange={(e) => setFullName(e.target.value)}
        error={fieldErrors.fullName}
        disabled={isSubmitting}
      />

      <TextField
        name="email"
        type="email"
        label="Email address"
        placeholder="you@example.com"
        hint="Personal or college email addresses are both supported."
        autoComplete="email"
        required
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        error={fieldErrors.email}
        disabled={isSubmitting}
      />

      <PasswordField
        name="password"
        label="Password"
        placeholder="Minimum 8 characters"
        autoComplete="new-password"
        required
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        error={fieldErrors.password}
        disabled={isSubmitting}
      />

      <PasswordField
        name="confirmPassword"
        label="Confirm password"
        placeholder="Re-enter your password"
        autoComplete="new-password"
        required
        value={confirmPassword}
        onChange={(e) => setConfirmPassword(e.target.value)}
        error={fieldErrors.confirmPassword}
        disabled={isSubmitting}
      />

      {accountType === "student" ? (
        <TextField
          name="joiningCode"
          type="text"
          label="College joining code"
          placeholder="CB-XXXX-XXXX"
          hint="Ask your college or canteen notice board for your campus joining code."
          autoCapitalize="characters"
          autoComplete="off"
          required
          value={joiningCode}
          onChange={(e) => setJoiningCode(e.target.value.toUpperCase())}
          error={fieldErrors.joiningCode}
          disabled={isSubmitting}
          className="font-mono uppercase tracking-wider"
        />
      ) : (
        <>
          <TextField
            name="collegeName"
            type="text"
            label="College name"
            placeholder="e.g. St. Xavier's Institute of Technology"
            hint="Students from this college will be able to order from your canteen."
            autoComplete="organization"
            required
            value={collegeName}
            onChange={(e) => setCollegeName(e.target.value)}
            error={fieldErrors.collegeName}
            disabled={isSubmitting}
          />
          <TextField
            name="canteenName"
            type="text"
            label="Canteen name"
            placeholder="e.g. Main Block Canteen"
            required
            value={canteenName}
            onChange={(e) => setCanteenName(e.target.value)}
            error={fieldErrors.canteenName}
            disabled={isSubmitting}
          />
        </>
      )}

      <Button type="submit" size="lg" className="w-full" disabled={isSubmitting}>
        {isSubmitting
          ? "Creating account..."
          : accountType === "canteen"
            ? "Create Canteen Account"
            : "Create Student Account"}
      </Button>

      <div className="border-t border-stone-200 pt-4 text-center text-sm text-stone-600">
        Already registered?{" "}
        <Link
          href="/login"
          className="font-semibold text-brand-700 hover:text-brand-800 hover:underline"
        >
          Sign in
        </Link>
      </div>
    </form>
  );
}
