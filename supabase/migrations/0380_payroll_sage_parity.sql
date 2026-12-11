-- ============================================================================
-- 0380 - PAYROLL / SAGE PARITY  (PS1-PS3)
--
-- WHY. Owner: "build the 940 and w-2 comparisons", "add everything missing about
-- employee information ... follow [Sage's] lead", and "mimic sage in how we assign
-- them chart of account ids ... a window for the employee account ids, and a window
-- for the employer account ids".
--
-- 1. annual_form_comparisons: Form 940 / W-3 totals typed from Sage or from what was
--    filed, laid beside the computed returns (same rules as 0379: comparison only).
-- 2. employees: the Maintain Employees fields Sage keeps that were missing here
--    (phones, e-mail, address line 2, employee type, last raise) plus HR fields
--    (preferred name, gender, ethnicity - both voluntary - and an emergency contact).
--    Home address, birth date, SSN, W-2 name parts, hire/termination already exist.
-- 3. employee_sage_accounts: per-employee Sage G/L account IDs, one row per Sage
--    payroll field, side 'employee' (Employee Fields tab) or 'employer' (Company
--    Fields tab). Sage-side setup only: our own ledger keeps using the labor roles
--    (0188); nothing here posts a journal.
-- Service role only for the new tables; the app writes behind access checks + audit.
-- ============================================================================

create table if not exists public.annual_form_comparisons (
  tax_year    int  not null,
  form        text not null,
  source      text not null,
  figures     jsonb not null default '{}'::jsonb,
  updated_by  uuid,
  updated_at  timestamptz not null default now(),
  primary key (tax_year, form, source),
  constraint annual_form_comparisons_year_chk check (tax_year between 2020 and 2100),
  constraint annual_form_comparisons_form_chk check (form in ('940', 'w3')),
  constraint annual_form_comparisons_source_chk check (source in ('sage', 'filed')),
  constraint annual_form_comparisons_figures_obj_chk check (jsonb_typeof(figures) = 'object')
);
alter table public.annual_form_comparisons enable row level security;
revoke all on table public.annual_form_comparisons from public, anon, authenticated;
grant select, insert, update, delete on table public.annual_form_comparisons to service_role;
comment on table public.annual_form_comparisons is
  'PS1 (0380): Form 940 / W-3 totals typed from Sage or the filed returns, compared with the computed returns. Comparison only. Service role only.';

alter table public.employees add column if not exists home_street2 text;
alter table public.employees add column if not exists phone_mobile text;
alter table public.employees add column if not exists phone_home text;
alter table public.employees add column if not exists personal_email text;
alter table public.employees add column if not exists preferred_name text;
alter table public.employees add column if not exists gender text;
alter table public.employees add column if not exists ethnicity text;
alter table public.employees add column if not exists employee_type text;
alter table public.employees add column if not exists last_raise_date date;
alter table public.employees add column if not exists emergency_contact_name text;
alter table public.employees add column if not exists emergency_contact_relationship text;
alter table public.employees add column if not exists emergency_contact_phone text;
alter table public.employees add column if not exists emergency_contact_alt_phone text;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'employees_gender_chk') then
    alter table public.employees add constraint employees_gender_chk
      check (gender is null or gender in ('female', 'male', 'nonbinary', 'undisclosed'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'employees_ethnicity_chk') then
    alter table public.employees add constraint employees_ethnicity_chk
      check (ethnicity is null or ethnicity in ('hispanic_latino', 'white', 'black', 'asian',
        'native_hawaiian_pacific', 'american_indian_alaska', 'two_or_more', 'undisclosed'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'employees_employee_type_chk') then
    alter table public.employees add constraint employees_employee_type_chk
      check (employee_type is null or employee_type in ('full_time', 'part_time', 'seasonal', 'temporary', 'other'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'employees_personal_email_chk') then
    alter table public.employees add constraint employees_personal_email_chk
      check (personal_email is null or personal_email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$');
  end if;
end $$;

comment on column public.employees.gender is 'PS2 (0380): voluntary self-identification (EEO); never used for pay. null = not asked.';
comment on column public.employees.ethnicity is 'PS2 (0380): voluntary EEO-1 race/ethnicity category; never used for pay. null = not asked.';
comment on column public.employees.employee_type is 'PS2 (0380): Sage Maintain Employees "Type" (full/part time, seasonal, temporary).';

create table if not exists public.employee_sage_accounts (
  employee_id       uuid not null references public.employees(id) on delete cascade,
  side              text not null,
  field_key         text not null,
  liability_account text,
  expense_account   text,
  updated_by        uuid,
  updated_at        timestamptz not null default now(),
  primary key (employee_id, side, field_key),
  constraint employee_sage_accounts_side_chk check (side in ('employee', 'employer')),
  constraint employee_sage_accounts_key_chk check (field_key ~ '^[a-z0-9_]{2,40}$'),
  constraint employee_sage_accounts_liab_chk check (liability_account is null or char_length(liability_account) between 1 and 15),
  constraint employee_sage_accounts_exp_chk check (expense_account is null or char_length(expense_account) between 1 and 15)
);
alter table public.employee_sage_accounts enable row level security;
revoke all on table public.employee_sage_accounts from public, anon, authenticated;
grant select, insert, update, delete on table public.employee_sage_accounts to service_role;
comment on table public.employee_sage_accounts is
  'PS3 (0380): per-employee Sage 50 G/L account IDs per payroll field (Employee Fields / Company Fields tabs). Sage-side setup only; never posts. Service role only.';
