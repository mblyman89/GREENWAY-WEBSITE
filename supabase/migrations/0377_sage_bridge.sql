-- 0377_sage_bridge.sql - SB1 Sage Bridge schema (docs/sage-bridge/SAGE-BRIDGE-PLAN.md)
-- 1. sage_accounts: the owner's real Sage 50 chart of accounts, loaded by uploading CHART.CSV (SB2).
-- 2. vendors.vendor_kind: cannabis / non_cannabis / business (expense vendors live beside cannabis vendors).
-- 3. accounting_settings: tax agency IDs (Cash Receipts) + TIME.CSV settings.
-- 4. plaid_accounts.sage_cash_account / employees.sage_employee_id: the Sage IDs exports need.
-- 5. sage_bank_rules + sage_bank_assignments: the bank table (SB3) and batch-stamped exports (SB4).
-- Additive and idempotent. Service role only. Nothing is deleted.

create table if not exists public.sage_accounts (
  account_id   text primary key check (char_length(account_id) between 1 and 15),
  description  text not null default '',
  account_type text,
  inactive     boolean not null default false,
  loaded_at    timestamptz not null default now()
);

alter table public.vendors add column if not exists vendor_kind text not null default 'cannabis';
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'vendors_vendor_kind_chk') then
    alter table public.vendors add constraint vendors_vendor_kind_chk
      check (vendor_kind in ('cannabis', 'non_cannabis', 'business'));
  end if;
end $$;

alter table public.accounting_settings add column if not exists sage_excise_agency_id text not null default 'WA_LCB01';
alter table public.accounting_settings add column if not exists sage_state_tax_agency_id text not null default 'WA_DOR01';
alter table public.accounting_settings add column if not exists sage_local_tax_agency_id text not null default 'WA_DOR02';
alter table public.accounting_settings add column if not exists sage_time_activity_item_id text;
alter table public.accounting_settings add column if not exists sage_time_pay_level integer not null default 1;
alter table public.accounting_settings add column if not exists sage_time_recorded_by text;

alter table public.plaid_accounts add column if not exists sage_cash_account text;
alter table public.employees add column if not exists sage_employee_id text;

create table if not exists public.sage_bank_rules (
  id           uuid primary key default gen_random_uuid(),
  merchant_key text not null,
  direction    text not null check (direction in ('out', 'in')),
  vendor_id    uuid references public.vendors(id),
  gl_account   text not null,
  memo         text,
  hits         integer not null default 0,
  active       boolean not null default true,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  constraint sage_bank_rules_uq unique (merchant_key, direction)
);

create table if not exists public.sage_bank_assignments (
  id                   uuid primary key default gen_random_uuid(),
  plaid_transaction_id uuid not null unique, -- plain uuid (no FK): plaid_transactions is wiped by a factory reset
  vendor_id            uuid references public.vendors(id),
  debit_account        text,
  credit_account       text,
  memo                 text,
  status               text not null default 'confirmed' check (status in ('confirmed', 'ignored', 'exported')),
  rule_id              uuid references public.sage_bank_rules(id),
  exported_batch       text,
  exported_at          timestamptz,
  confirmed_by         text,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);
create index if not exists sage_bank_assignments_status_idx on public.sage_bank_assignments (status);

drop trigger if exists set_updated_at_sage_bank_rules on public.sage_bank_rules;
create trigger set_updated_at_sage_bank_rules before update on public.sage_bank_rules
  for each row execute function public.set_updated_at();
drop trigger if exists set_updated_at_sage_bank_assignments on public.sage_bank_assignments;
create trigger set_updated_at_sage_bank_assignments before update on public.sage_bank_assignments
  for each row execute function public.set_updated_at();

alter table public.sage_accounts enable row level security;
alter table public.sage_bank_rules enable row level security;
alter table public.sage_bank_assignments enable row level security;
revoke all on table public.sage_accounts, public.sage_bank_rules, public.sage_bank_assignments from public, anon, authenticated;
grant select, insert, update, delete on table public.sage_accounts to service_role; -- chart reload replaces rows
grant select, insert, update on table public.sage_bank_rules, public.sage_bank_assignments to service_role;

comment on table public.sage_accounts is 'SB1 (0377): owner Sage 50 chart of accounts loaded from CHART.CSV upload. Service role only.';
comment on table public.sage_bank_rules is 'SB1 (0377): remembered bank coding (normalized merchant + direction -> vendor + GL). Suggestions only; owner confirms.';
comment on table public.sage_bank_assignments is 'SB1 (0377): per-Plaid-transaction Sage coding; exported rows are stamped with a batch id so nothing exports twice.';
