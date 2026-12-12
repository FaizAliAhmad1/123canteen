export type { Database, Enums, Json, Tables, TablesInsert, TablesUpdate } from "./database";

export type UserRole = "student" | "canteen_admin";

export interface NavItem {
  label: string;
  href: string;
  description?: string;
}

export interface SupabaseHealthResult {
  configured: boolean;
  connected: boolean;
  status: "connected" | "not_configured" | "unreachable" | "error";
  projectHost: string | null;
  authServiceVersion: string | null;
  checkedAt: string;
  message: string;
}
