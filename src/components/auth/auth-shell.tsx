import Link from "next/link";
import type { ReactNode } from "react";
import { BrandMark } from "@/components/layout/brand-mark";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

interface AuthShellProps {
  title: string;
  description: string;
  children: ReactNode;
  badge?: ReactNode;
  footer?: ReactNode;
  topAction?: ReactNode;
}

export function AuthShell({
  title,
  description,
  children,
  badge,
  footer,
  topAction,
}: AuthShellProps) {
  return (
    <div className="min-h-screen bg-stone-50 px-4 py-6 sm:px-6 sm:py-10">
      <div className="mx-auto w-full max-w-md space-y-5">
        <div className="flex items-center justify-between">
          <BrandMark href="/" subtitle="Campus Canteen" />
          {topAction ?? (
            <Link
              href="/"
              className="inline-flex min-h-[36px] shrink-0 items-center text-xs font-medium text-stone-600 underline decoration-stone-300 underline-offset-4 hover:text-stone-900"
            >
              Back to Home
            </Link>
          )}
        </div>

        <Card className="border-stone-200/90 shadow-soft">
          <CardHeader className="pb-4">
            {badge ? <div className="mb-2">{badge}</div> : null}
            <CardTitle className="text-xl font-bold tracking-tight text-stone-900">
              {title}
            </CardTitle>
            <CardDescription>{description}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">{children}</CardContent>
        </Card>

        {footer ? (
          <div className="text-center text-xs text-stone-600">{footer}</div>
        ) : null}
      </div>
    </div>
  );
}
