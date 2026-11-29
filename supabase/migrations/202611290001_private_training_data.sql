begin;

-- Each row is owned by an authenticated account. Keep health out of workout
-- snapshots so the user can sync workout history without syncing health data.
create table public.workout_sessions (
  owner_id uuid not null references auth.users(id) on delete cascade,
  session_id text not null check (char_length(session_id) between 1 and 200),
  performed_at timestamptz not null,
  payload jsonb not null check (
    jsonb_typeof(payload) = 'object' and octet_length(payload::text) <= 1048576
  ),
  revision integer not null default 1 check (revision > 0),
  updated_at timestamptz not null default now(),
  primary key (owner_id, session_id)
);
create index workout_sessions_by_date on public.workout_sessions (owner_id, performed_at desc);

create table public.training_backups (
  owner_id uuid not null references auth.users(id) on delete cascade,
  backup_id uuid not null default gen_random_uuid(),
  format_version integer not null check (format_version > 0),
  payload jsonb not null check (
    jsonb_typeof(payload) = 'object' and octet_length(payload::text) <= 12582912
  ),
  created_at timestamptz not null default now(),
  primary key (owner_id, backup_id)
);
create index training_backups_by_date on public.training_backups (owner_id, created_at desc);

create table public.health_entries (
  owner_id uuid not null references auth.users(id) on delete cascade,
  entry_date date not null,
  payload jsonb not null check (
    jsonb_typeof(payload) = 'object' and octet_length(payload::text) <= 8192
  ),
  revision integer not null default 1 check (revision > 0),
  updated_at timestamptz not null default now(),
  primary key (owner_id, entry_date)
);

alter table public.workout_sessions enable row level security;
alter table public.training_backups enable row level security;
alter table public.health_entries enable row level security;

revoke all on public.workout_sessions, public.training_backups, public.health_entries
  from public, anon, authenticated;
grant select, insert, update, delete on public.workout_sessions, public.health_entries to authenticated;
grant select, insert, delete on public.training_backups to authenticated;

create policy owner_workout_sessions on public.workout_sessions
  for all to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));
create policy owner_training_backups on public.training_backups
  for all to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));
create policy owner_health_entries on public.health_entries
  for all to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

-- The sync client must filter updates by the revision it last read.
create function public.advance_training_revision()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.revision := old.revision + 1;
  new.updated_at := statement_timestamp();
  return new;
end;
$$;

create trigger workout_session_revision
  before update on public.workout_sessions
  for each row execute function public.advance_training_revision();
create trigger health_entry_revision
  before update on public.health_entries
  for each row execute function public.advance_training_revision();

create function public.delete_own_training_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  account_id uuid := auth.uid();
begin
  if account_id is null then
    raise exception 'Sign in before deleting an account' using errcode = '42501';
  end if;
  delete from auth.users where id = account_id;
end;
$$;

revoke all on function public.advance_training_revision() from public, anon, authenticated;
revoke all on function public.delete_own_training_account() from public, anon, authenticated;
grant execute on function public.delete_own_training_account() to authenticated;

commit;
