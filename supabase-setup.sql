create table if not exists public.routine_progress (
  user_id uuid not null references auth.users (id) on delete cascade,
  study_date date not null,
  subject text not null check (subject in ('cit', 'mathematics', 'physics', 'chemistry', 'eee', 'cce')),
  completed boolean not null default false,
  remaining_seconds integer not null default 0,
  timer_started_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (user_id, study_date, subject),
  constraint routine_progress_remaining_seconds_check check (remaining_seconds >= 0)
);

alter table public.routine_progress
  add column if not exists remaining_seconds integer;

alter table public.routine_progress
  add column if not exists timer_started_at timestamptz;

update public.routine_progress
set remaining_seconds = case
  when completed then 0
  when subject = 'cit' then 12600
  when subject in ('mathematics', 'physics', 'eee') then 5400
  when subject in ('chemistry', 'cce') then 3600
  else 0
end
where remaining_seconds is null;

alter table public.routine_progress
  alter column remaining_seconds set default 0,
  alter column remaining_seconds set not null;

alter table public.routine_progress
  drop constraint if exists routine_progress_remaining_seconds_check;

alter table public.routine_progress
  add constraint routine_progress_remaining_seconds_check
  check (remaining_seconds >= 0);

alter table public.routine_progress enable row level security;

drop policy if exists "Users can access their own routine progress" on public.routine_progress;
create policy "Users can access their own routine progress"
  on public.routine_progress
  for all
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create unique index if not exists routine_progress_one_timer_per_user_date
  on public.routine_progress (user_id, study_date)
  where timer_started_at is not null;

revoke all on table public.routine_progress from anon, public;
grant select, insert, update, delete on public.routine_progress to authenticated;
