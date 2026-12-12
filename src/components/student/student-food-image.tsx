"use client";

import { useState } from "react";
import { UtensilsIcon } from "@/components/ui/icons";
import { cn } from "@/lib/utils";

interface StudentFoodImageProps {
  src: string | null | undefined;
  alt: string;
  className?: string;
  iconClassName?: string;
}

export function StudentFoodImage({
  src,
  alt,
  className,
  iconClassName = "h-6 w-6",
}: StudentFoodImageProps) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div
        aria-label={alt}
        className={cn(
          "flex items-center justify-center rounded-xl border border-stone-200 bg-stone-100 text-stone-400",
          className
        )}
      >
        <UtensilsIcon className={iconClassName} />
      </div>
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt={alt}
      loading="lazy"
      decoding="async"
      onError={() => setFailed(true)}
      className={cn(
        "rounded-xl border border-stone-200 bg-stone-100 object-cover",
        className
      )}
    />
  );
}
