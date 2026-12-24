-- BA-5b · Seal and bank the 25 old deposit bags (owner, 2026-12-23):
--   "For question 1, please seal and bank the 25 old bags."
--
-- Mirrors the app exactly. Nothing here is a new rule.
--   recount  deposit-bag-store.ts#saveMorningRecount (status 'counted', amount = recount)
--   seal     deposit-bag-store.ts#saveSeal (status 'deposited', sealed_at, sealed_by)
--   books    seal-bag-posting-service.ts#postSealForBag -> buildSealBagJournal:
--            DR 10400 Undeposited / CR 10100 Vault on the bag's business day,
--            source_ref 'seal-bag:<bag id>', template SEAL-BAG (auto-post), and a
--            draft if the ledger refuses the auto-post (same as submitTemplated)
--   link     deposit_bags.seal_journal_id (fill-once, 0316 trigger)
--   bank     deposit-bag-store.ts#saveBanked (banked_on, banked_by = owner)
-- Same source refs as the screen, so a re-run, or a press of "Post to the
-- books" later, answers "duplicate" and never posts twice.
--
-- THE 9 UNDECLARED BAGS (11/19-11/27 and 12/21) have no morning recount. The
-- database refuses a recount by the night counter (deposit_bags_recount_other_person),
-- so YOU must name the employee who recounts them in v_recounter below. The script
-- stops if it is left empty. It never picks a person for you.
--
-- Bank dates: bags 11/3-11/26 -> 11/27/2026 deposit; bag 11/27 and DG62640576
-- (12/21) -> 12/21/2026 deposit. Then clear deposits on /admin/books/bank
-- (see STEP 4).

-- ── STEP 1 · DRY RUN (read-only) ────────────────────────────────────────────
select b.bag_no, b.business_day, b.status, b.night_count_minor/100.0 as night,
       b.morning_count_minor/100.0 as morning, b.sealed_at is not null as sealed,
       case when b.business_day <= date '2026-11-26' then date '2026-11-27' else date '2026-12-21' end as will_bank_on
from public.deposit_bags b order by b.business_day;
-- expect 25 rows: 16 counted, 9 undeclared, none sealed. Total $162,871.07.
select sum(coalesce(morning_count_minor, night_count_minor))/100.0 as total_dollars from public.deposit_bags where sealed_at is null;

-- Pick the recounter (anyone except the person who counted that night):
select id, full_name from public.employees where coalesce(active, true) order by full_name;

-- ── STEP 2 · APPLY (one transaction) ────────────────────────────────────────
do $$
declare
  v_recounter uuid := null;  -- <<< PASTE the employee id of the recounter from STEP 1
  v_owner_emp uuid := (select id from public.employees where staff_id = '5dd52191-ff98-413b-86ad-e7dd4e50b151');
  v_owner_staff uuid := '5dd52191-ff98-413b-86ad-e7dd4e50b151';
  b record; v_amt bigint; v_res jsonb; v_lines jsonb; v_jid uuid;
  n_recount int := 0; n_seal int := 0; n_post int := 0; n_draft int := 0; n_dup int := 0; n_bank int := 0;
begin
  if v_owner_emp is null then raise exception 'Owner employee row not found; nothing changed.'; end if;
  if exists (select 1 from public.deposit_bags where status = 'undeclared' and sealed_at is null) then
    if v_recounter is null then
      raise exception 'Set v_recounter to the employee who recounts the 9 undeclared bags (STEP 1 list). Nothing changed.';
    end if;
    if exists (select 1 from public.deposit_bags where status = 'undeclared' and night_counted_by = v_recounter) then
      raise exception 'v_recounter also did a night count; the recount must be a different person. Nothing changed.';
    end if;
  end if;

  -- 2a. Morning recount for undeclared bags: the recount equals the night count
  --     (no difference, so no reason is required).
  for b in select * from public.deposit_bags where status = 'undeclared' and sealed_at is null order by business_day loop
    update public.deposit_bags
       set morning_count_minor = b.night_count_minor, morning_counted_by = v_recounter,
           morning_counted_at = now(), morning_denoms = b.night_denoms,
           status = 'counted', counted_by = v_recounter, amount_minor = b.night_count_minor,
           notes = coalesce(b.notes || ' · ', '') || 'BA-5b catch-up recount 2026-12-23 (owner)',
           updated_at = now()
     where id = b.id and sealed_at is null;
    n_recount := n_recount + 1;
  end loop;

  -- 2b. Seal, post SEAL-BAG, link, bank.
  for b in select * from public.deposit_bags where status = 'counted' and sealed_at is null order by business_day loop
    v_amt := coalesce(b.amount_minor, b.morning_count_minor);
    update public.deposit_bags set status = 'deposited', amount_minor = v_amt, sealed_at = now(),
           sealed_by = v_owner_emp, updated_at = now()
     where id = b.id and status = 'counted' and sealed_at is null;
    n_seal := n_seal + 1;

    v_lines := jsonb_build_array(
      jsonb_build_object('account_code','10400','amount_cents', v_amt,'cost_class','none','description','Sealed into bag '||b.bag_no),
      jsonb_build_object('account_code','10100','amount_cents',-v_amt,'cost_class','none','description','Cash out of safe into bag '||b.bag_no));
    begin
      v_res := public.gl_submit_journal('greenway', b.business_day, 'bank', 'seal-bag:'||b.id,
                 'Seal deposit bag '||b.bag_no, v_lines, 'SEAL-BAG', null, true);
    exception when others then
      v_res := public.gl_submit_journal('greenway', b.business_day, 'bank', 'seal-bag:'||b.id,
                 'Seal deposit bag '||b.bag_no, v_lines);
    end;
    if v_res->>'outcome' = 'duplicate' then n_dup := n_dup + 1;
    elsif v_res->>'status' = 'posted' then n_post := n_post + 1;
    else n_draft := n_draft + 1; end if;
    v_jid := (v_res->>'journal_id')::uuid;
    if v_jid is not null then
      update public.deposit_bags set seal_journal_id = v_jid where id = b.id and seal_journal_id is null;
    end if;

    update public.deposit_bags
       set banked_on = case when b.business_day <= date '2026-11-26' then date '2026-11-27' else date '2026-12-21' end,
           banked_by = v_owner_staff,
           bank_note = 'BA-5b catch-up (owner 2026-12-23): sealed and banked after the fact'
     where id = b.id and banked_on is null;
    n_bank := n_bank + 1;
  end loop;

  raise notice 'recounted %, sealed %, seal entries posted %, drafts %, already booked %, banked %',
    n_recount, n_seal, n_post, n_draft, n_dup, n_bank;
end $$;

-- ── STEP 3 · VERIFY ─────────────────────────────────────────────────────────
select status, count(*), count(seal_journal_id) as linked, count(banked_on) as banked,
       sum(amount_minor)/100.0 as dollars
from public.deposit_bags group by status;
-- expect: deposited 25, linked 25, banked 25, $162,871.07
select j.status, count(*), sum(l.amount_cents) filter (where l.account_code = '10400')/100.0 as undeposited
from public.gl_journals j join public.gl_journal_lines l on l.journal_id = j.id
where j.source_ref like 'seal-bag:%' group by j.status;
-- expect: posted 25, $162,871.07

-- ── STEP 4 · THEN, ON THE SCREEN ────────────────────────────────────────────
-- /admin/books/bank -> Deposits -> reach back to 2026-11-01 -> "Clear against bags":
--   11/27 $88,660.00 -> clears the oldest bags first (11/3 onward).
--   12/21 $77,060.00 -> the screen will REFUSE by $2,849 (only $74,211 of bagged
--     cash is left). That is correct: about 25 business days had no bag, so part
--     of the deposit came straight from the vault. Leave it; I-01 wipes the
--     rehearsal on 12/31 and 2027 opens from the 12/31 bank statement.
--   11/03 $51,900.00 -> do NOT press. It is October cash from before the cut-over.
