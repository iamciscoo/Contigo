# Contigo

Watch movies and series together in real-time sync using TMDB metadata, BeamCube streaming embeds (`https://embed.beamcube.top`), Dockerized PostgreSQL + Next.js locally, and Appwrite Cloud (Databases + Realtime + Sites) in production.

## Quick Start with Full Docker Stack (Local Dev)

1. Copy `.env.example` to `.env.local` and set `TMDB_READ_ACCESS_TOKEN` (or `TMDB_API_KEY`) from [TMDB API Settings](https://www.themoviedb.org/settings/api).
2. Build and start both PostgreSQL and the Contigo web app in Docker:
   ```bash
   npm run docker:up
   ```
3. Open [http://localhost:3005](http://localhost:3005) (override with `APP_PORT=3000 docker compose up -d`).
4. Start a private Watch Party, copy the invite link, and open it in a second tab or device: everyone presses Play to start together, any pause stops immediately for the whole room, resuming continues right from that timestamp, and you can switch smoothly between Solo Mode and a Watch Room at any point.

## Local Node Dev (with Docker Postgres only)

```bash
npm run db:up
npm run db:migrate
npm run dev -- -p 3005
```

## Production Deployment (100% Appwrite Cloud + Appwrite Sites)

1. Create a project in [Appwrite Cloud](https://cloud.appwrite.io) and create a server API key with `databases.read`, `databases.write`, `collections.read`, `collections.write`, `attributes.read`, `attributes.write`, `indexes.read`, `indexes.write`, `documents.read`, and `documents.write` scopes.
2. Provision the `contigo` database, all 5 collections (`parties`, `party_participants`, `party_messages`, `watch_progress`, `favorites`), attributes, and indexes in one command:
   ```bash
   npm run appwrite:setup
   ```
3. In Appwrite Sites, connect this GitHub repository (Next.js preset) and add environment variables:
   - `TMDB_READ_ACCESS_TOKEN` (or `TMDB_API_KEY`)
   - `NEXT_PUBLIC_APPWRITE_ENDPOINT`: e.g. `https://fra.cloud.appwrite.io/v1` (or your project's region endpoint)
   - `NEXT_PUBLIC_APPWRITE_PROJECT_ID`: Your Appwrite Project ID
   - `NEXT_PUBLIC_APPWRITE_DATABASE_ID`: `contigo`
   - `APPWRITE_API_KEY`: Your server API key
   - `NEXT_PUBLIC_SITE_URL`: Your Appwrite Site `https://...` URL
4. Deploy! When `NEXT_PUBLIC_APPWRITE_*` and `APPWRITE_API_KEY` are set, Contigo automatically switches from local Postgres/SSE to Appwrite Databases + Appwrite Realtime WebSockets.

## Checks

```bash
npm run typecheck
npm test
npm run build
```
