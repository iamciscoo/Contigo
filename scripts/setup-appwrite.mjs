import fs from "node:fs";
import path from "node:path";
import {
  Client,
  Databases,
  DatabasesIndexType,
  OrderBy,
  Permission,
  Role,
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
const databases = new Databases(client);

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

async function waitForAttributes(collectionId) {
  for (let attempt = 0; attempt < 30; attempt++) {
    const col = await databases.getCollection({ databaseId, collectionId });
    const pending = (col.attributes ?? []).filter(
      (a) => a.status !== "available"
    );
    if (pending.length === 0) return;
    await new Promise((r) => setTimeout(r, 1000));
  }
}

// shortcut: Appwrite Realtime requires read("any") on party collections for guest subscribers;
// all writes stay strictly server-only via APPWRITE_API_KEY. Upgrade to Appwrite Auth + Teams if stricter room access is needed.
const REALTIME_READ_ONLY = [Permission.read(Role.any())];
const SERVER_ONLY = [];

const SCHEMA = [
  {
    id: "parties",
    name: "Parties",
    permissions: REALTIME_READ_ONLY,
    attributes: [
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
    attributes: [
      { type: "string", key: "party_code", size: 16, required: true },
      { type: "string", key: "client_id", size: 100, required: true },
      { type: "string", key: "display_name", size: 64, required: true },
      { type: "boolean", key: "is_host", required: false, xdefault: false },
      { type: "boolean", key: "ready_to_play", required: false, xdefault: false },
      { type: "integer", key: "last_seen_ms", required: true },
    ],
    indexes: [
      {
        key: "idx_participants_party_seen",
        attributes: ["party_code", "last_seen_ms"],
        orders: [OrderBy.Asc, OrderBy.Desc],
      },
    ],
  },
  {
    id: "party_messages",
    name: "Party Messages",
    permissions: REALTIME_READ_ONLY,
    attributes: [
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
        attributes: ["party_code", "seq_id"],
        orders: [OrderBy.Asc, OrderBy.Desc],
      },
    ],
  },
  {
    id: "watch_progress",
    name: "Watch Progress",
    permissions: SERVER_ONLY,
    attributes: [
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
        attributes: ["client_id", "updated_at_ms"],
        orders: [OrderBy.Asc, OrderBy.Desc],
      },
    ],
  },
  {
    id: "favorites",
    name: "Favorites",
    permissions: SERVER_ONLY,
    attributes: [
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
        attributes: ["client_id", "created_at_ms"],
        orders: [OrderBy.Asc, OrderBy.Desc],
      },
    ],
  },
];

async function main() {
  console.log(`Provisioning Appwrite database "${databaseId}" at ${endpoint}...`);
  await ignoreConflict(
    () => databases.create({ databaseId, name: "Contigo" }),
    `database:${databaseId}`
  );

  for (const col of SCHEMA) {
    await ignoreConflict(
      () =>
        databases.createCollection({
          databaseId,
          collectionId: col.id,
          name: col.name,
          permissions: col.permissions,
          documentSecurity: false,
          enabled: true,
        }),
      `collection:${col.id}`
    );

    for (const attr of col.attributes) {
      await ignoreConflict(async () => {
        if (attr.type === "string") {
          await databases.createStringAttribute({
            databaseId,
            collectionId: col.id,
            key: attr.key,
            size: attr.size,
            required: attr.required,
            xdefault: attr.xdefault ?? undefined,
          });
        } else if (attr.type === "integer") {
          await databases.createIntegerAttribute({
            databaseId,
            collectionId: col.id,
            key: attr.key,
            required: attr.required,
            xdefault: attr.xdefault ?? undefined,
          });
        } else if (attr.type === "float") {
          await databases.createFloatAttribute({
            databaseId,
            collectionId: col.id,
            key: attr.key,
            required: attr.required,
            xdefault: attr.xdefault ?? undefined,
          });
        } else if (attr.type === "boolean") {
          await databases.createBooleanAttribute({
            databaseId,
            collectionId: col.id,
            key: attr.key,
            required: attr.required,
            xdefault: attr.xdefault ?? undefined,
          });
        }
      }, `${col.id}.${attr.key}`);
    }

    if (col.indexes.length > 0) {
      await waitForAttributes(col.id);
      for (const idx of col.indexes) {
        await ignoreConflict(
          () =>
            databases.createIndex({
              databaseId,
              collectionId: col.id,
              key: idx.key,
              type: DatabasesIndexType.Key,
              attributes: idx.attributes,
              orders: idx.orders,
            }),
          `index:${col.id}.${idx.key}`
        );
      }
    }
  }

  console.log("Appwrite schema ready.");
}

main().catch((err) => {
  console.error("Appwrite setup failed:", err);
  process.exit(1);
});
