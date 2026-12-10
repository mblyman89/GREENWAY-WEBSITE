-- 0374_sales_competitions.sql - COMP C1
-- Owner: "vendors want to reward the employees with the highest sales of their products/brands ... a competition
-- report setup page ... add a vendor, brand, type, category, product, size ... pick a time period ... start tracking."
--
-- One table. A competition is a saved RULE (which sales lines count, over which Pacific store days, scored by which
-- metric, for which employees). Standings are COMPUTED from the register's own records (orders + order_lines +
-- pos_sale_events.employee_id + inventory_lots for vendor/brand/type/category, net of customer_returns), never typed.
-- When a competition is finalized, the standings are frozen into final_results so a later edit or a late return can
-- never change who won (the prize was already promised).
--
-- Archive, never delete. Service role only (the back office reads it through the server). Idempotent.

create table if not exists public.sales_competitions (
  id                    uuid primary key default gen_random_uuid(),
  name                  text not null,
  description           text not null default '',
  format                text not null default 'leaderboard',
  metric                text not null default 'net_sales',
  starts_on             date not null,
  ends_on               date not null,
  sponsor_vendor_id     uuid,
  sponsor_label         text not null default '',
  rules                 jsonb not null default '{}'::jsonb,
  eligible_employee_ids uuid[],
  goal_value            numeric,
  min_qualifying        numeric,
  prizes                jsonb not null default '[]'::jsonb,
  status                text not null default 'active',
  final_results         jsonb,
  finalized_at          timestamptz,
  finalized_by          uuid,
  archived_at           timestamptz,
  created_by            uuid,
  updated_by            uuid,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  constraint sales_competitions_name_chk check (length(btrim(name)) between 1 and 120),
  constraint sales_competitions_format_chk check (format in ('leaderboard', 'goal')),
  constraint sales_competitions_metric_chk check (metric in ('net_sales', 'units', 'tickets')),
  constraint sales_competitions_dates_chk check (ends_on >= starts_on and ends_on - starts_on <= 366),
  constraint sales_competitions_status_chk check (status in ('draft', 'active', 'finalized', 'cancelled')),
  constraint sales_competitions_rules_chk check (jsonb_typeof(rules) = 'object'),
  constraint sales_competitions_prizes_chk check (jsonb_typeof(prizes) = 'array'),
  constraint sales_competitions_goal_chk check (format <> 'goal' or (goal_value is not null and goal_value > 0)),
  constraint sales_competitions_final_chk check ((status = 'finalized') = (final_results is not null and finalized_at is not null))
);

create index if not exists sales_competitions_window_idx on public.sales_competitions (starts_on, ends_on) where archived_at is null;

drop trigger if exists set_updated_at_sales_competitions on public.sales_competitions;
create trigger set_updated_at_sales_competitions
  before update on public.sales_competitions
  for each row execute function public.set_updated_at();

alter table public.sales_competitions enable row level security;

revoke all on table public.sales_competitions from public, anon, authenticated;
grant select, insert, update on table public.sales_competitions to service_role;
revoke delete, truncate on table public.sales_competitions from service_role; -- archive, never delete

comment on table public.sales_competitions is
  'COMP C1 (0374): vendor/brand sales competitions. rules = which lines count; standings computed from register records; final_results frozen at finalize. Archive (archived_at), never delete. Service role only.';
