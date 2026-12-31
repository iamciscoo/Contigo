# Contigo

Watch movies and series together in real-time sync using TMDB metadata, BeamCube streaming embeds (`https://embed.beamcube.top`), Dockerized PostgreSQL + Next.js locally, and Supabase + Vercel in production.

## Quick Start with Full Docker Stack

1. Copy `.env.example` to `.env.local` and set `TMDB_READ_ACCESS_TOKEN` (or `TMDB_API_KEY`) from [TMDB API Settings](https://www.themoviedb.org/settings/api).
2. Build and start both PostgreSQL and the Contigo web app in Docker:
   ```bash
   npm run docker:up
   ```
3. Open [http://localhost:3005](http://localhost:3005) (override with `APP_PORT=3000 docker compose up -d`).
4. Start a private Watch Party, copy the invite link, and open it in a second tab or device: everyone presses Play to start together, any pause stops immediately for the whole room, and resuming continues right from that timestamp.

## Local Node Dev (with Docker Postgres only)

```bash
npm run db:up
npm run db:migrate
npm run dev -- -p 3005
```

## Production Deployment (Supabase + Vercel)

1. Create a Supabase project and apply `supabase/migrations/001_init.sql` and `supabase/migrations/002_ready_sync.sql` in the Supabase SQL Editor (or run `DATABASE_URL="<supabase-uri>" npm run db:migrate`).
2. Import this GitHub repository in Vercel and configure environment variables:
   - `DATABASE_URL`: Supabase Postgres pooler connection string
   - `TMDB_READ_ACCESS_TOKEN` (or `TMDB_API_KEY`)
   - `NEXT_PUBLIC_SUPABASE_URL`: Your Supabase project URL
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`: Your Supabase publishable/anon key
   - `NEXT_PUBLIC_SITE_URL`: Canonical `https://...` Vercel URL
3. Redeploy after adding `NEXT_PUBLIC_*` variables so Next.js inlines them into the client bundle. When `NEXT_PUBLIC_SUPABASE_URL` is configured, Watch Party sync automatically switches from local Postgres `LISTEN/NOTIFY` SSE to Supabase Realtime Broadcast.

## Checks

```bash
npm run typecheck
npm test
npm run build
```
