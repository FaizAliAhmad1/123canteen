import { cookies } from "next/headers";
import type { NextResponse } from "next/server";
import {
  getAuthContext,
  type CanteenSummary,
  type CollegeSummary,
  type ProfileSummary,
} from "@/lib/auth/session";
import { noStoreJson } from "@/lib/canteen/api-auth";
import {
  resolveSelectedCanteen,
  SELECTED_STUDENT_CANTEEN_COOKIE,
} from "@/lib/canteen/context";
import { createClient } from "@/lib/supabase/server";

export type StudentApiAuthResult =
  | {
      ok: true;
      supabase: Awaited<ReturnType<typeof createClient>>;
      userId: string;
      profile: ProfileSummary;
      college: CollegeSummary | null;
      activeCanteens: CanteenSummary[];
      selectedCanteen: CanteenSummary | null;
    }
  | { ok: false; response: NextResponse };

export async function requireStudentApiAuth(options?: {
  requestedCanteenId?: string | null;
  requireSelectedCanteen?: boolean;
}): Promise<StudentApiAuthResult> {
  const ctx = await getAuthContext();

  if (ctx.status === "unauthenticated" || !ctx.user) {
    return {
      ok: false,
      response: noStoreJson({ error: "Authentication required." }, 401),
    };
  }

  if (ctx.status !== "ready" || ctx.profile?.role !== "student") {
    return {
      ok: false,
      response: noStoreJson(
        { error: "Student account with completed college onboarding required." },
        403
      ),
    };
  }

  const requestedCanteenId = options?.requestedCanteenId ?? null;

  if (ctx.activeCanteens.length === 0) {
    if (requestedCanteenId || options?.requireSelectedCanteen) {
      return {
        ok: false,
        response: noStoreJson(
          { error: "No active canteen is available for your college." },
          options?.requestedCanteenId ? 403 : 404
        ),
      };
    }

    const supabase = await createClient();
    return {
      ok: true,
      supabase,
      userId: ctx.user.id,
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
    return {
      ok: false,
      response: noStoreJson(
        { error: "You are not authorized to access the requested canteen." },
        403
      ),
    };
  }

  const supabase = await createClient();
  return {
    ok: true,
    supabase,
    userId: ctx.user.id,
    profile: ctx.profile,
    college: ctx.college,
    activeCanteens: ctx.activeCanteens,
    selectedCanteen,
  };
}

export async function signMenuImageUrls<T extends { image_url: string | null }>(
  supabase: Awaited<ReturnType<typeof createClient>>,
  items: T[]
): Promise<Array<T & { signed_image_url: string | null }>> {
  const storagePaths = Array.from(
    new Set(
      items
        .map((item) => item.image_url)
        .filter(
          (path): path is string =>
            typeof path === "string" &&
            path.length > 0 &&
            !path.startsWith("http://") &&
            !path.startsWith("https://")
        )
    )
  );

  const signedByPath = new Map<string, string>();
  if (storagePaths.length > 0) {
    const { data: signedList } = await supabase.storage
      .from("menu-images")
      .createSignedUrls(storagePaths, 3600);

    for (const entry of signedList ?? []) {
      if (entry.path && entry.signedUrl) {
        signedByPath.set(entry.path, entry.signedUrl);
      }
    }
  }

  return items.map((item) => ({
    ...item,
    signed_image_url: item.image_url
      ? item.image_url.startsWith("http://") || item.image_url.startsWith("https://")
        ? item.image_url
        : signedByPath.get(item.image_url) ?? null
      : null,
  }));
}
