-- BA-5c · Draft every PAI ATM load since 11/1/2026 as a store -> ATM loan (owner, 2026-12-23):
--   Q2 "Draft the 91 ATM loads as store->ATM loans?"  Owner: "yes please, that would be very helpful!"
--
-- Mirrors the app button exactly (/admin/books/cash-moves?tab=atm ->
-- cash-moves-service.draftAtmLoad -> cash-moves-core.planAtmVaultLoad ->
-- gl_submit_intercompany_pair). Nothing here is a new rule:
--   key      atm-load:<load date>:<cents>#<n>   (n = 1st, 2nd... load of the same amount that day)
--   ref      uuid v5 of the key, namespace 3f2a7c14-9b8e-4d55-a1c2-6e0f5b83d907 (same as sweepRefUuid)
--   store    greenway  DR 36000 Due to/from   CR 10100 Vault         source_ref <key>:greenway
--   ATM      atm       DR 10300 ATM vault      CR 36000 Due to/from   source_ref <key>:atm
--   memo     "ATM loaded with $X.XX from the store vault on <date>"
-- DRAFTS ONLY. Nothing reaches the ledger until you approve on /admin/books/drafts.
-- Because the keys match the screen, pressing the button for a load already
-- drafted here answers "duplicate" and records the money once.
-- The two loads in the week of 10/26 ($6,320) are before the 11/1 rehearsal start
-- and are left out on purpose.

-- ── STEP 1 · DRY RUN (read-only) ──────────────────────────────────────────────
select count(*) as loads, sum(cash_load_cents)/100.0 as dollars, min(load_date), max(load_date),
       count(distinct terminal_id) as terminals
from public.atm_cash_loads where load_date >= date '2026-11-01';
-- expect 94 loads, $247,100.00 as of 12/24/2026 (more if the ATM was loaded since), 1 terminal
select count(*) as already_drafted from public.gl_journals where source_ref like 'atm-load:%';
-- expect 0 the first time (a re-run is safe: every half answers "duplicate")

-- ── STEP 2 · APPLY ────────────────────────────────────────────────────────────
do $$
declare
  r record; v_key text; v_res jsonb; v_amt text;
  n_new int := 0; n_dup int := 0;
begin
  for r in
    select load_date, cash_load_cents as c,
           row_number() over (partition by load_date, cash_load_cents order by loaded_at, id) as n
    from public.atm_cash_loads
    where load_date >= date '2026-11-01'
    order by load_date, loaded_at, id
  loop
    v_key := 'atm-load:' || r.load_date || ':' || r.c || '#' || r.n;
    v_amt := to_char(r.c / 100.0, 'FM9999999990.00');   -- same as fmt(): no thousands commas
    v_res := public.gl_submit_intercompany_pair(
      extensions.uuid_generate_v5('3f2a7c14-9b8e-4d55-a1c2-6e0f5b83d907'::uuid, v_key),
      r.load_date,
      'ATM loaded with $' || v_amt || ' from the store vault on ' || r.load_date,
      'greenway',
      jsonb_build_array(
        jsonb_build_object('account_code','36000','amount_cents', r.c,'cost_class','none',
          'description','Owed to the store by the ATM business for cash loaded into the machine.'),
        jsonb_build_object('account_code','10100','amount_cents',-r.c,'cost_class','none',
          'description','Cash out of the store vault into the ATM.')),
      v_key || ':greenway',
      'atm',
      jsonb_build_array(
        jsonb_build_object('account_code','10300','amount_cents', r.c,'cost_class','none',
          'description','Cash loaded into the ATM.'),
        jsonb_build_object('account_code','36000','amount_cents',-r.c,'cost_class','none',
          'description','Owed by the ATM business to the store for the loaded cash.')),
      v_key || ':atm',
      'Recorded as a loan between your businesses (36000), as you stated for cash in the ATM. Both halves '
        || 'must be posted together so 36000 nets to zero on consolidation.');
    if v_res #>> '{half_a,outcome}' = 'duplicate' then n_dup := n_dup + 1; else n_new := n_new + 1; end if;
  end loop;
  raise notice 'ATM loads drafted: % new pairs, % already there', n_new, n_dup;
end $$;

-- ── STEP 3 · VERIFY ───────────────────────────────────────────────────────────
select e.code as books, j.status, count(*) as entries,
       sum(l.amount_cents) filter (where l.amount_cents > 0)/100.0 as dollars
from public.gl_journals j
join public.gl_entities e on e.id = j.entity_id
join public.gl_journal_lines l on l.journal_id = j.id
where j.source_ref like 'atm-load:%'
group by e.code, j.status order by 1, 2;
-- expect: the count and dollars Step 1 printed, once for atm and once for greenway
select count(*) as unpaired from (
  select intercompany_ref from public.gl_journals where source_ref like 'atm-load:%'
  group by intercompany_ref having count(*) <> 2) x;
-- expect 0

-- ── STEP 4 · THEN, ON THE SCREEN ──────────────────────────────────────────────
-- /admin/books/drafts -> chip "Intercompany" -> "Select all shown" -> "Approve & post".
-- Each row carries the "Has an assumption" flag (the loan wording above), which
-- is why "Select all routine" skips them. Post both halves together (same
-- screen, same press) so 36000 nets to zero across the two sets of books.
-- After posting: Vault 10100 drops by the Step 1 total (the overstatement found in BA-5)
-- and the ATM books show the same total loaded.
