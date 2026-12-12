"use client";

import { useEffect } from "react";
import { Button, LinkButton } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

export default function RootError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[app/error]", { digest: error.digest ?? "none" });
  }, [error]);

  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-stone-50 px-4 py-12">
      <Card className="w-full max-w-md space-y-4 p-6 text-center">
        <p className="font-mono text-xs font-semibold uppercase tracking-widest text-red-600">
          Unexpected Error
        </p>
        <h1 className="text-xl font-bold text-stone-900">
          Something went wrong
        </h1>
        <p className="text-sm text-stone-600">
          An unexpected error interrupted this page. Your account and orders
          remain safe — try reloading this view.
        </p>
        {error.digest ? (
          <p className="font-mono text-[11px] text-stone-400">
            Ref: {error.digest}
          </p>
        ) : null}
        <div className="flex flex-col gap-2 pt-2 sm:flex-row">
          <Button type="button" onClick={reset} className="w-full">
            Try Again
          </Button>
          <LinkButton href="/" variant="outline" className="w-full">
            Home
          </LinkButton>
        </div>
      </Card>
    </main>
  );
}
