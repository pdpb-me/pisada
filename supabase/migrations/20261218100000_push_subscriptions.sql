-- Reminders on the phone (Web Push). One row per phone that turned them on: the address
-- the browser gave for it (endpoint) and its two keys, which only let someone send a
-- notification to that phone. The sender (scripts/send-nudges.mjs, in a GitHub Action)
-- reads the rows with the service role, and notes the day each reminder went out so the
-- morning and the evening one go once a day. Turning reminders off deletes the row.
create table public.push_subscriptions (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references auth.users on delete cascade,
  endpoint     text not null unique,
  p256dh       text not null,
  auth         text not null,
  timezone     text not null, -- the phone's, e.g. Europe/Madrid: reminders follow its clock
  last_morning date,          -- the day (on the phone's clock) the morning reminder last went out
  last_evening date,
  created_at   timestamptz not null default now()
);
create index push_subscriptions_user_id on public.push_subscriptions (user_id);

alter table public.push_subscriptions enable row level security;
revoke all on public.push_subscriptions from anon;
grant select, insert, update, delete on public.push_subscriptions to authenticated;
create policy "Own rows only" on public.push_subscriptions for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
