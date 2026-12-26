-- 0409_officer_coverage.sql   (GW-101: are the company's officers covered by state unemployment?)
--
-- One row per answer the owner records from ESD, with the first payday it
-- applies to. Rows are never edited or deleted. No rows means nobody has
-- answered, and then unemployment tax is charged for everyone, as it is today.
-- Running this file changes no paycheck.
--
-- One new column on each pay line remembers that the check left an officer out.
--
-- Run after 0408. Safe to run twice. Service role only.

create table if not exists public.payroll_officer_coverage (
  id            uuid primary key default gen_random_uuid(),
  saved_seq     bigint generated always as identity,
  covered       boolean not null,
  officer_ids   uuid[] not null,
  from_payday   date not null,
  answer_date   date not null,
  answer        text not null,
  set_by        uuid not null,
  set_by_name   text not null,
  set_at        timestamptz not null default now(),
  constraint payroll_officer_coverage_payday_chk check (from_payday >= date '2027-01-01'),
  constraint payroll_officer_coverage_answer_chk check (length(btrim(answer)) between 3 and 300),
  constraint payroll_officer_coverage_officers_chk check (covered or cardinality(officer_ids) between 1 and 20)
);

create unique index if not exists payroll_officer_coverage_seq_idx on public.payroll_officer_coverage (saved_seq);

alter table public.payroll_officer_coverage enable row level security;
revoke all on table public.payroll_officer_coverage from public, anon, authenticated, service_role;
grant select, insert on table public.payroll_officer_coverage to service_role;
grant usage, select on sequence public.payroll_officer_coverage_saved_seq_seq to service_role;

comment on table public.payroll_officer_coverage is
  'GW-101 (0409): whether ESD covers the corporate officers (RCW 50.04.165, 50.24.160), who they are, and from which payday. The last saved row that has started decides it; no row means everyone is charged. Never edited or deleted. Service role only.';

alter table public.payroll_run_lines add column if not exists wa_suta_excluded boolean not null default false;

comment on column public.payroll_run_lines.wa_suta_excluded is
  'GW-101 (0409): true when this check was for an officer who is not covered by state unemployment, so no unemployment tax was charged and the pay is left off the ESD unemployment report. Paid Leave, WA Cares and L&I still count it.';

-- PROOF. All rows should say ok = true.
select 'the table is there and locked to the server' as check_name,
  exists (select 1 from pg_class where oid = 'public.payroll_officer_coverage'::regclass and relrowsecurity)
  and not has_table_privilege('anon', 'public.payroll_officer_coverage', 'select')
  and not has_table_privilege('authenticated', 'public.payroll_officer_coverage', 'select') as ok
union all
select 'answers can be added but never changed',
  has_table_privilege('service_role', 'public.payroll_officer_coverage', 'insert')
  and not has_any_column_privilege('service_role', 'public.payroll_officer_coverage', 'update')
  and not has_table_privilege('service_role', 'public.payroll_officer_coverage', 'delete')
union all
select 'the pay line column is there', exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'payroll_run_lines' and column_name = 'wa_suta_excluded');
