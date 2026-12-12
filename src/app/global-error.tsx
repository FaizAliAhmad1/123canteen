"use client";

import { useEffect } from "react";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[app/global-error]", { digest: error.digest ?? "none" });
  }, [error]);

  return (
    <html lang="en">
      <body className="flex min-h-screen items-center justify-center bg-stone-50 px-4 text-stone-900">
        <div className="w-full max-w-md rounded-2xl border border-stone-200 bg-white p-6 text-center shadow-sm">
          <p className="font-mono text-xs font-semibold uppercase tracking-widest text-red-600">
            Application Error
          </p>
          <h1 className="mt-2 text-xl font-bold">
            Unable to display CampusBite right now
          </h1>
          <p className="mt-2 text-sm text-stone-600">
            Please reload the page to reconnect cleanly.
          </p>
          <button
            type="button"
            onClick={reset}
            className="mt-5 inline-flex h-10 items-center justify-center rounded-xl bg-stone-900 px-5 text-sm font-medium text-white hover:bg-stone-800"
          >
            Reload Application
          </button>
        </div>
      </body>
    </html>
  );
}
