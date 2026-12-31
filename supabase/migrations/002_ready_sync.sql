-- Adds synchronized start gate: all participants press Play to start together,
-- while subsequent pauses pause immediately and resuming continues for all.

alter table public.parties
  add column if not exists started boolean not null default false;

alter table public.party_participants
  add column if not exists ready_to_play boolean not null default false;
