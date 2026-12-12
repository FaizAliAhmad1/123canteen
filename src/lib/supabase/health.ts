import { getSupabasePublicConfig } from "@/lib/env";
import type { SupabaseHealthResult } from "@/types";

interface GoTrueHealthPayload {
  name?: string;
  version?: string;
  description?: string;
}

/**
 * Performs a read-only connectivity check against the Supabase Auth health endpoint.
 * Does not query or modify any database tables.
 */
export async function checkSupabaseConnection(): Promise<SupabaseHealthResult> {
  const checkedAt = new Date().toISOString();
  const config = getSupabasePublicConfig();

  if (!config) {
    return {
      configured: false,
      connected: false,
      status: "not_configured",
      projectHost: null,
      authServiceVersion: null,
      checkedAt,
      message:
        "Supabase environment variables are not set. Add NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY to .env.local.",
    };
  }

  let projectHost: string | null = null;
  try {
    projectHost = new URL(config.url).host;
  } catch {
    return {
      configured: false,
      connected: false,
      status: "error",
      projectHost: null,
      authServiceVersion: null,
      checkedAt,
      message: "NEXT_PUBLIC_SUPABASE_URL is not a valid URL.",
    };
  }

  try {
    const endpoint = new URL("/auth/v1/health", config.url).toString();
    const response = await fetch(endpoint, {
      method: "GET",
      headers: {
        apikey: config.publishableKey,
      },
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    });

    if (!response.ok) {
      return {
        configured: true,
        connected: false,
        status: "error",
        projectHost,
        authServiceVersion: null,
        checkedAt,
        message: `Supabase health check returned HTTP ${response.status}.`,
      };
    }

    const payload = (await response.json()) as GoTrueHealthPayload;

    return {
      configured: true,
      connected: true,
      status: "connected",
      projectHost,
      authServiceVersion: payload.version ?? null,
      checkedAt,
      message: "Connected to Supabase project successfully (read-only health check).",
    };
  } catch {
    return {
      configured: true,
      connected: false,
      status: "unreachable",
      projectHost,
      authServiceVersion: null,
      checkedAt,
      message: "Unable to reach Supabase project endpoint.",
    };
  }
}
