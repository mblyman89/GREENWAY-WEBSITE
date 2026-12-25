-- Rollback for 0396: puts back the exact lines it changed. If a card payment was already
-- matched on both statements, un-match one of them first or the index will refuse.

create or replace function pg_temp.swap(p_name text, p_old text, p_new text) returns void language plpgsql as $swap$
declare f record;
begin
  select oid, prosrc into strict f from pg_proc where pronamespace = 'public'::regnamespace and proname = p_name;
  if position(p_old in f.prosrc) = 0 then return; end if;
  if (length(f.prosrc) - length(replace(f.prosrc, p_old, ''))) <> length(p_old) then
    raise exception '%: the text to change in % was not found exactly once; nothing was changed', '0396 rollback', p_name;
  end if;
  execute replace(pg_get_functiondef(f.oid), f.prosrc, replace(f.prosrc, p_old, p_new));
end
$swap$;

select pg_temp.swap('gl_audit_bank_wiring', $o$   where m.superseded_at is null
   group by m.journal_id, m.plaid_account_id /* 0396 */
$o$, $n$   where m.superseded_at is null
   group by m.journal_id
$n$);
select pg_temp.swap('gl_audit_bank_wiring', $o$and t.date < public.gl_cutover_date() /* 0396 */$o$, $n$and t.date < date '2026-01-01'$n$);
select pg_temp.swap('gl_bank_reconcile', $o$where m.journal_id = j.id and m.superseded_at is null and m.plaid_account_id = p_plaid_account_id /* 0396 */$o$, $n$where m.journal_id = j.id and m.superseded_at is null$n$);
select pg_temp.swap('gl_bank_reconcile', $o$     and j.status in ('posted', 'reversed') /* 0396 */
     and not exists ($o$, $n$     and j.status = 'posted'
     and not exists ($n$);
select pg_temp.swap('gl_bank_reconcile', $o$     and j.journal_date <= p_period_end
     and j.status in ('posted', 'reversed') /* 0396: a reversal needs its original */;$o$, $n$     and j.journal_date <= p_period_end
     and j.status = 'posted';$n$);
select pg_temp.swap('gl_bank_reconcile', $o$  -- 0396: a card statement prints what is owed as a plain number. In the books it is a credit.
  if p_gl_account_code = '33000' then
    p_statement_closing_cents := -p_statement_closing_cents;
  end if;

  select * into v_entity from public.gl_entities where code = p_entity_code;$o$, $n$  select * into v_entity from public.gl_entities where code = p_entity_code;$n$);
select pg_temp.swap('gl_bank_reconcile', $o$p_gl_account_code not in ('10200','10300','10400','10900','33000' /* 0396 (GW-113) */)$o$, $n$p_gl_account_code not in ('10200','10300','10400','10900')$n$);
select pg_temp.swap('gl_post_bank_match', $o$and case when (select lower(btrim(p.role)) from public.plaid_accounts p where p.account_id = v_txn.account_id) = 'credit'
              then a.code = '33000' /* 0396: the credit card */
              else a.code in ('10200','10300','10400','10900') end;$o$, $n$and a.code in ('10200','10300','10400','10900');$n$);
select pg_temp.swap('gl_post_bank_match', $o$     where journal_id = p_journal_id and superseded_at is null
       and plaid_account_id = v_txn.account_id /* 0396: a card payment is on two statements */$o$, $n$     where journal_id = p_journal_id and superseded_at is null$n$);
select pg_temp.swap('gl_post_bank_match', $o$date := public.gl_cutover_date() /* 0396 (GW-113) */$o$, $n$date := date '2026-01-01'$n$);
select pg_temp.swap('gl_discard_draft', $o$  -- 0396 (GW-114): the two reversals of a transfer are halves of each other too.
  if j.source_kind = 'reversal' and j.intercompany_ref is not null then
    select array_agg(id order by id) into v_ids from public.gl_journals
     where intercompany_ref = j.intercompany_ref and source_kind = 'reversal' and status = 'draft';
  end if;
  if j.source_kind = 'intercompany' and j.intercompany_ref is not null then$o$, $n$  if j.source_kind = 'intercompany' and j.intercompany_ref is not null then$n$);
select pg_temp.swap('gl_reverse_journal', $o$  -- 0396 (GW-114): both halves of a transfer between companies are reversed.
  if j.source_kind = 'intercompany' and j.intercompany_ref is not null then
    perform public.gl_reverse_journal(o.id, p_reason, p_date)
       from public.gl_journals o
      where o.intercompany_ref = j.intercompany_ref and o.source_kind = 'intercompany'
        and o.status = 'posted' and o.id <> j.id;
  end if;

  return v_new;
end$o$, $n$  return v_new;
end$n$);
select pg_temp.swap('gl_post_journal', $o$  -- 0396 (GW-114): the other half of a transfer between companies posts with it.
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
end$o$, $n$  return v_no;
end$n$);

drop index if exists public.gl_bank_matches_one_live_per_journal;
create unique index gl_bank_matches_one_live_per_journal
  on public.gl_bank_matches (journal_id) where superseded_at is null;

