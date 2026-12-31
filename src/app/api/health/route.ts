import { NextResponse } from "next/server";
import { isAppwriteRealtimeConfigured } from "@/lib/appwrite-config";
import { checkStorageHealth } from "@/lib/store";
import { isSupabaseRealtimeConfigured } from "@/lib/supabase";
import { isTmdbConfigured } from "@/lib/tmdb";

export const dynamic = "force-dynamic";

export async function GET() {
  const storage = await checkStorageHealth();

  return NextResponse.json({
    ok: storage.reachable,
    storageBackend: storage.backend,
    databaseConfigured: storage.configured,
    databaseReachable: storage.reachable,
    tmdbConfigured: isTmdbConfigured(),
    appwriteRealtimeConfigured: isAppwriteRealtimeConfigured(),
    supabaseRealtimeConfigured: isSupabaseRealtimeConfigured(),
  });
}
