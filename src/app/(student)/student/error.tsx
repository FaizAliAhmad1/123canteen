"use client";

import { useEffect } from "react";
import { Button, LinkButton } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

export default function StudentError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[student/error]", { digest: error.digest ?? "none" });
  }, [error]);

  return (
    <div className="mx-auto max-w-md py-8">
      <Card className="space-y-4 p-6 text-center">
        <h1 className="text-lg font-bold text-stone-900">
          Couldn&apos;t load this student view
        </h1>
        <p className="text-sm text-stone-600">
          Please check your internet connection and retry. Your cart and active
          orders are preserved.
        </p>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Button type="button" onClick={reset} className="w-full">
            Retry
          </Button>
          <LinkButton href="/student" variant="outline" className="w-full">
            Back to Menu
          </LinkButton>
        </div>
      </Card>
    </div>
  );
}
