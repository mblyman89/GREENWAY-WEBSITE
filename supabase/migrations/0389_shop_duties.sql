-- ============================================================================
-- 0389 - SHOP DUTIES ON MY DAY (D-LIST-2 S5)
--
-- WHY. Owner (verbatim): "Add daily shop related tasks to my day page. Like
-- cleaning the bathroom, dusting, cleaning the sales floor products and cases.
-- Setting promotions and discounts. Enrich products. Make marketing content.
-- Newsletter. Website updates. Social media posts. Thursdays sales selection.
-- Holiday related content. In store media. Seo work so it doesn't go
-- unnoticed. Check alarm batteries. Check supply of supplies and report to me
-- and the system what we need for the shop. And I can check them off as I
-- complete them." And: "give me the option to have the system text the on
-- shift employees every set frequency until they have been done and checked
-- off the list."
--
-- WHAT.
--   shop_duties             the owner-editable duty catalog (tab, cadence,
--                           due weekday / day of month, who, link, texts on).
--                           Retired, never deleted.
--   shop_duty_completions   one check-off per duty per period (day, week's
--                           Monday, or the 1st). Undo is a soft undo (who and
--                           when), so the record of who did what stays. A
--                           partial UNIQUE index allows one live check-off.
--   shop_supply_requests    "we need ..." reports for the owner. One OPEN
--                           request per item (partial UNIQUE on item_key), so
--                           two people reporting bags merge into one line.
-- Text reminder settings live in site_settings (key shop_duty_nag); each send
-- is claimed in compliance_reminder_log first (rule 12).
--
-- RLS on, staff read; writes go through the service role in server actions,
-- which audit every change. Nothing is deleted. KEEP in the factory reset.
-- Idempotent: safe to run twice.
-- ============================================================================

do $precheck$
begin
  if to_regclass('public.staff_profiles') is null then
    raise exception 'MIGRATION_OUT_OF_ORDER: 0389 depends on staff_profiles';
  end if;
  if to_regprocedure('public.is_staff()') is null then
    raise exception 'MIGRATION_OUT_OF_ORDER: 0389 depends on is_staff()';
  end if;
  if to_regprocedure('public.gl_factory_reset_active()') is null then
    raise exception 'MIGRATION_OUT_OF_ORDER: 0389 depends on gl_factory_reset_active()';
  end if;
end
$precheck$;

create table if not exists public.shop_duties (
  id          uuid primary key default gen_random_uuid(),
  duty_key    text,
  category    text not null,
  title       text not null,
  detail      text,
  cadence     text not null default 'daily',
  weekday     smallint,
  month_day   smallint,
  assignee    text not null default 'staff',
  href        text,
  nag         boolean not null default true,
  sort_order  integer not null default 100,
  active      boolean not null default true,
  created_at  timestamptz not null default now(),
  created_by  uuid references public.staff_profiles(id) on delete set null,
  updated_at  timestamptz,
  updated_by  uuid references public.staff_profiles(id) on delete set null
);

alter table public.shop_duties drop constraint if exists shop_duties_category_ck;
alter table public.shop_duties add constraint shop_duties_category_ck
  check (category in ('facilities','merchandising','marketing','safety','supplies'));
alter table public.shop_duties drop constraint if exists shop_duties_cadence_ck;
alter table public.shop_duties add constraint shop_duties_cadence_ck
  check (
    (cadence = 'daily' and weekday is null and month_day is null)
    or (cadence = 'weekly' and weekday between 0 and 6 and month_day is null)
    or (cadence = 'monthly' and month_day between 1 and 28 and weekday is null)
  );
alter table public.shop_duties drop constraint if exists shop_duties_assignee_ck;
alter table public.shop_duties add constraint shop_duties_assignee_ck
  check (assignee in ('staff','manager','owner'));
alter table public.shop_duties drop constraint if exists shop_duties_title_len;
alter table public.shop_duties add constraint shop_duties_title_len
  check (length(btrim(title)) between 3 and 160);
alter table public.shop_duties drop constraint if exists shop_duties_detail_len;
alter table public.shop_duties add constraint shop_duties_detail_len
  check (detail is null or length(detail) <= 600);
alter table public.shop_duties drop constraint if exists shop_duties_href_ck;
alter table public.shop_duties add constraint shop_duties_href_ck
  check (href is null or (href like '/admin%' and position('//' in href) = 0 and length(href) <= 200));

create unique index if not exists shop_duties_duty_key_uq
  on public.shop_duties (duty_key) where duty_key is not null;
create index if not exists shop_duties_category_idx
  on public.shop_duties (category, sort_order);

create table if not exists public.shop_duty_completions (
  id                 uuid primary key default gen_random_uuid(),
  duty_id            uuid not null references public.shop_duties(id) on delete restrict,
  period_key         date not null,
  duty_title         text not null,
  completed_at       timestamptz not null default now(),
  completed_by       uuid references public.staff_profiles(id) on delete set null,
  completed_by_name  text not null,
  note               text,
  undone_at          timestamptz,
  undone_by          uuid references public.staff_profiles(id) on delete set null,
  undone_by_name     text
);

alter table public.shop_duty_completions drop constraint if exists shop_duty_completions_note_len;
alter table public.shop_duty_completions add constraint shop_duty_completions_note_len
  check (note is null or length(note) <= 500);
alter table public.shop_duty_completions drop constraint if exists shop_duty_completions_undo_whole;
alter table public.shop_duty_completions add constraint shop_duty_completions_undo_whole
  check ((undone_at is null and undone_by_name is null) or (undone_at is not null and undone_by_name is not null));

create unique index if not exists shop_duty_completions_live_uq
  on public.shop_duty_completions (duty_id, period_key) where undone_at is null;
create index if not exists shop_duty_completions_period_idx
  on public.shop_duty_completions (period_key desc);

create table if not exists public.shop_supply_requests (
  id                 uuid primary key default gen_random_uuid(),
  item               text not null,
  item_key           text not null,
  quantity           text,
  urgency            text not null default 'low',
  note               text,
  status             text not null default 'open',
  times_reported     integer not null default 1,
  reported_at        timestamptz not null default now(),
  reported_by        uuid references public.staff_profiles(id) on delete set null,
  reported_by_name   text not null,
  last_reported_at   timestamptz not null default now(),
  resolved_at        timestamptz,
  resolved_by        uuid references public.staff_profiles(id) on delete set null,
  resolved_by_name   text,
  resolution_note    text
);

alter table public.shop_supply_requests drop constraint if exists shop_supply_requests_urgency_ck;
alter table public.shop_supply_requests add constraint shop_supply_requests_urgency_ck
  check (urgency in ('low','soon','out'));
alter table public.shop_supply_requests drop constraint if exists shop_supply_requests_status_ck;
alter table public.shop_supply_requests add constraint shop_supply_requests_status_ck
  check (status in ('open','ordered','received','dismissed'));
alter table public.shop_supply_requests drop constraint if exists shop_supply_requests_item_len;
alter table public.shop_supply_requests add constraint shop_supply_requests_item_len
  check (length(btrim(item)) between 2 and 120 and length(item_key) between 1 and 120);
alter table public.shop_supply_requests drop constraint if exists shop_supply_requests_text_len;
alter table public.shop_supply_requests add constraint shop_supply_requests_text_len
  check ((quantity is null or length(quantity) <= 60) and (note is null or length(note) <= 300)
         and (resolution_note is null or length(resolution_note) <= 300));

create unique index if not exists shop_supply_requests_open_item_uq
  on public.shop_supply_requests (item_key) where status in ('open','ordered');
create index if not exists shop_supply_requests_status_idx
  on public.shop_supply_requests (status, last_reported_at desc);

create or replace function public.shop_duties_guard()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if public.gl_factory_reset_active() then
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;
  if tg_op = 'DELETE' then
    raise exception 'SHOP_RECORD_PERMANENT: shop duty records are never deleted. Retire a duty, undo a check-off or dismiss a supply request instead.';
  end if;
  return new;
end $$;

drop trigger if exists trg_shop_duties_guard on public.shop_duties;
create trigger trg_shop_duties_guard
  before delete on public.shop_duties
  for each row execute function public.shop_duties_guard();
drop trigger if exists trg_shop_duty_completions_guard on public.shop_duty_completions;
create trigger trg_shop_duty_completions_guard
  before delete on public.shop_duty_completions
  for each row execute function public.shop_duties_guard();
drop trigger if exists trg_shop_supply_requests_guard on public.shop_supply_requests;
create trigger trg_shop_supply_requests_guard
  before delete on public.shop_supply_requests
  for each row execute function public.shop_duties_guard();

create or replace function public.shop_duty_completions_fixed()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if public.gl_factory_reset_active() then return new; end if;
  if new.duty_id is distinct from old.duty_id or new.period_key is distinct from old.period_key
     or new.completed_at is distinct from old.completed_at or new.completed_by is distinct from old.completed_by
     or new.completed_by_name is distinct from old.completed_by_name or new.duty_title is distinct from old.duty_title then
    raise exception 'SHOP_DUTY_CHECKOFF_FIXED: a check-off keeps its duty, period, time and person. Undo it and check it off again.';
  end if;
  if old.undone_at is not null then
    raise exception 'SHOP_DUTY_CHECKOFF_UNDONE: this check-off was already undone.';
  end if;
  return new;
end $$;

drop trigger if exists trg_shop_duty_completions_fixed on public.shop_duty_completions;
create trigger trg_shop_duty_completions_fixed
  before update on public.shop_duty_completions
  for each row execute function public.shop_duty_completions_fixed();

alter table public.shop_duties enable row level security;
alter table public.shop_duty_completions enable row level security;
alter table public.shop_supply_requests enable row level security;

drop policy if exists shop_duties_staff_read on public.shop_duties;
create policy shop_duties_staff_read on public.shop_duties
  for select using (public.is_staff());
drop policy if exists shop_duty_completions_staff_read on public.shop_duty_completions;
create policy shop_duty_completions_staff_read on public.shop_duty_completions
  for select using (public.is_staff());
drop policy if exists shop_supply_requests_staff_read on public.shop_supply_requests;
create policy shop_supply_requests_staff_read on public.shop_supply_requests
  for select using (public.is_staff());

-- Supabase no longer auto-grants new public objects (R-RET, 0330): the server
-- (service_role) gets read/insert/update. No DELETE: history is retired, not removed.
grant select, insert, update on table public.shop_duties to service_role;
grant select, insert, update on table public.shop_duty_completions to service_role;
grant select, insert, update on table public.shop_supply_requests to service_role;

comment on table public.shop_duties is
  '0389 (D-LIST-2 S5): the My Day shop duty catalog (cleaning, merchandising, marketing, safety, supplies). Owner-editable; retired, never deleted. KEEP.';
comment on table public.shop_duty_completions is
  '0389 (D-LIST-2 S5): one check-off per duty per period; undo is recorded, never deleted. KEEP.';
comment on table public.shop_supply_requests is
  '0389 (D-LIST-2 S5): supplies the shop needs, reported from My Day; one open line per item. KEEP.';

insert into public.shop_duties (duty_key, category, title, detail, cadence, weekday, month_day, assignee, href, nag, sort_order)
values
  ('fac-restroom', 'facilities', 'Restroom cleaned and restocked', 'Toilet, sink, mirror and floor cleaned. Toilet paper, paper towels and hand soap refilled. Trash emptied.', 'daily', null, null, 'staff', null, true, 10),
  ('fac-dust-floor', 'facilities', 'Sales floor dusted', 'Shelves, display tops, fixtures, signs and the lobby dusted top to bottom.', 'daily', null, null, 'staff', null, true, 20),
  ('fac-cases-products', 'facilities', 'Display cases, glass and products cleaned', 'Glass wiped inside and out, display jars and packages wiped, fingerprints gone, product faced forward.', 'daily', null, null, 'staff', null, true, 30),
  ('fac-touchpoints', 'facilities', 'Counters, handles and keypads sanitized', 'Counters, door handles, card terminals, pens and scales wiped with sanitizer.', 'daily', null, null, 'staff', null, true, 40),
  ('fac-deep-clean', 'facilities', 'Weekly deep clean', 'Under displays, baseboards, back stock room, vents, windows and entry mats.', 'weekly', 1, null, 'staff', null, true, 50),
  ('mer-promotions-live', 'merchandising', 'Promotions and discounts set for today', 'Today''s deals are live in the register and on the website, expired ones are off, and the specials board matches.', 'daily', null, null, 'manager', '/admin/promotions', true, 10),
  ('mer-price-tags', 'merchandising', 'Price tags and shelf talkers match the register', 'Spot-check tags on deal items and new products. Fix any that do not match the register price.', 'daily', null, null, 'staff', '/admin/specials', true, 20),
  ('mer-enrich-products', 'merchandising', 'Products enriched (goal: 5 a day)', 'Finish photos, description, effects and lab facts for products that are missing them.', 'daily', null, null, 'staff', '/admin/products', true, 30),
  ('mer-thursday-sale', 'merchandising', 'Thursday sale selected and set', 'Pick this Thursday''s sale products in the Thursday planner and set the promotion, ready before Thursday opening.', 'weekly', 2, null, 'manager', '/admin/promotions/thursday-planner', true, 40),
  ('mer-in-store-media', 'merchandising', 'In-store media refreshed', 'Menu screens, specials board, shelf talkers and printed signs updated for this week''s deals.', 'weekly', 1, null, 'staff', '/admin/marketing/print-studio', true, 50),
  ('mkt-social-post', 'marketing', 'Social media post published', 'One post or story on the shop''s accounts: a deal, a new product or a staff pick. Follow the compliance rules for ads.', 'daily', null, null, 'staff', '/admin/marketing', true, 10),
  ('mkt-content-piece', 'marketing', 'Marketing content made', 'One new piece: product photo, short video, flyer or graphic, saved to the media library for later use.', 'daily', null, null, 'staff', '/admin/marketing/midjourney', true, 20),
  ('mkt-website', 'marketing', 'Website updated', 'Banners, specials, hours and featured products are current, and nothing expired is showing.', 'weekly', 1, null, 'manager', '/admin/content/schedule', true, 30),
  ('mkt-newsletter', 'marketing', 'Newsletter drafted or sent', 'This week''s newsletter: deals, new arrivals and one story. Drafted, reviewed and scheduled or sent.', 'weekly', 3, null, 'manager', '/admin/newsletter', true, 40),
  ('mkt-seo', 'marketing', 'SEO work done', 'Improve one page, blog post or product description for search. Check the SEO page for missing titles and descriptions.', 'weekly', 5, null, 'manager', '/admin/content/seo', true, 50),
  ('mkt-holiday', 'marketing', 'Holiday and event content planned', 'Look 4 to 6 weeks ahead (holidays, 4/20, local events). Plan the deals, posts, banners and in-store signs, and schedule them.', 'monthly', null, 1, 'manager', '/admin/content/schedule', true, 60),
  ('saf-alarm-batteries', 'safety', 'Alarm and detector batteries tested', 'Press test on every smoke and CO detector, check the alarm panel battery, replace any weak battery and note the date.', 'monthly', null, 1, 'manager', null, true, 10),
  ('saf-exit-lights', 'safety', 'Exit signs and emergency lights tested', 'Press the test button on each exit sign and emergency light. Report any that do not light.', 'monthly', null, 15, 'manager', null, true, 20),
  ('sup-daily-check', 'supplies', 'Supplies checked and anything low reported', 'Bags, receipt paper, labels, gloves, cleaning and restroom supplies. Report anything low on the Supplies tab so it reaches the owner.', 'daily', null, null, 'staff', '/admin/registers/my-day?tab=supplies', true, 10),
  ('sup-weekly-count', 'supplies', 'Weekly supply count and order list', 'Count back-stock supplies, mark what arrived, and turn the open supply reports into an order.', 'weekly', 4, null, 'manager', '/admin/registers/my-day?tab=supplies', true, 20)
on conflict (duty_key) where duty_key is not null do nothing;

notify pgrst, 'reload schema';
