-- Adds host-managed admin permissions and viewer control requests per room.

alter table public.party_participants
  add column if not exists is_admin boolean not null default false;

alter table public.party_participants
  add column if not exists control_requested boolean not null default false;

update public.party_participants
  set is_admin = true
  where is_host = true and is_admin = false;
