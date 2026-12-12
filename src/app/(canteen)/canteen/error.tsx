"use client";

import { useEffect } from "react";
import { Button, LinkButton } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

export default function CanteenError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[canteen/error]", { digest: error.digest ?? "none" });
  }, [error]);

  return (
    <div className="mx-auto max-w-lg py-10">
      <Card className="space-y-4 p-6 text-center">
        <h1 className="text-lg font-bold text-stone-900">
          Couldn&apos;t load canteen workspace
        </h1>
        <p className="text-sm text-stone-600">
          A temporary error prevented loading this page. Existing orders and
          payments remain intact in Supabase.
        </p>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Button type="button" onClick={reset} className="w-full">
            Retry
          </Button>
          <LinkButton href="/canteen" variant="outline" className="w-full">
            Canteen Dashboard
          </LinkButton>
        </div>
      </Card>
    </div>
  );
}
