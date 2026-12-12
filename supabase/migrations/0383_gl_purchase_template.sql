-- 0383 · BK2 — product purchases reach the ledger.
-- Found in production (2026-12-12): 120 purchase journals (60 goods receipts
-- DR inventory / CR 20800 in-transit, 60 bills DR 20800 / CR 30000 AP) were drafts:
-- no approved purchase template existed. gl_submit_journal still requires a three-way
-- match (ordered = received = invoiced, computed by the app at zero tolerance) for every
-- purchase it auto-posts; anything that doesn't match stays a draft. Idempotent.
insert into public.gl_posting_templates
  (code, entity_id, source_kind, description, is_active, approved_by, approved_at,
   effective_from, tol_abs_cents, tol_milli_pct, max_autopost_cents, change_reason, created_by)
select 'PURCHASE', e.id, 'purchase',
       'Goods receipt + vendor bill built from the accepted inbound manifest (three-way matched)',
       true, o.id, now(), date '2026-01-01', 0, 0, 5000000,
       'BK2: owner asked that product purchases be booked automatically (2026-12-12). Ceiling $50,000 per entry; three-way match required.',
       o.id
from public.gl_entities e
cross join lateral (
  select sp.id from public.staff_profiles sp join auth.users u on u.id = sp.id
  where sp.role = 'owner' and sp.active order by sp.created_at limit 1
) o
where e.code = 'greenway'
on conflict (code) do nothing;
