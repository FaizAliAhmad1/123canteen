import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { resolveRoleDestination, sanitizeRedirectPath } from "@/lib/auth/redirects";
import { createClient } from "@/lib/supabase/server";

const ALLOWED_OTP_TYPES = new Set<EmailOtpType>([
  "signup",
  "invite",
  "magiclink",
  "recovery",
  "email_change",
  "email",
]);

function buildErrorRedirect(request: NextRequest, message: string): NextResponse {
  const errorUrl = new URL("/auth/error", request.url);
  errorUrl.searchParams.set("message", message);
  const response = NextResponse.redirect(errorUrl);
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

export async function handleAuthCallback(request: NextRequest): Promise<NextResponse> {
  const { searchParams } = new URL(request.url);
  const code = searchParams.get("code");
  const tokenHash = searchParams.get("token_hash");
  const rawType = searchParams.get("type");
  const errorParam = searchParams.get("error");
  const errorDescription = searchParams.get("error_description");
  const nextPath = sanitizeRedirectPath(searchParams.get("next"), "/");

  if (errorParam) {
    return buildErrorRedirect(
      request,
      errorDescription || "The verification link is invalid or has expired."
    );
  }

  const supabase = await createClient();

  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) {
      return buildErrorRedirect(
        request,
        "Your verification or recovery link has expired or has already been used."
      );
    }
  } else if (tokenHash && rawType && ALLOWED_OTP_TYPES.has(rawType as EmailOtpType)) {
    const { error } = await supabase.auth.verifyOtp({
      type: rawType as EmailOtpType,
      token_hash: tokenHash,
    });
    if (error) {
      return buildErrorRedirect(
        request,
        "This confirmation link is invalid or has expired. Please request a new one."
      );
    }
  } else {
    return buildErrorRedirect(
      request,
      "Missing authentication verification parameters."
    );
  }

  // Password recovery or invite password setup goes straight to /reset-password
  if (rawType === "recovery" || rawType === "invite" || nextPath === "/reset-password") {
    const resetRes = NextResponse.redirect(new URL("/reset-password", request.url));
    resetRes.headers.set("Cache-Control", "private, no-store");
    return resetRes;
  }

  // Resolve verified user & profile destination on the server
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return buildErrorRedirect(
      request,
      "Email verified, but no active session was found. Please sign in to continue."
    );
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .maybeSingle();

  if (!profile) {
    const onboardingRes = NextResponse.redirect(new URL("/onboarding", request.url));
    onboardingRes.headers.set("Cache-Control", "private, no-store");
    return onboardingRes;
  }

  let hasActiveCanteen = false;
  if (profile.role === "canteen_admin") {
    const { data: staffRows } = await supabase
      .from("canteen_staff")
      .select("canteen_id, canteens(is_active)")
      .eq("user_id", user.id);

    hasActiveCanteen = (staffRows ?? []).some((row) => {
      const canteen = row.canteens as unknown as { is_active: boolean } | null;
      return Boolean(canteen?.is_active);
    });
  }

  const destination = resolveRoleDestination(profile.role, nextPath, hasActiveCanteen);
  const finalRes = NextResponse.redirect(new URL(destination, request.url));
  finalRes.headers.set("Cache-Control", "private, no-store");
  return finalRes;
}
