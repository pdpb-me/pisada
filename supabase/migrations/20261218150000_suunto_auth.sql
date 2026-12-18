-- Pisada's access to Pedro's Suunto account (OAuth tokens), for the GitHub Action that reads
-- workouts straight from Suunto (and later sends planned runs to the watch) without intervals.icu.
-- One row per user. The access token lasts 24 h; each refresh hands out a new refresh token,
-- so the Action always saves the newest pair here.
--
-- Locked on purpose: RLS on with no policy, and no grants for anon or authenticated, so the app
-- and the in-app coach (both use Pedro's login) can't read it. Only the service role (the
-- GitHub Action) reads and writes it. Rows are written by scripts/suunto-connect.mjs (after Pedro
-- approves Pisada on Suunto's page) and refreshed by the sync.
create table public.suunto_auth (
  user_id       uuid primary key default auth.uid() references auth.users on delete cascade,
  suunto_user   text not null,        -- the Suunto user name (the token's `user` claim)
  access_token  text not null,
  refresh_token text not null,
  expires_at    timestamptz not null, -- when access_token stops working
  updated_at    timestamptz not null default now()
);

alter table public.suunto_auth enable row level security;
revoke all on public.suunto_auth from public, anon, authenticated;
grant select, insert, update, delete on public.suunto_auth to service_role;
