-- 0400_tip_switch.sql   (GW-154: the owner's switch for taxing cash tips on paychecks)
--
-- One row per time the owner turns it on or off, with the first payday it
-- applies to and why. Rows are never edited or deleted. No rows means OFF, so
-- running this file changes no paycheck.
--
-- Three new columns on each pay line remember what was taxed. Old lines get 0
-- tips, which is true: no tip was ever taxed here before this file. The
-- overtime column stays empty on old lines, because it was never recorded.
--
-- Idempotent. Service role only.

create table if not exists public.payroll_tip_switch (
  id           uuid primary key default gen_random_uuid(),
  saved_seq    bigint generated always as identity,
  tax_tips     boolean not null,
  from_payday  date not null,
  reason       text not null,
  set_by       uuid not null,
  set_by_name  text not null,
  set_at       timestamptz not null default now(),
  constraint payroll_tip_switch_payday_chk check (from_payday >= date '2027-01-01'),
  constraint payroll_tip_switch_reason_chk check (length(btrim(reason)) between 3 and 300)
);

create unique index if not exists payroll_tip_switch_seq_idx on public.payroll_tip_switch (saved_seq);

alter table public.payroll_tip_switch enable row level security;
revoke all on table public.payroll_tip_switch from public, anon, authenticated, service_role;
grant select, insert on table public.payroll_tip_switch to service_role;
grant usage, select on sequence public.payroll_tip_switch_saved_seq_seq to service_role;

comment on table public.payroll_tip_switch is
  'GW-154 (0400): on/off choices for taxing cash tips on paychecks. The last saved row whose from_payday is on or before a payday decides it; no row means off. Never edited or deleted. Service role only.';

alter table public.payroll_run_lines add column if not exists cash_tips_cents bigint not null default 0;
alter table public.payroll_run_lines add column if not exists oasdi_tips_cents bigint not null default 0;
alter table public.payroll_run_lines add column if not exists overtime_premium_cents bigint;

do $m$
begin
  if not exists (select 1 from pg_constraint where conname = 'payroll_run_lines_tips_chk' and conrelid = 'public.payroll_run_lines'::regclass) then
    alter table public.payroll_run_lines add constraint payroll_run_lines_tips_chk
      check (cash_tips_cents >= 0 and oasdi_tips_cents between 0 and cash_tips_cents and (overtime_premium_cents is null or overtime_premium_cents >= 0));
  end if;
end $m$;

comment on column public.payroll_run_lines.cash_tips_cents is
  'GW-154 (0400): cash tips taxed on this check. The person already has the cash, so it is not part of gross_pay_cents or net pay. 0 when the switch was off.';
comment on column public.payroll_run_lines.oasdi_tips_cents is
  'GW-154 (0400): the part of the tips under the Social Security wage limit (W-2 box 7, Form 941 line 5b). Included in oasdi_wages_cents.';
comment on column public.payroll_run_lines.overtime_premium_cents is
  'GW-151 (0400): the extra half of overtime pay on this check (W-2 box 12 code TT). Empty when it was not recorded.';

select 'switch is off' as check_name, not exists (select 1 from public.payroll_tip_switch where tax_tips) as ok
union all
select 'no tips taxed on any old line', not exists (select 1 from public.payroll_run_lines where cash_tips_cents <> 0)
union all
select 'three columns are there', (select count(*) = 3 from information_schema.columns where table_schema = 'public' and table_name = 'payroll_run_lines' and column_name in ('cash_tips_cents', 'oasdi_tips_cents', 'overtime_premium_cents'));
