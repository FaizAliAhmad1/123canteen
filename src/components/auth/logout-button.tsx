"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { LogOutIcon } from "@/components/ui/icons";
import { clearAllStudentCartStorage } from "@/lib/student/cart-storage";
import { createClient } from "@/lib/supabase/client";

interface LogoutButtonProps {
  variant?: "outline" | "ghost" | "secondary";
  size?: "sm" | "md";
  className?: string;
  label?: string;
  redirectTo?: string;
}

export function LogoutButton({
  variant = "outline",
  size = "sm",
  className,
  label = "Sign Out",
  redirectTo = "/login",
}: LogoutButtonProps) {
  const router = useRouter();
  const [isPending, setIsPending] = useState(false);

  async function handleLogout() {
    if (isPending) return;
    setIsPending(true);

    try {
      clearAllStudentCartStorage();
      const supabase = createClient();
      await supabase.removeAllChannels().catch(() => null);
      await supabase.auth.signOut();
      await fetch("/api/auth/logout", { method: "POST" });
    } finally {
      router.replace(redirectTo);
      router.refresh();
    }
  }

  return (
    <Button
      type="button"
      variant={variant}
      size={size}
      onClick={handleLogout}
      disabled={isPending}
      className={className}
    >
      <LogOutIcon className="h-4 w-4" />
      <span>{isPending ? "Signing out..." : label}</span>
    </Button>
  );
}
