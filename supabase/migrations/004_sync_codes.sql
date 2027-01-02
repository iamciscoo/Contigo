-- Cross-device Continue Watching + My List sync via hashed 6-word passcodes.

create table if not exists public.sync_codes (
  code_hash text primary key,
  client_id text not null,
  display_name text not null default 'Viewer',
  subtitle_lang text not null default 'en',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_sync_codes_client_id
  on public.sync_codes (client_id);
