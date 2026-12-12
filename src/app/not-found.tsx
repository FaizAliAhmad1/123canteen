import { BrandMark } from "@/components/layout/brand-mark";
import { LinkButton } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

export default function NotFound() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-stone-50 px-4 py-12">
      <div className="mb-6">
        <BrandMark />
      </div>
      <Card className="w-full max-w-md space-y-4 p-6 text-center">
        <p className="font-mono text-xs font-semibold uppercase tracking-widest text-brand-600">
          404 &middot; Page Not Found
        </p>
        <h1 className="text-xl font-bold text-stone-900">
          We couldn&apos;t find that page
        </h1>
        <p className="text-sm text-stone-600">
          The link may be outdated or the requested record does not exist.
        </p>
        <div className="flex flex-col gap-2 pt-2 sm:flex-row">
          <LinkButton href="/" variant="primary" className="w-full">
            Return Home
          </LinkButton>
          <LinkButton href="/login" variant="outline" className="w-full">
            Sign In
          </LinkButton>
        </div>
      </Card>
    </main>
  );
}
