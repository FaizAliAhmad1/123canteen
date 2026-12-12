import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { ArrowRightIcon, MonitorIcon, SmartphoneIcon } from "@/components/ui/icons";

interface PortalSelectorProps {
  mode: "login" | "register";
}

export function PortalSelector({ mode }: PortalSelectorProps) {
  const isRegister = mode === "register";
  const studentHref = isRegister ? "/register/student" : "/login/student";
  const canteenHref = isRegister ? "/register/canteen" : "/login/canteen";

  return (
    <div className="space-y-3">
      <Link
        href={studentHref}
        className="group flex items-center justify-between gap-3 rounded-2xl border border-stone-200 bg-white p-4 transition hover:border-brand-300 hover:bg-brand-50/40"
      >
        <div className="flex items-start gap-3">
          <span className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
            <SmartphoneIcon className="h-5 w-5" />
          </span>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-sm font-bold text-stone-900">
                {isRegister ? "Student Sign Up" : "Student Sign In"}
              </span>
              <Badge tone="brand">Student</Badge>
            </div>
            <p className="mt-0.5 text-xs text-stone-600">
              {isRegister
                ? "Create a student account with your campus joining code."
                : "Browse campus menus, place pre-orders, and collect with tokens."}
            </p>
          </div>
        </div>
        <ArrowRightIcon className="h-4 w-4 shrink-0 text-stone-400 transition group-hover:translate-x-0.5 group-hover:text-brand-700" />
      </Link>

      <Link
        href={canteenHref}
        className="group flex items-center justify-between gap-3 rounded-2xl border border-stone-200 bg-white p-4 transition hover:border-stone-400 hover:bg-stone-50"
      >
        <div className="flex items-start gap-3">
          <span className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-stone-100 text-stone-800">
            <MonitorIcon className="h-5 w-5" />
          </span>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-sm font-bold text-stone-900">
                {isRegister ? "Canteen Admin Sign Up" : "Canteen Admin Sign In"}
              </span>
              <Badge tone="neutral">Canteen Admin</Badge>
            </div>
            <p className="mt-0.5 text-xs text-stone-600">
              {isRegister
                ? "Register your college canteen and generate a student joining code."
                : "Manage live orders, menu items, timings, and counter pickups."}
            </p>
          </div>
        </div>
        <ArrowRightIcon className="h-4 w-4 shrink-0 text-stone-400 transition group-hover:translate-x-0.5 group-hover:text-stone-900" />
      </Link>

      <div className="border-t border-stone-200 pt-3 text-center text-xs text-stone-600">
        {isRegister ? (
          <>
            Already have an account?{" "}
            <Link
              href="/login"
              className="font-semibold text-brand-700 hover:text-brand-800 hover:underline"
            >
              Choose Sign In Portal
            </Link>
          </>
        ) : (
          <>
            New to CampusBite?{" "}
            <Link
              href="/register"
              className="font-semibold text-brand-700 hover:text-brand-800 hover:underline"
            >
              Choose Sign Up Portal
            </Link>
          </>
        )}
      </div>
    </div>
  );
}
