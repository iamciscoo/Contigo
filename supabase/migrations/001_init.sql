-- Contigo schema: runs identically in local Docker Postgres and Supabase Postgres.

create table if not exists public.parties (
  code text primary key,
  media_type text not null check (media_type in ('movie', 'tv')),
  tmdb_id integer not null check (tmdb_id > 0),
  title text not null,
  poster_path text,
  backdrop_path text,
  season integer not null default 1 check (season >= 1),
  episode integer not null default 1 check (episode >= 1),
  started boolean not null default false,
  is_playing boolean not null default false,
  position_sec double precision not null default 0 check (position_sec >= 0),
  duration_sec double precision not null default 0 check (duration_sec >= 0),
  state_updated_at bigint not null,
  revision bigint not null default 1,
  updated_by text not null,
  host_client_id text not null,
  host_name text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.party_participants (
  party_code text not null references public.parties(code) on delete cascade,
  client_id text not null,
  display_name text not null,
  is_host boolean not null default false,
  ready_to_play boolean not null default false,
  last_seen_at timestamptz not null default now(),
  primary key (party_code, client_id)
);

create index if not exists idx_party_participants_seen
  on public.party_participants (party_code, last_seen_at desc);

create table if not exists public.party_messages (
  id bigserial primary key,
  party_code text not null references public.parties(code) on delete cascade,
  client_id text not null,
  display_name text not null,
  body text not null,
  kind text not null default 'chat' check (kind in ('chat', 'system')),
  created_at timestamptz not null default now()
);

create index if not exists idx_party_messages_party
  on public.party_messages (party_code, id desc);

create table if not exists public.watch_progress (
  client_id text not null,
  media_type text not null check (media_type in ('movie', 'tv')),
  tmdb_id integer not null check (tmdb_id > 0),
  title text not null,
  backdrop_path text,
  poster_path text,
  season integer not null default 1,
  episode integer not null default 1,
  position_sec double precision not null default 0 check (position_sec >= 0),
  duration_sec double precision not null default 0 check (duration_sec >= 0),
  updated_at timestamptz not null default now(),
  primary key (client_id, media_type, tmdb_id)
);

create index if not exists idx_watch_progress_client
  on public.watch_progress (client_id, updated_at desc);

create table if not exists public.favorites (
  client_id text not null,
  media_type text not null check (media_type in ('movie', 'tv')),
  tmdb_id integer not null check (tmdb_id > 0),
  title text not null,
  poster_path text,
  backdrop_path text,
  vote_average real,
  release_year text,
  created_at timestamptz not null default now(),
  primary key (client_id, media_type, tmdb_id)
);

create index if not exists idx_favorites_client
  on public.favorites (client_id, created_at desc);
