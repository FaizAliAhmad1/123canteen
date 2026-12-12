import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import {
  resolveLoginPathForPath,
  resolveRoleDestination,
  sanitizeRedirectPath,
} from "@/lib/auth/redirects";
import { getSupabasePublicConfig } from "@/lib/env";
import type { Database } from "@/types/database";

const AUTH_ENTRY_PATHS = new Set([
  "/login",
  "/login/student",
  "/login/canteen",
  "/register",
  "/register/student",
  "/register/canteen",
  "/forgot-password",
]);

function redirectWithCookies(
  targetPath: string,
  request: NextRequest,
  sourceResponse: NextResponse
): NextResponse {
  const url = new URL(targetPath, request.url);
  const redirectResponse = NextResponse.redirect(url);

  for (const cookie of sourceResponse.cookies.getAll()) {
    redirectResponse.cookies.set(cookie);
  }
  redirectResponse.headers.set("Cache-Control", "private, no-store");
  return redirectResponse;
}

export async function updateSession(request: NextRequest): Promise<NextResponse> {
  const config = getSupabasePublicConfig();
  if (!config) {
    return NextResponse.next({ request });
  }

  let supabaseResponse = NextResponse.next({ request });

  const supabase = createServerClient<Database>(config.url, config.publishableKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        supabaseResponse = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) =>
          supabaseResponse.cookies.set(name, value, options)
        );
      },
    },
  });

  // Always verify session against Supabase Auth server
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { pathname, search } = request.nextUrl;
  const isStudentRoute = pathname === "/student" || pathname.startsWith("/student/");
  const isCanteenRoute = pathname === "/canteen" || pathname.startsWith("/canteen/");
  const isOnboardingRoute = pathname === "/onboarding";
  const isProfileRoute = pathname === "/profile";
  const isProtectedRoute =
    isStudentRoute || isCanteenRoute || isOnboardingRoute || isProfileRoute;
  const isAuthEntryRoute = AUTH_ENTRY_PATHS.has(pathname);

  if (user) {
    supabaseResponse.headers.set("Cache-Control", "private, no-store");
  }

  if (!user) {
    if (isProtectedRoute) {
      const requested = sanitizeRedirectPath(`${pathname}${search}`, "/");
      const baseLogin = resolveLoginPathForPath(pathname);
      const loginPath =
        requested && requested !== "/"
          ? `${baseLogin}?redirectTo=${encodeURIComponent(requested)}`
          : baseLogin;
      return redirectWithCookies(loginPath, request, supabaseResponse);
    }
    return supabaseResponse;
  }

  // Only query profile/role when visiting protected or auth-entry routes
  if (!isProtectedRoute && !isAuthEntryRoute) {
    return supabaseResponse;
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("role, college_id")
    .eq("id", user.id)
    .maybeSingle();

  // Incomplete account (authenticated user without a completed profile/college)
  if (!profile) {
    if (isOnboardingRoute) {
      return supabaseResponse;
    }
    return redirectWithCookies("/onboarding", request, supabaseResponse);
  }

  let hasActiveCanteen = false;
  let activeCanteenIds: string[] = [];
  if (profile.role === "canteen_admin") {
    const { data: staffRows } = await supabase
      .from("canteen_staff")
      .select("canteen_id, canteens(is_active)")
      .eq("user_id", user.id);

    activeCanteenIds = (staffRows ?? [])
      .filter((row) => {
        const canteen = row.canteens as unknown as { is_active: boolean } | null;
        return Boolean(canteen?.is_active);
      })
      .map((row) => row.canteen_id);
    hasActiveCanteen = activeCanteenIds.length > 0;
  }

  // Redirect authenticated users away from login/register/onboarding/forgot-password
  if (isAuthEntryRoute || isOnboardingRoute) {
    const requestedRedirect = request.nextUrl.searchParams.get("redirectTo");
    const dest = resolveRoleDestination(
      profile.role,
      requestedRedirect,
      hasActiveCanteen
    );
    return redirectWithCookies(dest, request, supabaseResponse);
  }

  if (isProfileRoute) {
    const dest =
      profile.role === "canteen_admin"
        ? hasActiveCanteen
          ? "/canteen/profile"
          : "/unauthorized?reason=no_canteen"
        : "/student/profile";
    return redirectWithCookies(dest, request, supabaseResponse);
  }

  if (isStudentRoute) {
    if (profile.role !== "student") {
      const dest = hasActiveCanteen ? "/canteen" : "/unauthorized?reason=no_canteen";
      return redirectWithCookies(dest, request, supabaseResponse);
    }

    const requestedCanteenId = request.nextUrl.searchParams.get("canteenId");
    if (requestedCanteenId) {
      const { data: matchedCanteen } = await supabase
        .from("canteens")
        .select("id")
        .eq("id", requestedCanteenId)
        .eq("college_id", profile.college_id)
        .eq("is_active", true)
        .maybeSingle();

      if (!matchedCanteen) {
        return redirectWithCookies(
          "/unauthorized?reason=unauthorized_canteen",
          request,
          supabaseResponse
        );
      }
    }
  }

  if (isCanteenRoute) {
    if (profile.role !== "canteen_admin") {
      return redirectWithCookies("/student", request, supabaseResponse);
    }
    if (!hasActiveCanteen) {
      return redirectWithCookies(
        "/unauthorized?reason=no_canteen",
        request,
        supabaseResponse
      );
    }
    const requestedCanteenId = request.nextUrl.searchParams.get("canteenId");
    if (requestedCanteenId && !activeCanteenIds.includes(requestedCanteenId)) {
      return redirectWithCookies(
        "/unauthorized?reason=unauthorized_canteen",
        request,
        supabaseResponse
      );
    }
  }

  return supabaseResponse;
}
