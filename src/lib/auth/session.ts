import type { User } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import {
  resolveSelectedCanteen,
  SELECTED_CANTEEN_COOKIE,
  SELECTED_STUDENT_CANTEEN_COOKIE,
} from "@/lib/canteen/context";
import { createClient } from "@/lib/supabase/server";
import type { UserRole } from "@/types";

export interface ProfileSummary {
  id: string;
  full_name: string;
  email: string;
  college_id: string;
  role: UserRole;
}

export interface CollegeSummary {
  id: string;
  name: string;
}

export interface CanteenSummary {
  id: string;
  name: string;
  is_active: boolean;
}

export type AuthContextStatus =
  | "unauthenticated"
  | "needs_onboarding"
  | "no_canteen_assignment"
  | "ready";

export interface AuthContext {
  status: AuthContextStatus;
  user: User | null;
  profile: ProfileSummary | null;
  college: CollegeSummary | null;
  activeCanteens: CanteenSummary[];
}

/**
 * Resolves the verified authenticated user, database profile, college, and active canteen assignments.
 * Uses supabase.auth.getUser() to validate the session directly with Supabase Auth,
 * runs profile + canteen queries in parallel, and deduplicates repeat calls within a single request.
 */
export const getAuthContext = cache(async (): Promise<AuthContext> => {
  const supabase = await createClient();
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user) {
    return {
      status: "unauthenticated",
      user: null,
      profile: null,
      college: null,
      activeCanteens: [],
    };
  }

  const { data: rawProfile } = await supabase
    .from("profiles")
    .select("id, full_name, email, college_id, role, colleges(id, name)")
    .eq("id", user.id)
    .maybeSingle();

  if (!rawProfile) {
    return {
      status: "needs_onboarding",
      user,
      profile: null,
      college: null,
      activeCanteens: [],
    };
  }

  const profile: ProfileSummary = {
    id: rawProfile.id,
    full_name: rawProfile.full_name,
    email: rawProfile.email,
    college_id: rawProfile.college_id,
    role: rawProfile.role,
  };

  const embeddedCollege = Array.isArray(rawProfile.colleges)
    ? (rawProfile.colleges[0] ?? null)
    : (rawProfile.colleges ?? null);
  const college: CollegeSummary | null = embeddedCollege
    ? { id: embeddedCollege.id, name: embeddedCollege.name }
    : null;

  if (profile.role === "canteen_admin") {
    const { data: staffRows } = await supabase
      .from("canteen_staff")
      .select("canteen_id, canteens(id, name, is_active)")
      .eq("user_id", user.id);

    const activeCanteens: CanteenSummary[] = [];
    for (const row of staffRows ?? []) {
      const canteen = row.canteens as unknown as CanteenSummary | null;
      if (canteen && canteen.is_active) {
        activeCanteens.push(canteen);
      }
    }

    if (activeCanteens.length === 0) {
      return {
        status: "no_canteen_assignment",
        user,
        profile,
        college,
        activeCanteens: [],
      };
    }

    return {
      status: "ready",
      user,
      profile,
      college,
      activeCanteens,
    };
  }

  const { data: studentCanteens } = await supabase
    .from("canteens")
    .select("id, name, is_active")
    .eq("college_id", profile.college_id)
    .eq("is_active", true)
    .order("name", { ascending: true });

  return {
    status: "ready",
    user,
    profile,
    college,
    activeCanteens: (studentCanteens ?? []) as CanteenSummary[],
  };
});

export interface AuthenticatedStudentContext {
  user: User;
  profile: ProfileSummary;
  college: CollegeSummary | null;
  activeCanteens: CanteenSummary[];
  selectedCanteen: CanteenSummary | null;
}

export async function requireStudentContext(
  requestedCanteenId?: string | null
): Promise<AuthenticatedStudentContext> {
  const ctx = await getAuthContext();

  if (ctx.status === "unauthenticated" || !ctx.user) {
    redirect("/login/student");
  }

  if (ctx.status === "needs_onboarding" || !ctx.profile) {
    redirect("/onboarding");
  }

  if (ctx.profile.role === "canteen_admin") {
    if (ctx.status === "no_canteen_assignment") {
      redirect("/unauthorized?reason=no_canteen");
    }
    redirect("/canteen");
  }

  if (ctx.activeCanteens.length === 0) {
    if (requestedCanteenId) {
      redirect("/unauthorized?reason=unauthorized_canteen");
    }
    return {
      user: ctx.user,
      profile: ctx.profile,
      college: ctx.college,
      activeCanteens: [],
      selectedCanteen: null,
    };
  }

  const cookieStore = await cookies();
  const cookieCanteenId = cookieStore.get(SELECTED_STUDENT_CANTEEN_COOKIE)?.value;
  const { authorized, selectedCanteen } = resolveSelectedCanteen(
    ctx.activeCanteens,
    requestedCanteenId,
    cookieCanteenId
  );

  if (!authorized || !selectedCanteen) {
    redirect("/unauthorized?reason=unauthorized_canteen");
  }

  return {
    user: ctx.user,
    profile: ctx.profile,
    college: ctx.college,
    activeCanteens: ctx.activeCanteens,
    selectedCanteen,
  };
}

export interface AuthenticatedCanteenAdminContext {
  user: User;
  profile: ProfileSummary;
  college: CollegeSummary | null;
  activeCanteens: CanteenSummary[];
  selectedCanteen: CanteenSummary;
}

export async function requireCanteenAdminContext(
  requestedCanteenId?: string | null
): Promise<AuthenticatedCanteenAdminContext> {
  const ctx = await getAuthContext();

  if (ctx.status === "unauthenticated" || !ctx.user) {
    redirect("/login/canteen");
  }

  if (ctx.status === "needs_onboarding" || !ctx.profile) {
    redirect("/onboarding");
  }

  if (ctx.profile.role !== "canteen_admin") {
    redirect("/student");
  }

  if (ctx.status === "no_canteen_assignment" || ctx.activeCanteens.length === 0) {
    redirect("/unauthorized?reason=no_canteen");
  }

  const cookieStore = await cookies();
  const cookieCanteenId = cookieStore.get(SELECTED_CANTEEN_COOKIE)?.value;
  const { authorized, selectedCanteen } = resolveSelectedCanteen(
    ctx.activeCanteens,
    requestedCanteenId,
    cookieCanteenId
  );

  if (!authorized || !selectedCanteen) {
    redirect("/unauthorized?reason=unauthorized_canteen");
  }

  return {
    user: ctx.user,
    profile: ctx.profile,
    college: ctx.college,
    activeCanteens: ctx.activeCanteens,
    selectedCanteen,
  };
}
