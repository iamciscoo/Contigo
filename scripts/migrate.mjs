import fs from "node:fs";
import path from "node:path";
import pg from "pg";

const envPath = path.resolve(process.cwd(), ".env.local");
if (!process.env.DATABASE_URL && fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const match = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (match && !process.env[match[1]]) {
      process.env[match[1]] = match[2].trim();
    }
  }
}

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  console.error("DATABASE_URL is not set in environment or .env.local");
  process.exit(1);
}

const sql = fs.readFileSync(
  path.resolve(process.cwd(), "supabase/migrations/001_init.sql"),
  "utf8"
);

const client = new pg.Client({ connectionString });
await client.connect();
try {
  await client.query(sql);
  console.log("Migration 001_init.sql applied successfully.");
} finally {
  await client.end();
}
