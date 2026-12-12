import type { UserRole } from "@/types";

/**
 * Validates that a redirect target is a safe local relative path on this origin.
 * Rejects protocol-relative URLs (//evil.com), external origins, and backslashes.
 */
export function sanitizeRedirectPath(
  rawPath: string | null | undefined,
  fallback = "/"
): string {
  if (!rawPath) {
    return fallback;
  }

  const trimmed = rawPath.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.includes("\\")) {
    return fallback;
  }

  try {
    const parsed = new URL(trimmed, "http://localhost");
    if (parsed.origin !== "http://localhost") {
      return fallback;
    }

    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return fallback;
  }
}

/**
 * Resolves the safe post-login destination for a given role and optional requested path.
 */
export function resolveRoleDestination(
  role: UserRole,
  requestedPath: string | null | undefined,
  hasActiveCanteen: boolean
): string {
  if (role === "canteen_admin") {
    if (!hasActiveCanteen) {
      return "/unauthorized?reason=no_canteen";
    }
    const candidate = sanitizeRedirectPath(requestedPath, "/canteen");
    return candidate.startsWith("/canteen") ? candidate : "/canteen";
  }

  const candidate = sanitizeRedirectPath(requestedPath, "/student");
  return candidate.startsWith("/student") ? candidate : "/student";
}
