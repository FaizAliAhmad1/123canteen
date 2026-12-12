import Link from "next/link";
import { UtensilsIcon } from "@/components/ui/icons";

interface BrandMarkProps {
  href?: string;
  subtitle?: string;
}

export function BrandMark({ href = "/", subtitle = "Campus Canteen" }: BrandMarkProps) {
  return (
    <Link href={href} className="group inline-flex min-w-0 items-center gap-2.5">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-600 text-white shadow-sm transition-transform group-hover:scale-[1.03]">
        <UtensilsIcon className="h-5 w-5" />
      </span>
      <span className="flex min-w-0 flex-col leading-tight">
        <span className="truncate text-sm font-bold tracking-tight text-stone-900 sm:text-base">
          CampusBite
        </span>
        <span className="truncate text-[11px] font-medium text-stone-500">
          {subtitle}
        </span>
      </span>
    </Link>
  );
}
