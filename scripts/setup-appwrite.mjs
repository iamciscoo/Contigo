import fs from "node:fs";
import path from "node:path";
import {
  Client,
  OrderBy,
  Permission,
  Role,
  TablesDB,
  TablesDBIndexType,
} from "node-appwrite";

function loadEnvLocal() {
  const envPath = path.join(process.cwd(), ".env.local");
  if (!fs.existsSync(envPath)) return;
  const raw = fs.readFileSync(envPath, "utf8");
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed
      .slice(eq + 1)
      .trim()
      .replace(/^["']|["']$/g, "");
    if (!process.env[key] && val) {
      process.env[key] = val;
    }
  }
}

loadEnvLocal();

const endpoint = (process.env.NEXT_PUBLIC_APPWRITE_ENDPOINT ?? "").trim();
const projectId = (process.env.NEXT_PUBLIC_APPWRITE_PROJECT_ID ?? "").trim();
const apiKey = (process.env.APPWRITE_API_KEY ?? "").trim();
const databaseId =
  (process.env.NEXT_PUBLIC_APPWRITE_DATABASE_ID ?? "contigo").trim() ||
  "contigo";

if (!endpoint || !projectId || !apiKey) {
  console.error(
    "Missing Appwrite credentials. Set NEXT_PUBLIC_APPWRITE_ENDPOINT, NEXT_PUBLIC_APPWRITE_PROJECT_ID, and APPWRITE_API_KEY in .env.local or your environment."
  );
  process.exit(1);
}

const client = new Client()
  .setEndpoint(endpoint)
  .setProject(projectId)
  .setKey(apiKey);
const tablesDb = new TablesDB(client);

async function ignoreConflict(fn, label) {
  try {
    await fn();
    console.log(`[ok] created ${label}`);
  } catch (err) {
    if (err && (err.code === 409 || String(err.message).includes("already exists"))) {
      console.log(`[skip] ${label} already exists`);
      return;
    }
    throw err;
  }
}

async function waitForColumns(tableId) {
  for (let attempt = 0; attempt < 30; attempt++) {
    const tbl = await tablesDb.getTable({ databaseId, tableId });
    const pending = (tbl.columns ?? []).filter(
      (c) => c.status !== "available"
    );
    if (pending.length === 0) return;
    await new Promise((r) => setTimeout(r, 1000));
  }
}

// shortcut: Appwrite Realtime requires read("any") on party tables for guest subscribers;
// all writes stay strictly server-only via APPWRITE_API_KEY. Upgrade to Appwrite Auth + Teams if stricter room access is needed.
const REALTIME_READ_ONLY = [Permission.read(Role.any())];
const SERVER_ONLY = [];

const SCHEMA = [
  {
    id: "parties",
    name: "Parties",
    permissions: REALTIME_READ_ONLY,
    columns: [
      { type: "string", key: "code", size: 16, required: true },
      { type: "string", key: "media_type", size: 16, required: true },
      { type: "integer", key: "tmdb_id", required: true },
      { type: "string", key: "title", size: 200, required: true },
      { type: "string", key: "poster_path", size: 255, required: false },
      { type: "string", key: "backdrop_path", size: 255, required: false },
      { type: "integer", key: "season", required: false, xdefault: 1 },
      { type: "integer", key: "episode", required: false, xdefault: 1 },
      { type: "boolean", key: "started", required: false, xdefault: false },
      { type: "boolean", key: "is_playing", required: false, xdefault: false },
      { type: "float", key: "position_sec", required: false, xdefault: 0 },
      { type: "float", key: "duration_sec", required: false, xdefault: 0 },
      { type: "integer", key: "state_updated_at", required: true },
      { type: "integer", key: "revision", required: false, xdefault: 1 },
      { type: "string", key: "updated_by", size: 64, required: true },
      { type: "string", key: "actor_client_id", size: 100, required: false },
      { type: "string", key: "host_client_id", size: 100, required: true },
      { type: "string", key: "host_name", size: 64, required: true },
    ],
    indexes: [],
  },
  {
    id: "party_participants",
    name: "Party Participants",
    permissions: REALTIME_READ_ONLY,
    columns: [
      { type: "string", key: "party_code", size: 16, required: true },
      { type: "string", key: "client_id", size: 100, required: true },
      { type: "string", key: "display_name", size: 64, required: true },
      { type: "boolean", key: "is_host", required: false, xdefault: false },
      { type: "boolean", key: "is_admin", required: false, xdefault: false },
      { type: "boolean", key: "control_requested", required: false, xdefault: false },
      { type: "boolean", key: "ready_to_play", required: false, xdefault: false },
      { type: "integer", key: "last_seen_ms", required: true },
    ],
    indexes: [
      {
        key: "idx_participants_party_seen",
        columns: ["party_code", "last_seen_ms"],
        orders: [OrderBy.Asc, OrderBy.Desc],
      },
    ],
  },
  {
    id: "party_messages",
    name: "Party Messages",
    permissions: REALTIME_READ_ONLY,
    columns: [
      { type: "string", key: "party_code", size: 16, required: true },
      { type: "string", key: "client_id", size: 100, required: true },
      { type: "string", key: "display_name", size: 64, required: true },
      { type: "string", key: "body", size: 600, required: true },
      { type: "string", key: "kind", size: 16, required: true },
      { type: "integer", key: "seq_id", required: true },
    ],
    indexes: [
      {
        key: "idx_messages_party_seq",
        columns: ["party_code", "seq_id"],
        orders: [OrderBy.Asc, OrderBy.Desc],
      },
    ],
  },
  {
    id: "watch_progress",
    name: "Watch Progress",
    permissions: SERVER_ONLY,
    columns: [
      { type: "string", key: "client_id", size: 100, required: true },
      { type: "string", key: "media_type", size: 16, required: true },
      { type: "integer", key: "tmdb_id", required: true },
      { type: "string", key: "title", size: 200, required: true },
      { type: "string", key: "backdrop_path", size: 255, required: false },
      { type: "string", key: "poster_path", size: 255, required: false },
      { type: "integer", key: "season", required: false, xdefault: 1 },
      { type: "integer", key: "episode", required: false, xdefault: 1 },
      { type: "float", key: "position_sec", required: false, xdefault: 0 },
      { type: "float", key: "duration_sec", required: false, xdefault: 0 },
      { type: "integer", key: "updated_at_ms", required: true },
    ],
    indexes: [
      {
        key: "idx_progress_client_updated",
        columns: ["client_id", "updated_at_ms"],
        orders: [OrderBy.Asc, OrderBy.Desc],
      },
    ],
  },
  {
    id: "favorites",
    name: "Favorites",
    permissions: SERVER_ONLY,
    columns: [
      { type: "string", key: "client_id", size: 100, required: true },
      { type: "string", key: "media_type", size: 16, required: true },
      { type: "integer", key: "tmdb_id", required: true },
      { type: "string", key: "title", size: 200, required: true },
      { type: "string", key: "poster_path", size: 255, required: false },
      { type: "string", key: "backdrop_path", size: 255, required: false },
      { type: "float", key: "vote_average", required: false },
      { type: "string", key: "release_year", size: 16, required: false },
      { type: "integer", key: "created_at_ms", required: true },
    ],
    indexes: [
      {
        key: "idx_favorites_client_created",
        columns: ["client_id", "created_at_ms"],
        orders: [OrderBy.Asc, OrderBy.Desc],
      },
    ],
  },
];

async function main() {
  console.log(`Provisioning Appwrite TablesDB "${databaseId}" at ${endpoint}...`);
  try {
    await tablesDb.get({ databaseId });
    console.log(`[skip] database:${databaseId} already exists`);
  } catch (err) {
    if (err && err.code === 404) {
      await tablesDb.create({ databaseId, name: "Contigo" });
      console.log(`[ok] created database:${databaseId}`);
    } else {
      throw err;
    }
  }

  for (const tbl of SCHEMA) {
    await ignoreConflict(
      () =>
        tablesDb.createTable({
          databaseId,
          tableId: tbl.id,
          name: tbl.name,
          permissions: tbl.permissions,
          rowSecurity: false,
          enabled: true,
        }),
      `table:${tbl.id}`
    );

    for (const col of tbl.columns) {
      await ignoreConflict(async () => {
        if (col.type === "string") {
          await tablesDb.createStringColumn({
            databaseId,
            tableId: tbl.id,
            key: col.key,
            size: col.size,
            required: col.required,
            xdefault: col.xdefault ?? undefined,
          });
        } else if (col.type === "integer") {
          await tablesDb.createIntegerColumn({
            databaseId,
            tableId: tbl.id,
            key: col.key,
            required: col.required,
            xdefault: col.xdefault ?? undefined,
          });
        } else if (col.type === "float") {
          await tablesDb.createFloatColumn({
            databaseId,
            tableId: tbl.id,
            key: col.key,
            required: col.required,
            xdefault: col.xdefault ?? undefined,
          });
        } else if (col.type === "boolean") {
          await tablesDb.createBooleanColumn({
            databaseId,
            tableId: tbl.id,
            key: col.key,
            required: col.required,
            xdefault: col.xdefault ?? undefined,
          });
        }
      }, `${tbl.id}.${col.key}`);
    }

    if (tbl.indexes.length > 0) {
      await waitForColumns(tbl.id);
      for (const idx of tbl.indexes) {
        await ignoreConflict(
          () =>
            tablesDb.createIndex({
              databaseId,
              tableId: tbl.id,
              key: idx.key,
              type: TablesDBIndexType.Key,
              columns: idx.columns,
              orders: idx.orders,
            }),
          `index:${tbl.id}.${idx.key}`
        );
      }
    }
  }

  console.log("Appwrite TablesDB schema ready.");
}

main().catch((err) => {
  console.error("Appwrite setup failed:", err);
  process.exit(1);
});
