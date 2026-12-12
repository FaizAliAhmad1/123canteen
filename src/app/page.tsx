import Link from "next/link";
import { LogoutButton } from "@/components/auth/logout-button";
import { BrandMark } from "@/components/layout/brand-mark";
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
  ClockIcon,
  MonitorIcon,
  ShieldCheckIcon,
  SmartphoneIcon,
  TicketIcon,
  UtensilsIcon,
} from "@/components/ui/icons";
import { resolveRoleDestination } from "@/lib/auth/redirects";
import { getAuthContext } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

const HOW_IT_WORKS = [
  {
    step: "01",
    title: "Browse Live Menu",
    description:
      "See what is freshly available at your college canteen and add items to your cart in seconds.",
    icon: UtensilsIcon,
  },
  {
    step: "02",
    title: "Pick a Break Slot",
    description:
      "Reserve a pickup window that fits your class timetable so your order is prepared on time.",
    icon: ClockIcon,
  },
  {
    step: "03",
    title: "Collect with Token",
    description:
      "Show your unique order token at the counter, pay at pickup, and walk straight past the line.",
    icon: TicketIcon,
  },
] as const;

export default async function HomePage() {
  const authCtx = await getAuthContext();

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
    <div className="flex min-h-screen flex-col bg-stone-50">
      <header className="sticky top-0 z-30 border-b border-stone-200/90 bg-white/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between gap-2 px-4 sm:px-6">
          <div className="min-w-0">
            <BrandMark subtitle="Canteen Pre-Order Platform" />
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {authCtx.user ? (
              <>
                <LinkButton href={dashboardHref} size="sm" className="whitespace-nowrap">
                  {dashboardLabel}
                </LinkButton>
                <LogoutButton
                  variant="outline"
                  size="sm"
                  redirectTo={logoutRedirect}
                />
              </>
            ) : (
              <>
                <LinkButton
                  href="/login/student"
                  variant="outline"
                  size="sm"
                  className="min-h-[40px] whitespace-nowrap px-3"
                >
                  <span className="sm:hidden">Student</span>
                  <span className="hidden sm:inline">Student Login</span>
                </LinkButton>
                <LinkButton
                  href="/login/canteen"
                  variant="secondary"
                  size="sm"
                  className="min-h-[40px] whitespace-nowrap px-3"
                >
                  <span className="sm:hidden">Canteen</span>
                  <span className="hidden sm:inline">Canteen Login</span>
                </LinkButton>
              </>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 sm:px-6 sm:py-12">
        <section className="rounded-3xl border border-stone-200/90 bg-white p-5 shadow-soft sm:p-8 lg:p-10">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Badge tone="brand">
              <TicketIcon className="h-3.5 w-3.5" />
              Skip Lunch-Break Queues
            </Badge>
            <span className="text-xs font-medium text-stone-500">
              Built for mobile &middot; Pay at counter
            </span>
          </div>

          <h1 className="mt-4 max-w-2xl text-2xl font-bold tracking-tight text-stone-900 sm:text-4xl sm:leading-[1.15]">
            Pre-order campus meals. Collect with your token.
          </h1>
          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-stone-600 sm:text-base">
            CampusBite helps college students order ahead between classes so canteen staff
            can prepare meals on time and hand them over with a unique pickup token.
          </p>

          {authCtx.profile ? (
            <div className="mt-6 flex flex-col gap-3 rounded-2xl border border-brand-200 bg-brand-50/70 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-2.5 text-sm">
                <ShieldCheckIcon className="h-5 w-5 shrink-0 text-brand-600" />
                <span>
                  Signed in as{" "}
                  <span className="font-semibold text-stone-900">
                    {authCtx.profile.full_name}
                  </span>{" "}
                  ({authCtx.profile.role === "canteen_admin" ? "Canteen Admin" : "Student"})
                </span>
              </div>
              <LinkButton href={dashboardHref} size="md" className="w-full sm:w-auto">
                <span>{dashboardLabel}</span>
                <ArrowRightIcon className="h-4 w-4" />
              </LinkButton>
            </div>
          ) : null}

          <div className="mt-6 grid gap-4 sm:mt-8 sm:grid-cols-2 sm:gap-5">
            <Card className="flex flex-col border-brand-200/70 bg-gradient-to-b from-brand-50/35 to-white transition-shadow hover:shadow-soft">
              <CardHeader className="flex-1 pb-4">
                <div className="mb-2 flex items-center justify-between">
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-100/80 text-brand-700">
                    <SmartphoneIcon className="h-5 w-5" />
                  </span>
                  <Badge tone="brand">Student Portal</Badge>
                </div>
                <CardTitle className="text-lg">For College Students</CardTitle>
                <CardDescription className="leading-relaxed">
                  Join with your campus code, browse live canteen menus from your phone,
                  and collect meals fast with a pickup token.
                </CardDescription>
              </CardHeader>
              <CardContent className="mt-auto flex flex-col gap-2.5 pt-2 sm:flex-row">
                {authCtx.user ? (
                  <LinkButton
                    href={dashboardHref}
                    size="lg"
                    className="w-full justify-between"
                  >
                    <span>Continue to Portal</span>
                    <ArrowRightIcon className="h-4 w-4" />
                  </LinkButton>
                ) : (
                  <>
                    <LinkButton
                      href="/register/student"
                      size="lg"
                      className="w-full justify-between"
                    >
                      <span>Student Sign Up</span>
                      <ArrowRightIcon className="h-4 w-4" />
                    </LinkButton>
                    <LinkButton
                      href="/login/student"
                      variant="outline"
                      size="lg"
                      className="w-full"
                    >
                      Student Sign In
                    </LinkButton>
                  </>
                )}
              </CardContent>
            </Card>

            <Card className="flex flex-col border-stone-200 bg-white transition-shadow hover:shadow-soft">
              <CardHeader className="flex-1 pb-4">
                <div className="mb-2 flex items-center justify-between">
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-stone-100 text-stone-800">
                    <MonitorIcon className="h-5 w-5" />
                  </span>
                  <Badge tone="neutral">Canteen Admin</Badge>
                </div>
                <CardTitle className="text-lg">For Canteen Admins</CardTitle>
                <CardDescription className="leading-relaxed">
                  Register your college canteen, get a student joining code, and manage
                  menus, live orders, and counter pickups.
                </CardDescription>
              </CardHeader>
              <CardContent className="mt-auto flex flex-col gap-2.5 pt-2 sm:flex-row">
                {authCtx.user ? (
                  <LinkButton
                    href={dashboardHref}
                    variant="secondary"
                    size="lg"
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
                      size="lg"
                      className="w-full justify-between"
                    >
                      <span>Admin Sign Up</span>
                      <ArrowRightIcon className="h-4 w-4" />
                    </LinkButton>
                    <LinkButton
                      href="/login/canteen"
                      variant="outline"
                      size="lg"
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

        <section aria-label="How CampusBite works" className="mt-6 sm:mt-8">
          <div className="grid gap-3 sm:grid-cols-3 sm:gap-4">
            {HOW_IT_WORKS.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.step}
                  className="flex items-start gap-3.5 rounded-2xl border border-stone-200/80 bg-white p-4 shadow-card sm:flex-col sm:gap-3 sm:p-5"
                >
                  <div className="flex shrink-0 items-center gap-2.5 sm:w-full sm:justify-between">
                    <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-stone-100 text-stone-700">
                      <Icon className="h-4 w-4" />
                    </span>
                    <span className="hidden font-mono text-xs font-semibold text-stone-400 sm:inline">
                      {item.step}
                    </span>
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-sm font-semibold text-stone-900">
                      {item.title}
                    </h2>
                    <p className="mt-1 text-xs leading-relaxed text-stone-600">
                      {item.description}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </main>

      <footer className="border-t border-stone-200/80 bg-white">
        <div className="mx-auto flex max-w-5xl flex-col items-start justify-between gap-3 px-4 py-5 text-xs text-stone-500 sm:flex-row sm:items-center sm:px-6">
          <p>
            <span className="font-semibold text-stone-700">CampusBite</span> &middot;
            Campus Canteen Pre-Ordering Platform
          </p>
          <div className="flex items-center gap-4 font-medium text-stone-600">
            <Link href="/login/student" className="hover:text-brand-700 hover:underline">
              Student Sign In
            </Link>
            <Link href="/login/canteen" className="hover:text-brand-700 hover:underline">
              Canteen Admin Sign In
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
