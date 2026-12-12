import { NextResponse } from "next/server";
import {
  SELECTED_CANTEEN_COOKIE,
  SELECTED_STUDENT_CANTEEN_COOKIE,
} from "@/lib/canteen/context";
import { createClient } from "@/lib/supabase/server";

export async function POST() {
  const supabase = await createClient();
  await supabase.auth.signOut();

  const response = NextResponse.json({ ok: true });
  response.cookies.delete(SELECTED_CANTEEN_COOKIE);
  response.cookies.delete(SELECTED_STUDENT_CANTEEN_COOKIE);
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}
