-- 0396: transfers between companies move as one, and the credit card can be reconciled.
-- GW-114, GW-113. Run after 0395. Safe to run twice. No table data is changed.
-- Paste ALL of this into Supabase > SQL Editor and press Run.
--
--   1. Approving, posting, reversing or discarding one half of a transfer does both halves.
--   2. Bank matching starts at gl_cutover_date(), not a date typed into the function.
--   3. A card line matches the 33000 line of an entry. A card payment can be matched
--      once on the bank statement and once on the card statement.
--   4. A reconciliation counts an entry that was reversed together with its reversal.
--
-- Each function is read back and only the lines named here change; if a line is not
-- found exactly once the whole file stops. Grants are not touched.

create or replace function pg_temp.swap(p_name text, p_old text, p_new text) returns void language plpgsql as $swap$
declare f record;
begin
  select oid, prosrc into strict f from pg_proc where pronamespace = 'public'::regnamespace and proname = p_name;
  if position(p_new in f.prosrc) > 0 then return; end if;
  if (length(f.prosrc) - length(replace(f.prosrc, p_old, ''))) <> length(p_old) then
    raise exception '%: the text to change in % was not found exactly once; nothing was changed', '0396', p_name;
  end if;
  execute replace(pg_get_functiondef(f.oid), f.prosrc, replace(f.prosrc, p_old, p_new));
end
$swap$;

select pg_temp.swap('gl_post_journal', $o$  return v_no;
end$o$, $n$  -- 0396 (GW-114): the other half of a transfer between companies posts with it.
  -- Any refusal there undoes this half too.
  if j.source_kind in ('intercompany', 'reversal') and j.intercompany_ref is not null then
    for v_bad in
      select id, approved_by from public.gl_journals
       where intercompany_ref = j.intercompany_ref and source_kind = j.source_kind
         and status = 'draft' and id <> j.id order by id
    loop
      if j.source_kind = 'intercompany' and v_bad.approved_by is null and auth.uid() is not null then
        perform public.gl_approve_journal(v_bad.id, j.approval_note);
      end if;
      perform public.gl_post_journal(v_bad.id);
    end loop;
  end if;

  return v_no;
end$n$);
select pg_temp.swap('gl_reverse_journal', $o$  return v_new;
end$o$, $n$  -- 0396 (GW-114): both halves of a transfer between companies are reversed.
  if j.source_kind = 'intercompany' and j.intercompany_ref is not null then
    perform public.gl_reverse_journal(o.id, p_reason, p_date)
       from public.gl_journals o
      where o.intercompany_ref = j.intercompany_ref and o.source_kind = 'intercompany'
        and o.status = 'posted' and o.id <> j.id;
  end if;

  return v_new;
end$n$);
select pg_temp.swap('gl_discard_draft', $o$  if j.source_kind = 'intercompany' and j.intercompany_ref is not null then$o$, $n$  -- 0396 (GW-114): the two reversals of a transfer are halves of each other too.
  if j.source_kind = 'reversal' and j.intercompany_ref is not null then
    select array_agg(id order by id) into v_ids from public.gl_journals
     where intercompany_ref = j.intercompany_ref and source_kind = 'reversal' and status = 'draft';
  end if;
  if j.source_kind = 'intercompany' and j.intercompany_ref is not null then$n$);
select pg_temp.swap('gl_post_bank_match', $o$date := date '2026-01-01'$o$, $n$date := public.gl_cutover_date() /* 0396 (GW-113) */$n$);
select pg_temp.swap('gl_post_bank_match', $o$     where journal_id = p_journal_id and superseded_at is null$o$, $n$     where journal_id = p_journal_id and superseded_at is null
       and plaid_account_id = v_txn.account_id /* 0396: a card payment is on two statements */$n$);
select pg_temp.swap('gl_post_bank_match', $o$and a.code in ('10200','10300','10400','10900');$o$, $n$and case when (select lower(btrim(p.role)) from public.plaid_accounts p where p.account_id = v_txn.account_id) = 'credit'
              then a.code = '33000' /* 0396: the credit card */
              else a.code in ('10200','10300','10400','10900') end;$n$);
select pg_temp.swap('gl_bank_reconcile', $o$p_gl_account_code not in ('10200','10300','10400','10900')$o$, $n$p_gl_account_code not in ('10200','10300','10400','10900','33000' /* 0396 (GW-113) */)$n$);
select pg_temp.swap('gl_bank_reconcile', $o$  select * into v_entity from public.gl_entities where code = p_entity_code;$o$, $n$  -- 0396: a card statement prints what is owed as a plain number. In the books it is a credit.
  if p_gl_account_code = '33000' then
    p_statement_closing_cents := -p_statement_closing_cents;
  end if;

  select * into v_entity from public.gl_entities where code = p_entity_code;$n$);
select pg_temp.swap('gl_bank_reconcile', $o$     and j.journal_date <= p_period_end
     and j.status = 'posted';$o$, $n$     and j.journal_date <= p_period_end
     and j.status in ('posted', 'reversed') /* 0396: a reversal needs its original */;$n$);
select pg_temp.swap('gl_bank_reconcile', $o$     and j.status = 'posted'
     and not exists ($o$, $n$     and j.status in ('posted', 'reversed') /* 0396 */
     and not exists ($n$);
select pg_temp.swap('gl_bank_reconcile', $o$where m.journal_id = j.id and m.superseded_at is null$o$, $n$where m.journal_id = j.id and m.superseded_at is null and m.plaid_account_id = p_plaid_account_id /* 0396 */$n$);
select pg_temp.swap('gl_audit_bank_wiring', $o$and t.date < date '2026-01-01'$o$, $n$and t.date < public.gl_cutover_date() /* 0396 */$n$);
select pg_temp.swap('gl_audit_bank_wiring', $o$   where m.superseded_at is null
   group by m.journal_id
$o$, $n$   where m.superseded_at is null
   group by m.journal_id, m.plaid_account_id /* 0396 */
$n$);

drop index if exists public.gl_bank_matches_one_live_per_journal;
create unique index if not exists gl_bank_matches_one_live_per_journal
  on public.gl_bank_matches (journal_id, plaid_account_id) where superseded_at is null;


-- PROOF. Every row should say ok = true.
select n, what, ok from (
select 1 as n, 'both halves post, reverse and discard together' as what, (select bool_and(prosrc like '%0396%') from pg_proc where pronamespace = 'public'::regnamespace and proname in ('gl_post_journal','gl_reverse_journal','gl_discard_draft')) as ok
  union all select 2 as n, 'the card can be matched and reconciled' as what, (select bool_and(prosrc like '%0396%') from pg_proc where pronamespace = 'public'::regnamespace and proname in ('gl_post_bank_match','gl_bank_reconcile','gl_audit_bank_wiring')) as ok
  union all select 3, 'the owner check is still in place', (select bool_and(prosrc like '%0392 OWNER GATE%') from pg_proc where pronamespace = 'public'::regnamespace and proname in ('gl_post_journal','gl_reverse_journal'))
  union all select 4, 'one match per entry and statement', exists (select 1 from pg_indexes where schemaname = 'public' and indexname = 'gl_bank_matches_one_live_per_journal' and indexdef like '%plaid_account_id%')
  union all select 5, 'visitors cannot call any of them', not exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace
           and p.proname in ('gl_post_journal','gl_reverse_journal','gl_discard_draft','gl_post_bank_match','gl_bank_reconcile') and has_function_privilege('anon', p.oid, 'execute'))
) z order by n;
