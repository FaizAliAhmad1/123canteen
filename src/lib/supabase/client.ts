import { createBrowserClient } from "@supabase/ssr";
import { requireSupabasePublicConfig } from "@/lib/env";
import type { Database } from "@/types/database";

/**
 * Creates a Supabase client for Client Components ('use client').
 * Uses @supabase/ssr's singleton browser client with the public publishable key.
 */
export function createClient() {
  const { url, publishableKey } = requireSupabasePublicConfig();

  return createBrowserClient<Database>(url, publishableKey);
}
