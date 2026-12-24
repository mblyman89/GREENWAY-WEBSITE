-- BA-5d · Draft the 4 bank cash withdrawals since 11/1/2026 (owner, 2026-12-23):
--   Q3 "those were all small bill withdrawals. I put that into the small safe for swaps
--       from the master till to the little safe, done by and recorded by the employees."
--
-- Money moving between two of the store's own cash homes (bank -> safe), not a payment:
--   greenway  DR 10100 Cash on hand - vault (the little safe has no GL account of its
--             own; it sits inside the vault, same as the till-open rule)
--             CR 10200 Bank - operating
--   source_ref cash-withdrawal:<plaid transaction_id>  -> the bank screen's
--   "Auto-match" ties each entry to its bank line as an own transfer (bank-match-service).
-- DRAFTS ONLY (source kind 'bank', no auto-post template exists for this, so a human
-- approves). A re-run answers "duplicate" and records nothing twice.

-- ── STEP 1 · DRY RUN (read-only) ──────────────────────────────────────────────
select t.transaction_id, t.date, t.amount_cents/100.0 as dollars, t.pending, a.role
from public.plaid_transactions t join public.plaid_accounts a on a.account_id = t.account_id
where t.date >= date '2026-11-01' and t.amount_cents > 0 and t.name = 'WITHDRAWAL' and a.role = 'main'
order by t.date;
-- expect 4 rows: 11/03 $4,500 · 11/27 $4,030 · 12/07 $100 · 12/21 $6,000 = $14,630, none pending

-- ── STEP 2 · APPLY ────────────────────────────────────────────────────────────
do $$
declare r record; v_res jsonb; n_new int := 0; n_dup int := 0;
begin
  for r in
    select t.transaction_id, t.date, t.amount_cents as c
    from public.plaid_transactions t join public.plaid_accounts a on a.account_id = t.account_id
    where t.date >= date '2026-11-01' and t.amount_cents > 0 and t.name = 'WITHDRAWAL'
      and a.role = 'main' and not coalesce(t.pending, false)
    order by t.date
  loop
    v_res := public.gl_submit_journal(
      'greenway', r.date, 'bank', 'cash-withdrawal:' || r.transaction_id,
      'Cash withdrawn from the bank for small bills in the safe (' || r.date || ')',
      jsonb_build_array(
        jsonb_build_object('account_code','10100','amount_cents', r.c,'cost_class','none',
          'description','Small bills into the little safe for change (owner, BA-5 Q3).'),
        jsonb_build_object('account_code','10200','amount_cents',-r.c,'cost_class','none',
          'description','Cash withdrawn from the operating account.')));
    if v_res->>'outcome' = 'duplicate' then n_dup := n_dup + 1; else n_new := n_new + 1; end if;
  end loop;
  raise notice 'cash withdrawals drafted: % new, % already there', n_new, n_dup;
end $$;

-- ── STEP 3 · VERIFY ───────────────────────────────────────────────────────────
select j.status, count(*), sum(l.amount_cents) filter (where l.amount_cents > 0)/100.0 as dollars
from public.gl_journals j join public.gl_journal_lines l on l.journal_id = j.id
where j.source_ref like 'cash-withdrawal:%' group by j.status;
-- expect: draft 4 $14,630.00

-- ── STEP 4 · THEN, ON THE SCREEN ──────────────────────────────────────────────
-- 1. /admin/books/drafts -> chip "Bank, drawer & cash" -> tick the 4 "Cash withdrawn" rows
--    -> Approve & post.
-- 2. /admin/books/bank -> "Auto-match": each withdrawal line is matched as an own transfer.
