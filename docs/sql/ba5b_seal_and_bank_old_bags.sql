-- BA-5b . Seal the old deposit bags and put them in the books
-- (owner, 2026-12-23: "please seal and bank the 25 old bags"). Rewritten 2026-12-25.
--
-- HOW TO RUN: paste this WHOLE file into the Supabase SQL editor and press Run once.
-- Nothing needs to be filled in. The table at the end shows the result. It is one
-- transaction: if anything is refused, nothing changes. Safe to run again.
--
-- WHAT WAS WRONG BEFORE
--   1. It stopped unless a recounter was filled in for 9 bags, and refused anyone who
--      had done a night count (deposit_bags_recount_other_person).
--   2. Its last check read gl_journal_lines.account_code. There is no such column, so
--      a whole-file run would have been undone even with a recounter filled in.
--   3. It would have sealed ANY counted bag, so also a new one made since. Now only
--      business days 11/03 to 11/27/2026.
--   4. It stamped every bag "taken to the bank". That stamp can never be changed, and
--      the bags do not add up to the deposits. Bag DG62640576 was counted on 12/22,
--      AFTER the 12/21 deposit it was going to be stamped with. The stamp is now made
--      by the owner on the Deposit bags screen, only for bags that really went.
--
-- WHAT IT DOES (same as the Deposit bags screen)
--   seal   deposit-bag-store.ts#saveSeal
--   books  seal-bag-posting-service.ts: DR 10400 Undeposited / CR 10100 Vault on the
--          bag's day, source_ref 'seal-bag:<bag id>', template SEAL-BAG; a draft if the
--          ledger refuses the auto-post. Same key as the screen, so never twice.
--   link   deposit_bags.seal_journal_id
--
-- THE 8 BAGS WITH NO RECOUNT (0017 to 0024) ARE LEFT ALONE while the line below is
-- blank. Fill in a name ONLY if that person really did recount those bags.
-- This is a cash record: do not name someone who did not count.
-- Bag DG62640576 (12/21) is never touched here: recount it and seal it on the screen.

do $$
declare
  v_recounter_name text := '';   -- blank = leave the 8 bags alone. Or 'First Last', inside the quotes.

  v_owner_staff uuid := '5dd52191-ff98-413b-86ad-e7dd4e50b151';
  v_owner_emp uuid; v_recounter uuid; v_n int;
  b record; v_amt bigint; v_res jsonb; v_lines jsonb; v_jid uuid;
begin
  select id into v_owner_emp from public.employees where staff_id = v_owner_staff;
  if v_owner_emp is null then raise exception 'The owner''s employee row was not found. Nothing changed.'; end if;

  -- 1. Recounts, only when a real person is named (a former employee is fine).
  if btrim(v_recounter_name) <> '' then
    select count(*), min(id::text)::uuid into v_n, v_recounter
      from public.employees where lower(btrim(full_name)) = lower(btrim(v_recounter_name));
    if v_n <> 1 then
      raise exception '% employees are named "%". Type the full name exactly as on the Employees screen. Nothing changed.', v_n, v_recounter_name;
    end if;
    if exists (select 1 from public.deposit_bags where status = 'undeclared' and sealed_at is null
                 and business_day between date '2026-11-03' and date '2026-11-27' and night_counted_by = v_recounter) then
      raise exception '% did the night count on one of these bags. The recount must be by a different person. Nothing changed.', v_recounter_name;
    end if;
    update public.deposit_bags
       set morning_count_minor = night_count_minor, morning_counted_by = v_recounter, morning_counted_at = now(),
           morning_denoms = night_denoms, status = 'counted', counted_by = v_recounter, amount_minor = night_count_minor,
           notes = concat_ws(' . ', nullif(notes, ''), 'Recount entered after the fact on the owner''s word (BA-5b)'),
           updated_at = now()
     where status = 'undeclared' and sealed_at is null and night_count_minor is not null
       and business_day between date '2026-11-03' and date '2026-11-27';
  end if;

  -- 2. Seal, post, link.
  for b in select * from public.deposit_bags
            where status = 'counted' and sealed_at is null
              and business_day between date '2026-11-03' and date '2026-11-27'
            order by business_day for update loop
    v_amt := coalesce(b.amount_minor, b.morning_count_minor);
    update public.deposit_bags
       set status = 'deposited', amount_minor = v_amt, sealed_at = now(), sealed_by = v_owner_emp,
           notes = concat_ws(' . ', nullif(b.notes, ''), 'Seal entered after the fact (BA-5b, owner 2026-12-23)'),
           updated_at = now()
     where id = b.id;

    v_lines := jsonb_build_array(
      jsonb_build_object('account_code','10400','amount_cents', v_amt,'cost_class','none','description','Sealed into bag '||b.bag_no),
      jsonb_build_object('account_code','10100','amount_cents',-v_amt,'cost_class','none','description','Cash out of safe into bag '||b.bag_no));
    begin
      v_res := public.gl_submit_journal('greenway', b.business_day, 'bank', 'seal-bag:'||b.id,
                 'Seal deposit bag '||b.bag_no, v_lines, 'SEAL-BAG', null, true);
    exception when others then
      -- Same as the screen: a refused auto-post waits as a draft (shown in the result).
      v_res := public.gl_submit_journal('greenway', b.business_day, 'bank', 'seal-bag:'||b.id,
                 'Seal deposit bag '||b.bag_no, v_lines);
    end;
    v_jid := (v_res->>'journal_id')::uuid;
    if v_jid is null then raise exception 'Bag % got no books entry. Nothing changed.', b.bag_no; end if;
    update public.deposit_bags set seal_journal_id = v_jid where id = b.id and seal_journal_id is null;
  end loop;
end $$;

-- RESULT. Expect two rows with the name left blank:
--   sealed . books entry posted                 16 bags  $109,178.16
--   not sealed . waiting for a recount           9 bags  $53,692.91  (8 old + DG62640576)
-- "books entry draft" means the ledger refused the auto-post: tell the auditor.
select case when b.sealed_at is not null then 'sealed . books entry ' || coalesce(j.status, 'MISSING')
            when b.status = 'undeclared' then 'not sealed . waiting for a recount'
            else 'not sealed . ' || b.status end as result,
       count(*) as bags,
       to_char(sum(coalesce(b.amount_minor, b.morning_count_minor, b.night_count_minor))/100.0, 'FM$999,990.00') as dollars
from public.deposit_bags b left join public.gl_journals j on j.id = b.seal_journal_id
where b.business_day between date '2026-11-03' and date '2026-12-21'
group by 1 order by 1 desc;

-- AFTERWARDS, ON THE SCREENS
--   Deposit bags: tick "taken to the bank" only for bags that really went, with the day.
--   Books, Bank, Deposits (reach back to 2026-11-01): 11/27 $88,660.00 clears against the
--     16 bags. 12/21 $77,060.00 will be refused (not enough bagged cash). Leave it.
--     11/03 $51,900.00: do not press. It is October cash from before the cut-over.
--
-- ROLLBACK: none by design. A sealed bag cannot be changed (0316). The books entry can be
-- reversed on its own page; the year-end step clears practice entries before 1/1/2027.
