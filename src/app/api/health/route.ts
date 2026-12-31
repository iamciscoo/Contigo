import { NextResponse } from "next/server";
import { getPool, isDatabaseConfigured } from "@/lib/db";
import { isSupabaseRealtimeConfigured } from "@/lib/supabase";
import { isTmdbConfigured } from "@/lib/tmdb";

export const dynamic = "force-dynamic";

export async function GET() {
  const databaseConfigured = isDatabaseConfigured();
  let databaseReachable = false;

  if (databaseConfigured) {
    try {
      await getPool().query("SELECT 1");
      databaseReachable = true;
    } catch {
      databaseReachable = false;
    }
  }

  return NextResponse.json({
    ok: databaseReachable,
    databaseConfigured,
    databaseReachable,
    tmdbConfigured: isTmdbConfigured(),
    supabaseRealtimeConfigured: isSupabaseRealtimeConfigured(),
  });
}
