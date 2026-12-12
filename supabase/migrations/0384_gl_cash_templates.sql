-- 0384 · BK3 — cash events reach the ledger (bible A-03 + C-01 + C-02).
-- Found in production (2026-12-12): 140 reconciled drawers and 0 cash journals. The
-- till-close, seal-bag, deposit-clearing and supply-run services asked to auto-post
-- with no template, so gl_submit_journal refused every one (N-01).
-- These four owner-approved 'bank' templates let them post. TILL-CLOSE has a $5.00
-- tolerance (U-19): the app passes an expected figure whose gap equals the drawer's
-- over/short, so any drawer more than $5.00 over or short is saved as a draft for the
-- owner instead (C-02). Deposit account stays 10200 (U-18). Idempotent.
insert into public.gl_posting_templates
  (code, entity_id, source_kind, description, is_active, approved_by, approved_at,
   effective_from, tol_abs_cents, tol_milli_pct, max_autopost_cents, change_reason, created_by)
select v.code, e.id, 'bank', v.descr, true, o.id, now(), date '2026-01-01',
       v.tol, 0, v.ceiling,
       'BK3: owner asked that cash events be booked automatically (2026-12-12). ' || v.why,
       o.id
from public.gl_entities e
cross join lateral (
  select sp.id from public.staff_profiles sp join auth.users u on u.id = sp.id
  where sp.role = 'owner' and sp.active order by sp.created_at limit 1
) o
cross join (values
  ('TILL-CLOSE',    'Drawer close: takings to the safe (10100), relieve the till (10110), over/short (50920)', 500::bigint, 2500000::bigint, 'Ceiling $25,000; over/short beyond $5.00 waits as a draft.'),
  ('SEAL-BAG',      'Sealed deposit bag: safe (10100) to undeposited funds (10400)',                           0, 5000000, 'Ceiling $50,000 per bag.'),
  ('DEPOSIT-CLEAR', 'Bank deposit of sales cash: undeposited funds (10400) to operating bank (10200)',          0, 10000000, 'Ceiling $100,000 per deposit.'),
  ('SUPPLY-RUN',    'Supply run: cash advance to employee (12100) and settlement to expense with change back',  0, 250000, 'Ceiling $2,500 per leg.')
) as v(code, descr, tol, ceiling, why)
where e.code = 'greenway'
on conflict (code) do nothing;
