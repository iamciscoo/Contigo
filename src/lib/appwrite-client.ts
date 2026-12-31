"use client";

import { Client, Realtime } from "appwrite";
import {
  getAppwriteDatabaseId,
  getAppwriteEndpoint,
  getAppwriteProjectId,
  isAppwriteRealtimeConfigured,
} from "./appwrite-config";

interface AppwriteBrowserHandle {
  client: Client;
  realtime: Realtime;
  databaseId: string;
}

let cachedHandle: AppwriteBrowserHandle | null = null;

export { isAppwriteRealtimeConfigured };

export function getAppwriteBrowserRealtime(): AppwriteBrowserHandle | null {
  if (!isAppwriteRealtimeConfigured()) return null;
  if (!cachedHandle) {
    const client = new Client()
      .setEndpoint(getAppwriteEndpoint())
      .setProject(getAppwriteProjectId());
    cachedHandle = {
      client,
      realtime: new Realtime(client),
      databaseId: getAppwriteDatabaseId(),
    };
  }
  return cachedHandle;
}
