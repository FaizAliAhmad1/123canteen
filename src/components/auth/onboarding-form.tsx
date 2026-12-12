"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import {
  PENDING_CANTEEN_ONBOARDING_STORAGE_KEY,
  PENDING_JOINING_CODE_STORAGE_KEY,
} from "@/components/auth/register-form";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/input";
import { createClient } from "@/lib/supabase/client";

interface OnboardingResult {
  success: boolean;
  code?: string;
  message?: string;
  attempts_remaining?: number;
  joining_code?: string | null;
}

interface OnboardingFormProps {
  email: string;
  initialFullName: string;
  initialAccountType?: "student" | "canteen";
  lockedAccountType?: "student" | "canteen";
  initialCollegeName?: string;
  initialCanteenName?: string;
}

export function OnboardingForm({
  email,
  initialFullName,
  initialAccountType = "student",
  lockedAccountType,
  initialCollegeName = "",
  initialCanteenName = "",
}: OnboardingFormProps) {
  const router = useRouter();
  const [accountType, setAccountType] = useState<"student" | "canteen">(
    lockedAccountType ?? initialAccountType
  );
  const [fullName, setFullName] = useState(initialFullName);
  const [joiningCode, setJoiningCode] = useState("");
  const [collegeName, setCollegeName] = useState(initialCollegeName);
  const [canteenName, setCanteenName] = useState(initialCanteenName);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [createdJoiningCode, setCreatedJoiningCode] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const autoAttemptedRef = useRef(false);

  const submitOnboarding = useCallback(
    async (codeToSubmit: string, nameToSubmit: string) => {
      setErrorMessage(null);
      setIsSubmitting(true);

      try {
        const supabase = createClient();
        const { data, error } = await supabase.rpc("complete_student_onboarding", {
          p_joining_code: codeToSubmit,
          p_full_name: nameToSubmit.trim() || undefined,
        });

        if (error) {
          setErrorMessage("Unable to complete onboarding right now. Please try again.");
          return;
        }

        const result = data as unknown as OnboardingResult | null;
        if (!result?.success) {
          if (result?.code === "ALREADY_ONBOARDED") {
            router.replace("/student");
            router.refresh();
            return;
          }

          const remainingHint =
            typeof result?.attempts_remaining === "number" && result.attempts_remaining > 0
              ? ` (${result.attempts_remaining} attempt${
                  result.attempts_remaining === 1 ? "" : "s"
                } remaining)`
              : "";

          setErrorMessage(
            `${result?.message ?? "Invalid or inactive college joining code."}${remainingHint}`
          );
          return;
        }

        router.replace("/student");
        router.refresh();
      } catch {
        setErrorMessage("Unable to verify joining code right now. Please try again.");
      } finally {
        setIsSubmitting(false);
      }
    },
    [router]
  );

  const submitCanteenOnboarding = useCallback(
    async (collegeToSubmit: string, canteenToSubmit: string, nameToSubmit: string) => {
      setErrorMessage(null);
      setIsSubmitting(true);

      try {
        const supabase = createClient();
        const { data, error } = await supabase.rpc("complete_canteen_onboarding", {
          p_college_name: collegeToSubmit.trim(),
          p_canteen_name: canteenToSubmit.trim(),
          p_full_name: nameToSubmit.trim() || undefined,
        });

        if (error) {
          setErrorMessage(
            error.message || "Unable to complete canteen onboarding right now. Please try again."
          );
          return;
        }

        const result = data as unknown as OnboardingResult | null;
        if (!result?.success) {
          if (result?.code === "ALREADY_ONBOARDED") {
            router.replace("/canteen");
            router.refresh();
            return;
          }

          setErrorMessage(
            result?.message ?? "Unable to register your college canteen. Please check your details."
          );
          return;
        }

        if (result.joining_code) {
          setCreatedJoiningCode(result.joining_code);
          return;
        }

        router.replace("/canteen");
        router.refresh();
      } catch {
        setErrorMessage("Unable to complete canteen setup right now. Please try again.");
      } finally {
        setIsSubmitting(false);
      }
    },
    [router]
  );

  useEffect(() => {
    if (autoAttemptedRef.current) return;
    autoAttemptedRef.current = true;

    try {
      if (lockedAccountType !== "student") {
        const pendingCanteenRaw = window.localStorage.getItem(
          PENDING_CANTEEN_ONBOARDING_STORAGE_KEY
        );
        if (pendingCanteenRaw) {
          window.localStorage.removeItem(PENDING_CANTEEN_ONBOARDING_STORAGE_KEY);
          const parsed = JSON.parse(pendingCanteenRaw) as {
            collegeName?: string;
            canteenName?: string;
          };
          const col = parsed.collegeName?.trim() || initialCollegeName.trim();
          const can = parsed.canteenName?.trim() || initialCanteenName.trim();
          setAccountType("canteen");
          if (col) setCollegeName(col);
          if (can) setCanteenName(can);
          if (col.length >= 2 && can.length >= 2 && initialFullName.trim().length >= 2) {
            void submitCanteenOnboarding(col, can, initialFullName);
          }
          return;
        }
      }

      if (
        (lockedAccountType ?? initialAccountType) === "canteen" &&
        initialCollegeName.trim().length >= 2 &&
        initialCanteenName.trim().length >= 2 &&
        initialFullName.trim().length >= 2
      ) {
        void submitCanteenOnboarding(
          initialCollegeName,
          initialCanteenName,
          initialFullName
        );
        return;
      }

      if (lockedAccountType !== "canteen") {
        const pendingCode = window.localStorage.getItem(PENDING_JOINING_CODE_STORAGE_KEY);
        if (pendingCode) {
          window.localStorage.removeItem(PENDING_JOINING_CODE_STORAGE_KEY);
          setJoiningCode(pendingCode);
          if (initialFullName.trim().length >= 2) {
            void submitOnboarding(pendingCode, initialFullName);
          }
        }
      }
    } catch {
      // Ignore storage access errors
    }
  }, [
    initialAccountType,
    initialCanteenName,
    initialCollegeName,
    initialFullName,
    lockedAccountType,
    submitCanteenOnboarding,
    submitOnboarding,
  ]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSubmitting) return;

    if (fullName.trim().length < 2) {
      setErrorMessage("Please enter your full name (at least 2 characters).");
      return;
    }

    if (accountType === "canteen") {
      if (collegeName.trim().length < 2) {
        setErrorMessage("Please enter your college name (at least 2 characters).");
        return;
      }
      if (canteenName.trim().length < 2) {
        setErrorMessage("Please enter your canteen name (at least 2 characters).");
        return;
      }
      await submitCanteenOnboarding(collegeName, canteenName, fullName);
      return;
    }

    if (joiningCode.replace(/[^A-Za-z0-9]/g, "").length < 6) {
      setErrorMessage("Please enter a valid college joining code.");
      return;
    }

    await submitOnboarding(joiningCode, fullName);
  }

  if (createdJoiningCode) {
    return (
      <div className="space-y-4">
        <Alert tone="success">
          Your college canteen is set up! Share this campus joining code with your students so
          they can sign up and order from your canteen.
        </Alert>

        <div className="rounded-xl border border-stone-200 bg-stone-50 p-4 text-center">
          <p className="text-xs font-medium uppercase tracking-wider text-stone-500">
            Campus Joining Code
          </p>
          <p className="mt-1 font-mono text-2xl font-bold tracking-widest text-stone-900">
            {createdJoiningCode}
          </p>
        </div>

        <div className="flex flex-col gap-2">
          <Button
            type="button"
            variant="secondary"
            size="lg"
            className="w-full"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(createdJoiningCode);
                setCopiedCode(true);
              } catch {
                // Ignore clipboard errors
              }
            }}
          >
            {copiedCode ? "Copied!" : "Copy Joining Code"}
          </Button>
          <Button
            type="button"
            size="lg"
            className="w-full"
            onClick={() => {
              router.replace("/canteen");
              router.refresh();
            }}
          >
            Go to Canteen Dashboard
          </Button>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4" noValidate>
      {!lockedAccountType ? (
        <div className="grid grid-cols-2 gap-2 rounded-xl bg-stone-100 p-1">
          <button
            type="button"
            onClick={() => {
              setAccountType("student");
              setErrorMessage(null);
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
              setErrorMessage(null);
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
      ) : null}

      <Alert tone="info">
        Signed in as <span className="font-semibold">{email}</span>.{" "}
        {accountType === "canteen"
          ? "Enter your college and canteen details below to finish setting up your canteen account."
          : "Enter your college joining code below to finish setting up your student account."}
      </Alert>

      {errorMessage ? <Alert tone="error">{errorMessage}</Alert> : null}

      <TextField
        name="fullName"
        type="text"
        label="Full name"
        placeholder="Your full name"
        autoComplete="name"
        required
        value={fullName}
        onChange={(e) => setFullName(e.target.value)}
        disabled={isSubmitting}
      />

      {accountType === "student" ? (
        <TextField
          name="joiningCode"
          type="text"
          label="College joining code"
          placeholder="CB-XXXX-XXXX"
          hint="Once verified, your college assignment cannot be changed."
          autoCapitalize="characters"
          autoComplete="off"
          required
          value={joiningCode}
          onChange={(e) => setJoiningCode(e.target.value.toUpperCase())}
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
            autoComplete="organization"
            required
            value={collegeName}
            onChange={(e) => setCollegeName(e.target.value)}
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
            disabled={isSubmitting}
          />
        </>
      )}

      <Button type="submit" size="lg" className="w-full" disabled={isSubmitting}>
        {isSubmitting
          ? accountType === "canteen"
            ? "Setting up canteen..."
            : "Verifying joining code..."
          : accountType === "canteen"
            ? "Complete Canteen Setup"
            : "Complete College Setup"}
      </Button>
    </form>
  );
}
