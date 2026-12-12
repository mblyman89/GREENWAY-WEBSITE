-- 0382 · BK1 — let sales and COGS actually reach the ledger.
--
-- Found in production (2026-12-12): 12,540 pos_sale journals (revenue + COGS for
-- every completed order since 2026-11-01) were sitting as DRAFTS because
--   (1) gl_periods was empty, so gl_post_journal refused every post (GL_NO_PERIOD), and
--   (2) no approved pos_sale posting template existed, so nothing could auto-post.
-- This opens 2026 and 2027 monthly periods for every set of books and creates ONE
-- owner-approved pos_sale template. Idempotent. The draft backfill is a separate,
-- explicit step (see MIGRATIONS_TO_RUN.md BK1).

insert into public.gl_periods (entity_id, fiscal_year, period_no, start_date, end_date)
select e.id, y.y, m.n, make_date(y.y, m.n, 1),
       (make_date(y.y, m.n, 1) + interval '1 month - 1 day')::date
from public.gl_entities e
cross join (values (2026), (2027)) as y(y)
cross join generate_series(1, 12) as m(n)
on conflict (entity_id, fiscal_year, period_no) do nothing;

insert into public.gl_posting_templates
  (code, entity_id, source_kind, description, is_active, approved_by, approved_at,
   effective_from, tol_abs_cents, tol_milli_pct, max_autopost_cents, change_reason, created_by)
select 'POS-SALE', e.id, 'pos_sale',
       'Retail sale revenue + COGS built by sale-journal-core from the completed POS order',
       true, o.id, now(), date '2026-01-01', 0, 0, 1000000,
       'BK1: owner asked that all sales and COGS be booked automatically (2026-12-12). Ceiling $10,000 per entry; larger sales stay drafts for review.',
       o.id
from public.gl_entities e
cross join lateral (
  select sp.id from public.staff_profiles sp join auth.users u on u.id = sp.id
  where sp.role = 'owner' and sp.active order by sp.created_at limit 1
) o
where e.code = 'greenway'
on conflict (code) do nothing;
