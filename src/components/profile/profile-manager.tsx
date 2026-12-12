"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { PasswordField, TextField } from "@/components/ui/input";
import { createClient } from "@/lib/supabase/client";
import type { UserRole } from "@/types";

interface ProfileManagerProps {
  userId: string;
  initialFullName: string;
  email: string;
  role: UserRole;
  collegeName: string;
  assignedCanteens?: string[];
}

export function ProfileManager({
  userId,
  initialFullName,
  email,
  role,
  collegeName,
  assignedCanteens = [],
}: ProfileManagerProps) {
  const router = useRouter();
  const [fullName, setFullName] = useState(initialFullName);
  const [nameFeedback, setNameFeedback] = useState<{
    tone: "success" | "error";
    text: string;
  } | null>(null);
  const [isSavingName, setIsSavingName] = useState(false);

  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordFeedback, setPasswordFeedback] = useState<{
    tone: "success" | "error";
    text: string;
  } | null>(null);
  const [isSavingPassword, setIsSavingPassword] = useState(false);

  async function handleSaveName(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSavingName) return;

    setNameFeedback(null);
    const cleanName = fullName.trim();
    if (cleanName.length < 2) {
      setNameFeedback({
        tone: "error",
        text: "Full name must be at least 2 characters long.",
      });
      return;
    }

    setIsSavingName(true);
    try {
      const supabase = createClient();
      const { error } = await supabase
        .from("profiles")
        .update({ full_name: cleanName })
        .eq("id", userId);

      if (error) {
        setNameFeedback({
          tone: "error",
          text: "Unable to update your name right now. Please try again.",
        });
        return;
      }

      setFullName(cleanName);
      setNameFeedback({
        tone: "success",
        text: "Your full name has been updated.",
      });
      router.refresh();
    } finally {
      setIsSavingName(false);
    }
  }

  async function handleChangePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSavingPassword) return;

    setPasswordFeedback(null);
    if (newPassword.length < 8) {
      setPasswordFeedback({
        tone: "error",
        text: "New password must be at least 8 characters long.",
      });
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordFeedback({
        tone: "error",
        text: "Passwords do not match.",
      });
      return;
    }

    setIsSavingPassword(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.updateUser({ password: newPassword });

      if (error) {
        setPasswordFeedback({
          tone: "error",
          text: error.message || "Unable to update password right now.",
        });
        return;
      }

      setNewPassword("");
      setConfirmPassword("");
      setPasswordFeedback({
        tone: "success",
        text: "Your password has been updated.",
      });
    } finally {
      setIsSavingPassword(false);
    }
  }

  const roleLabel = role === "canteen_admin" ? "Canteen Admin" : "Student";

  return (
    <div className="space-y-5">
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle>Account Details</CardTitle>
              <CardDescription>
                Role, college, and canteen assignments are managed by the backend.
              </CardDescription>
            </div>
            <Badge tone="brand">{roleLabel}</Badge>
          </div>
        </CardHeader>
        <CardContent className="space-y-3 text-sm">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-stone-200 bg-stone-50 p-3">
              <p className="text-xs font-medium text-stone-500">Email Address</p>
              <p className="mt-0.5 break-all font-medium text-stone-900">{email}</p>
            </div>
            <div className="rounded-xl border border-stone-200 bg-stone-50 p-3">
              <p className="text-xs font-medium text-stone-500">College</p>
              <p className="mt-0.5 font-medium text-stone-900">{collegeName}</p>
            </div>
            <div className="rounded-xl border border-stone-200 bg-stone-50 p-3">
              <p className="text-xs font-medium text-stone-500">Account Role</p>
              <p className="mt-0.5 font-medium text-stone-900">{roleLabel}</p>
            </div>
            {role === "canteen_admin" ? (
              <div className="rounded-xl border border-stone-200 bg-stone-50 p-3">
                <p className="text-xs font-medium text-stone-500">Assigned Canteen</p>
                <p className="mt-0.5 font-medium text-stone-900">
                  {assignedCanteens.length > 0
                    ? assignedCanteens.join(", ")
                    : "None assigned"}
                </p>
              </div>
            ) : null}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Personal Information</CardTitle>
          <CardDescription>Update your display name.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSaveName} className="space-y-4" noValidate>
            {nameFeedback ? (
              <Alert tone={nameFeedback.tone}>{nameFeedback.text}</Alert>
            ) : null}
            <TextField
              name="fullName"
              label="Full name"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              disabled={isSavingName}
              required
            />
            <Button type="submit" disabled={isSavingName}>
              {isSavingName ? "Saving..." : "Save Name"}
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Change Password</CardTitle>
          <CardDescription>Set a new password for your account.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleChangePassword} className="space-y-4" noValidate>
            {passwordFeedback ? (
              <Alert tone={passwordFeedback.tone}>{passwordFeedback.text}</Alert>
            ) : null}
            <PasswordField
              name="newPassword"
              label="New password"
              placeholder="Minimum 8 characters"
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              disabled={isSavingPassword}
              required
            />
            <PasswordField
              name="confirmPassword"
              label="Confirm new password"
              placeholder="Re-enter new password"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              disabled={isSavingPassword}
              required
            />
            <Button type="submit" variant="secondary" disabled={isSavingPassword}>
              {isSavingPassword ? "Updating..." : "Update Password"}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
