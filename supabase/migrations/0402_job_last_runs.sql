-- 0402_job_last_runs.sql   (GW-116: say so when a scheduled job stops)
--
-- One row per job, updated each time the job finishes. A job that is late, or
-- that keeps failing, is named in the morning health email.
--
-- Idempotent. Service role only. Changes no other table.

create table if not exists public.job_last_runs (
  job               text primary key,
  first_seen_at     timestamptz not null default now(),
  last_finished_at  timestamptz not null default now(),
  last_ok           boolean not null,
  last_good_at      timestamptz,
  last_error        text,
  constraint job_last_runs_job_chk check (job ~ '^[a-z0-9-]{2,60}$'),
  constraint job_last_runs_error_chk check (last_error is null or length(last_error) <= 400)
);

alter table public.job_last_runs enable row level security;
revoke all on table public.job_last_runs from public, anon, authenticated, service_role;
grant select, insert, update on table public.job_last_runs to service_role;

comment on table public.job_last_runs is
  'GW-116 (0402): when each scheduled job last finished and last finished well. One row per job. Service role only.';

select 'the table is there' as check_name, to_regclass('public.job_last_runs') is not null as ok
union all
select 'row security is on', (select relrowsecurity from pg_class where oid = 'public.job_last_runs'::regclass);
