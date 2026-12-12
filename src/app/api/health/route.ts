import { NextResponse } from "next/server";
import { checkSupabaseConnection } from "@/lib/supabase/health";

export const dynamic = "force-dynamic";

export async function GET() {
  const supabase = await checkSupabaseConnection();

  return NextResponse.json({
    ok: true,
    app: "campus-bite-canteen",
    supabase,
  });
}
