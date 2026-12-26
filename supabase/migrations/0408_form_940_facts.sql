-- 0408: the two Form 940 facts that only a person can look up, one row per year.
-- GW-152. Run after 0407. Safe to run twice. No existing row is changed.
-- Paste ALL of this into Supabase > SQL Editor and press Run.

create table if not exists public.form_940_facts (
  tax_year                    integer primary key,
  credit_reduction_milli_pct  integer not null,
  other_deposits_cents        bigint not null,
  updated_by                  uuid not null,
  updated_at                  timestamptz not null default now(),
  constraint form_940_facts_year_chk check (tax_year between 2027 and 2100),
  constraint form_940_facts_credit_chk check (credit_reduction_milli_pct between 0 and 5400),
  constraint form_940_facts_deposits_chk check (other_deposits_cents >= 0)
);

alter table public.form_940_facts enable row level security;
revoke all on table public.form_940_facts from public, anon, authenticated, service_role;
grant select, insert, update on table public.form_940_facts to service_role;

comment on table public.form_940_facts is
  'GW-152 (0408): for Form 940, the Department of Labor credit reduction for Washington (thousandths of a percent, 0 = not on the list) and any deposit not in Payroll Payments. Everything else on the form comes from the books. Service role only; each change is in audit_logs.';

-- PROOF. Both rows should say ok = true.
select n, what, ok from (
  select 1 n, 'the table is there and locked to the server' what,
    exists (select 1 from pg_class where oid = 'public.form_940_facts'::regclass and relrowsecurity)
    and not has_table_privilege('anon', 'public.form_940_facts', 'select')
    and not has_table_privilege('authenticated', 'public.form_940_facts', 'select') ok
  union all select 2, 'the server can save but never delete',
    has_table_privilege('service_role', 'public.form_940_facts', 'insert')
    and not has_table_privilege('service_role', 'public.form_940_facts', 'delete')
) z order by n;
