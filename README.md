# Contigo

Watch movies and series together in tight real-time sync using TMDB metadata, BeamCube streaming embeds (`https://embed.beamcube.top`), local PostgreSQL for development, and Supabase + Vercel for production.

## Local Development (Local Postgres)

1. Start local PostgreSQL (port `5433`, auto-applies `supabase/migrations/001_init.sql`):
   ```bash
   npm run db:up
   ```
2. Configure `.env.local` (copied from `.env.example`):
   - `DATABASE_URL=postgresql://contigo:contigo_local_password@localhost:5433/contigo`
   - `TMDB_READ_ACCESS_TOKEN=...` (or `TMDB_API_KEY=...`) from [TMDB API Settings](https://www.themoviedb.org/settings/api)
3. Start the Next.js dev server:
   ```bash
   npm run dev
   ```
4. Open [http://localhost:3000](http://localhost:3000), launch a Watch Party, copy the invite link, and open it in a second browser window to test synchronized play, pause, seek, and episode switching.

## Production Deployment (Supabase + Vercel)

1. Create a Supabase project and run [`supabase/migrations/001_init.sql`](supabase/migrations/001_init.sql) in the Supabase SQL Editor (or run `DATABASE_URL="<supabase-uri>" npm run db:migrate`).
2. Import this GitHub repository in Vercel and configure environment variables:
   - `DATABASE_URL`: Supabase Postgres pooler connection string
   - `TMDB_READ_ACCESS_TOKEN` (or `TMDB_API_KEY`)
   - `NEXT_PUBLIC_SUPABASE_URL`: Your Supabase project URL
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`: Your Supabase publishable/anon key
   - `NEXT_PUBLIC_SITE_URL`: Canonical `https://...` Vercel URL
3. Redeploy after setting `NEXT_PUBLIC_*` variables so Next.js inlines them into the client bundle. When `NEXT_PUBLIC_SUPABASE_URL` is set, Watch Party sync automatically switches from local Postgres `LISTEN/NOTIFY` SSE to Supabase Realtime Broadcast & Presence.

## Checks

```bash
npm run typecheck
npm test
npm run build
```
