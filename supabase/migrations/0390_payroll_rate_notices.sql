-- ============================================================================
-- 0390 - PAYROLL RATE NOTICES (BA-13)
--
-- WHY. Owner (verbatim): "I have the new rates somewhere for esd and lni, I'll
-- find the notices and enter them into the system where they get entered."
-- There was nowhere. The ESD unemployment rate and the L&I class rate are set
-- for Greenway alone and mailed each December, so no published source has them
-- and every 2027 pay run stops until they are on file.
--
-- WHAT. One row per notice, per year, exactly as printed. The app merges the
-- newest revision into the same rate registry every other payroll rate is read
-- from (src/lib/payroll/rate-notice-store.ts), so there is one lookup.
--
-- UNITS. esd: thousandths of a percent (0.37% = 370); part_a = UI, part_b = EAF.
--        lni: thousandths of a cent per hour ($0.16445 = 16445);
--             part_a = employee share, part_b = employer share.
--
-- A NOTICE IS NEVER EDITED. A correction is a new revision with a reason, so
-- the figure a past pay run used can always be read back. The service role has
-- no update or delete grant, and unique (agency, rate_year, revision) makes two
-- people correcting at once an error instead of a silent overwrite.
-- Service role only. KEEP in the factory reset. Idempotent.
-- ============================================================================

create table if not exists public.payroll_rate_notices (
  id                 uuid primary key default gen_random_uuid(),
  agency             text not null,
  rate_year          integer not null,
  revision           integer not null default 1,
  total_rate         integer not null,
  part_a             integer not null,
  part_b             integer not null,
  notice_date        date not null,
  correction_reason  text,
  entered_by         uuid not null,
  entered_at         timestamptz not null default now(),
  constraint payroll_rate_notices_agency_chk check (agency in ('esd', 'lni')),
  constraint payroll_rate_notices_year_chk check (rate_year between 2027 and 2100),
  constraint payroll_rate_notices_revision_chk check (revision >= 1),
  constraint payroll_rate_notices_parts_chk check (part_a > 0 and part_b >= 0),
  constraint payroll_rate_notices_total_chk check (total_rate = part_a + part_b),
  constraint payroll_rate_notices_reason_chk
    check (revision = 1 or length(btrim(coalesce(correction_reason, ''))) >= 5),
  constraint payroll_rate_notices_revision_key unique (agency, rate_year, revision)
);

alter table public.payroll_rate_notices enable row level security;
revoke all on table public.payroll_rate_notices from public, anon, authenticated, service_role;
grant select, insert on table public.payroll_rate_notices to service_role;

comment on table public.payroll_rate_notices is
  'BA-13 (0390): the ESD unemployment and L&I rate notices the owner typed in, one row per revision, never edited. The newest revision is merged into the payroll rate registry. Service role only.';
comment on column public.payroll_rate_notices.part_a is
  'esd: UI rate in thousandths of a percent. lni: employee share in thousandths of a cent per hour.';
comment on column public.payroll_rate_notices.part_b is
  'esd: EAF rate in thousandths of a percent. lni: employer share in thousandths of a cent per hour.';
