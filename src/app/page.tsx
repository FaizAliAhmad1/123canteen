import Link from "next/link";
import { LogoutButton } from "@/components/auth/logout-button";
import { BrandMark } from "@/components/layout/brand-mark";
import { SupabaseStatusBadge } from "@/components/system/supabase-status-badge";
import { Badge } from "@/components/ui/badge";
import { LinkButton } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  ArrowRightIcon,
  MonitorIcon,
  ShieldCheckIcon,
  SmartphoneIcon,
  TicketIcon,
} from "@/components/ui/icons";
import { resolveRoleDestination } from "@/lib/auth/redirects";
import { getAuthContext } from "@/lib/auth/session";
import { checkSupabaseConnection } from "@/lib/supabase/health";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const [supabaseHealth, authCtx] = await Promise.all([
    checkSupabaseConnection(),
    getAuthContext(),
  ]);

  let dashboardHref = "/login";
  let dashboardLabel = "Sign In";
  let logoutRedirect = "/login";
  if (authCtx.status === "needs_onboarding") {
    dashboardHref = "/onboarding";
    dashboardLabel = "Complete College Onboarding";
    const metaType = authCtx.user?.user_metadata?.account_type;
    if (metaType === "canteen") logoutRedirect = "/login/canteen";
    else if (metaType === "student") logoutRedirect = "/login/student";
  } else if (authCtx.status === "no_canteen_assignment") {
    dashboardHref = "/unauthorized?reason=no_canteen";
    dashboardLabel = "Check Account Access";
    logoutRedirect = "/login/canteen";
  } else if (authCtx.status === "ready" && authCtx.profile) {
    dashboardHref = resolveRoleDestination(
      authCtx.profile.role,
      null,
      authCtx.activeCanteens.length > 0
    );
    dashboardLabel =
      authCtx.profile.role === "canteen_admin"
        ? "Open Canteen Dashboard"
        : "Open Student Dashboard";
    logoutRedirect =
      authCtx.profile.role === "canteen_admin" ? "/login/canteen" : "/login/student";
  }

  return (
    <div className="min-h-screen bg-stone-50">
      <header className="border-b border-stone-200 bg-white">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between gap-3 px-4 sm:px-6">
          <BrandMark subtitle="Canteen Pre-Order Platform" />
          <div className="flex items-center gap-2">
            {authCtx.user ? (
              <>
                <LinkButton href={dashboardHref} size="sm">
                  {dashboardLabel}
                </LinkButton>
                <LogoutButton variant="outline" size="sm" redirectTo={logoutRedirect} />
              </>
            ) : (
              <>
                <LinkButton href="/login/student" variant="outline" size="sm">
                  Student Login
                </LinkButton>
                <LinkButton href="/login/canteen" variant="secondary" size="sm">
                  Canteen Login
                </LinkButton>
              </>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-12">
        <section className="rounded-3xl border border-stone-200 bg-white p-6 shadow-soft sm:p-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Badge tone="brand">
              <TicketIcon className="h-3.5 w-3.5" />
              Skip Lunch-Break Queues
            </Badge>
            <SupabaseStatusBadge health={supabaseHealth} />
          </div>

          <h1 className="mt-4 text-2xl font-bold tracking-tight text-stone-900 sm:text-4xl">
            Pre-order campus meals. Collect with your token.
          </h1>
          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-stone-600 sm:text-base">
            CampusBite helps college students order food before or during lunch breaks,
            allowing canteen staff to prepare orders ahead of time and hand them over
            using a unique counter pickup token.
          </p>

          {authCtx.profile ? (
            <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-brand-200 bg-brand-50/70 px-4 py-3.5">
              <div className="flex items-center gap-2.5 text-sm">
                <ShieldCheckIcon className="h-5 w-5 text-brand-600" />
                <span>
                  Signed in as{" "}
                  <span className="font-semibold text-stone-900">
                    {authCtx.profile.full_name}
                  </span>{" "}
                  ({authCtx.profile.role === "canteen_admin" ? "Canteen Admin" : "Student"})
                </span>
              </div>
              <LinkButton href={dashboardHref} size="sm">
                <span>{dashboardLabel}</span>
                <ArrowRightIcon className="h-4 w-4" />
              </LinkButton>
            </div>
          ) : null}

          <div className="mt-6 grid gap-4 sm:grid-cols-2">
            <Card className="border-stone-200 transition-shadow hover:shadow-soft">
              <CardHeader>
                <div className="mb-2 flex items-center justify-between">
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
                    <SmartphoneIcon className="h-5 w-5" />
                  </span>
                  <Badge tone="brand">Student Portal</Badge>
                </div>
                <CardTitle>For College Students</CardTitle>
                <CardDescription>
                  Register with your campus joining code, verify your email, and access
                  your mobile-first pre-ordering dashboard.
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-2 sm:flex-row">
                {authCtx.user ? (
                  <LinkButton href={dashboardHref} className="w-full justify-between">
                    <span>Continue to Portal</span>
                    <ArrowRightIcon className="h-4 w-4" />
                  </LinkButton>
                ) : (
                  <>
                    <LinkButton
                      href="/register/student"
                      className="w-full justify-between"
                    >
                      <span>Student Sign Up</span>
                      <ArrowRightIcon className="h-4 w-4" />
                    </LinkButton>
                    <LinkButton
                      href="/login/student"
                      variant="outline"
                      className="w-full"
                    >
                      Student Sign In
                    </LinkButton>
                  </>
                )}
              </CardContent>
            </Card>

            <Card className="border-stone-200 transition-shadow hover:shadow-soft">
              <CardHeader>
                <div className="mb-2 flex items-center justify-between">
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-stone-100 text-stone-800">
                    <MonitorIcon className="h-5 w-5" />
                  </span>
                  <Badge tone="neutral">Canteen Admin</Badge>
                </div>
                <CardTitle>For Canteen Admins</CardTitle>
                <CardDescription>
                  Register your college canteen, get a campus joining code for students,
                  and manage menus, live orders, and counter pickup tokens.
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-2 sm:flex-row">
                {authCtx.user ? (
                  <LinkButton
                    href={dashboardHref}
                    variant="secondary"
                    className="w-full justify-between"
                  >
                    <span>{dashboardLabel}</span>
                    <ArrowRightIcon className="h-4 w-4" />
                  </LinkButton>
                ) : (
                  <>
                    <LinkButton
                      href="/register/canteen"
                      variant="secondary"
                      className="w-full justify-between"
                    >
                      <span>Admin Sign Up</span>
                      <ArrowRightIcon className="h-4 w-4" />
                    </LinkButton>
                    <LinkButton
                      href="/login/canteen"
                      variant="outline"
                      className="w-full"
                    >
                      Admin Sign In
                    </LinkButton>
                  </>
                )}
              </CardContent>
            </Card>
          </div>
        </section>

        <footer className="mt-6 flex flex-col items-start justify-between gap-2 px-1 text-xs text-stone-500 sm:flex-row sm:items-center">
          <p>{supabaseHealth.message}</p>
          <Link
            href="/api/health"
            className="font-mono text-stone-700 underline decoration-stone-300 underline-offset-4 hover:text-brand-600"
          >
            GET /api/health
          </Link>
        </footer>
      </main>
    </div>
  );
}
