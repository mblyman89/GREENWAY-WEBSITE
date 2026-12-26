-- 0405: a bank or card statement can be reconciled, month after month.
-- GW-039, GW-113. Run after 0404. Safe to run twice. No table data is changed.
-- Paste ALL of this into Supabase > SQL Editor and press Run.
--
-- What was wrong:
--   1. A check written in January and cashed in March made February refuse to tie, because
--      only entries dated inside the month were looked at. Now everything up to the
--      statement date counts, as of that date.
--   2. A cash deposit could never be matched. Its entry moves money from 10400 to 10200, and
--      the two lines cancelled out. Now only the line for that bank account is compared.
--   3. The ATM pays two amounts a day against one entry. Only one could be matched, so the
--      other blocked the month. Now each line of an entry can be matched on its own.
--   4. A check still uncashed on opening day is its own opening row, and clears like any other.
--   5. A draft could be matched, and an entry from another company's books could be. Both
--      are refused now.

alter table public.gl_bank_matches add column if not exists journal_line_id uuid references public.gl_journal_lines(id) on delete restrict;
comment on column public.gl_bank_matches.journal_line_id is
  '0405: the one line of the entry this bank line is. NULL means the whole entry, for the usual entry with one line on this account.';

drop index if exists public.gl_bank_matches_one_live_per_journal;
create unique index if not exists gl_bank_matches_one_live_per_journal
  on public.gl_bank_matches (journal_id, plaid_account_id, (coalesce(journal_line_id, journal_id))) where superseded_at is null;

-- Which account in the books a connected account proves. NULL when it has no job.
create or replace function public.gl_bank_books_account(p_role text)
returns text language sql immutable set search_path = public as $$
  select case lower(btrim(coalesce(p_role, ''))) when 'main' then '10200' when 'atm' then '10300' when 'credit' then '33000' end;
$$;

create or replace function public.gl_post_bank_match(
  p_transaction_id text, p_journal_id uuid, p_event_kind text,
  p_confidence_milli_pct integer default 0, p_match_method text default 'manual')
returns jsonb language plpgsql security definer set search_path = public as $$
-- 0189, changed by 0396 (cutover date, the card) and 0405 (one line at a time).
declare
  v_txn      public.plaid_transactions%rowtype;
  v_bank     public.plaid_accounts%rowtype;
  v_journal  public.gl_journals%rowtype;
  v_codes    text[];
  v_cash     bigint;
  v_count    integer;
  v_expected bigint;
  v_line     uuid;
  v_id       uuid;
  v_cutover  date := public.gl_cutover_date(); /* 0396 (GW-113) */
begin
  if not public.is_owner() then
    raise exception 'GL_NOT_OWNER: only the owner may post to the books' using errcode = 'insufficient_privilege';
  end if;

  select * into v_txn from public.plaid_transactions where transaction_id = p_transaction_id;
  if not found then raise exception 'GL_BANK_MATCH_NOT_FOUND: no bank line with that id' using errcode = 'raise_exception'; end if;
  -- Locked, so two presses at once cannot both take the same entry.
  select * into v_journal from public.gl_journals where id = p_journal_id for update;
  if not found then raise exception 'GL_BANK_MATCH_NOT_FOUND: no journal with that id' using errcode = 'raise_exception'; end if;
  select * into v_bank from public.plaid_accounts where account_id = v_txn.account_id;

  if v_txn.pending then raise exception 'GL_BANK_PENDING_ROW: that bank line is still pending and cannot be posted yet' using errcode = 'raise_exception'; end if;
  if v_txn.removed then raise exception 'GL_BANK_REMOVED_ROW: the bank withdrew that line, so there is nothing to record' using errcode = 'raise_exception'; end if;
  if v_txn.date < v_cutover then
    raise exception 'GL_BANK_PRE_CUTOVER: that bank line is dated before %, which is earlier than these books begin', v_cutover using errcode = 'raise_exception';
  end if;
  if p_event_kind is null or btrim(p_event_kind) = '' then
    raise exception 'GL_BANK_UNCLASSIFIED: that line has not been identified yet, so it cannot post' using errcode = 'raise_exception';
  end if;
  if v_journal.status <> 'posted' then
    raise exception 'GL_BANK_NOT_POSTED: that entry is %, and only a posted entry can be matched. Approve it first.', v_journal.status using errcode = 'raise_exception';
  end if;
  if v_journal.entity_id is null then
    raise exception 'GL_BANK_ENTITY_MISMATCH: that entry has no entity, so it cannot be matched' using errcode = 'raise_exception';
  end if;
  if v_bank.books_entity is not null and v_bank.books_entity <> (select code from public.gl_entities where id = v_journal.entity_id) then
    raise exception 'GL_BANK_ENTITY_MISMATCH: that bank account belongs to the % books and the entry is in another set of books', v_bank.books_entity using errcode = 'raise_exception';
  end if;
  if exists (select 1 from public.gl_bank_matches where transaction_id = p_transaction_id and superseded_at is null) then
    raise exception 'GL_BANK_ALREADY_MATCHED: that bank line is already matched to an entry' using errcode = 'raise_exception';
  end if;

  v_codes := case when public.gl_bank_books_account(v_bank.role) is null then array['10200','10300','10400','10900']
                  else array[public.gl_bank_books_account(v_bank.role)] end;
  select count(*), coalesce(sum(l.amount_cents), 0) into v_count, v_cash
    from public.gl_journal_lines l join public.gl_accounts a on a.id = l.account_id
   where l.journal_id = p_journal_id and a.code = any(v_codes);
  if v_count = 0 then
    raise exception 'GL_BANK_ACCOUNT_NOT_CASH: that entry has no line on %, so there is nothing for the bank to agree with', array_to_string(v_codes, ' or ') using errcode = 'raise_exception';
  end if;

  -- Plaid POSITIVE is money out; the ledger needs a credit.
  v_expected := -v_txn.amount_cents;

  -- 0405: with several lines on this account, take the one line that is this bank line.
  if v_count > 1 and not exists (
       select 1 from public.gl_bank_matches m
        where m.journal_id = p_journal_id and m.plaid_account_id = v_txn.account_id and m.superseded_at is null and m.journal_line_id is null) then
    select l.id into v_line
      from public.gl_journal_lines l join public.gl_accounts a on a.id = l.account_id
     where l.journal_id = p_journal_id and a.code = any(v_codes) and l.amount_cents = v_expected
       and not exists (select 1 from public.gl_bank_matches m where m.journal_line_id = l.id and m.superseded_at is null)
     order by l.line_no limit 1;
    if v_line is not null then v_cash := v_expected; end if;
  end if;
  if v_line is null and exists (
       select 1 from public.gl_bank_matches
        where journal_id = p_journal_id and superseded_at is null
          and plaid_account_id = v_txn.account_id /* 0396: a card payment is on two statements */) then
    raise exception 'GL_BANK_JOURNAL_ALREADY_MATCHED: that entry is already matched to a different bank line' using errcode = 'raise_exception';
  end if;

  -- THE SIGN WALL. A backwards match still balances, so only this can catch it.
  if not public.gl_bank_sign_agrees(v_txn.amount_cents, v_cash) then
    if abs(v_cash) = abs(v_expected) then
      raise exception 'GL_BANK_SIGN_DISAGREES: the bank and the entry disagree about which way the money moved (bank % / entry %)', v_txn.amount_cents, v_cash using errcode = 'raise_exception';
    end if;
    raise exception 'GL_BANK_AMOUNT_MISMATCH: the bank shows % and the entry shows % on the cash line', v_expected, v_cash using errcode = 'raise_exception';
  end if;

  insert into public.gl_bank_matches (transaction_id, plaid_account_id, journal_id, journal_line_id, entity_id,
    plaid_amount_cents, ledger_cash_cents, event_kind, confidence_milli_pct, matched_by, match_method)
  values (p_transaction_id, v_txn.account_id, p_journal_id, v_line, v_journal.entity_id,
    v_txn.amount_cents, v_cash, btrim(p_event_kind), coalesce(p_confidence_milli_pct, 0), auth.uid(), coalesce(p_match_method, 'manual'))
  returning id into v_id;
  update public.plaid_transactions set gl_match_id = v_id, gl_journal_id = p_journal_id, gl_matched_at = now()
   where transaction_id = p_transaction_id;

  return jsonb_build_object('match_id', v_id, 'transaction_id', p_transaction_id, 'journal_id', p_journal_id, 'journal_line_id', v_line,
    'plaid_amount_cents', v_txn.amount_cents, 'ledger_cash_cents', v_cash, 'event_kind', btrim(p_event_kind));
end;
$$;

-- Every line that explains why the books and the statement differ on one date.
create or replace function public.gl_bank_rec_items(
  p_entity_code text, p_plaid_account_id text, p_gl_account_code text, p_period_end date)
returns table (side text, item_id text, journal_id uuid, item_date date, label text, source_ref text, amount_cents bigint, why text)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
declare v_open date := public.gl_cutover_date();
begin
  if not public.is_owner() then
    raise exception 'GL_NOT_OWNER: only the owner may read the books' using errcode = 'insufficient_privilege';
  end if;
  return query
  -- The bank has it. The books did not have it on that date.
  select 'bank'::text, t.transaction_id::text, null::uuid, t.date, coalesce(nullif(btrim(t.name), ''), 'Bank line')::text, null::text, (-t.amount_cents)::bigint,
         case when m.id is null then 'no_entry' else 'entry_dated_later' end::text
    from public.plaid_transactions t
    left join public.gl_bank_matches m on m.transaction_id = t.transaction_id and m.superseded_at is null
    left join public.gl_journals j on j.id = m.journal_id
   where t.account_id = p_plaid_account_id and t.date between v_open and p_period_end
     and not t.pending and not t.removed
     and (m.id is null or j.journal_date > p_period_end)
  union all
  -- The books have it. The bank did not have it on that date.
  select 'books'::text, l.id::text, j.id, j.journal_date,
         coalesce(nullif(btrim(case when j.source_kind = 'opening_balance' then 'Opening: ' || regexp_replace(coalesce(l.description, ''), '^[a-z0-9_]+: ', '') else j.memo end), ''), 'Entry')::text, j.source_ref::text, l.amount_cents::bigint,
         case when exists (select 1 from public.gl_journals o where (o.id = j.reverses_journal_id or o.reverses_journal_id = j.id)
                             and o.status in ('posted', 'reversed') and o.journal_date <= p_period_end) then 'cancelled'
              when p_gl_account_code = '10300' and (j.source_kind = 'opening_balance' or j.source_ref like 'atm-load:%' or (j.source_ref like 'atm-settle:%' and l.amount_cents < 0)) then 'machine_cash'
              else 'not_at_bank' end::text
    from public.gl_journal_lines l
    join public.gl_journals j on j.id = l.journal_id
    join public.gl_entities e on e.id = l.entity_id
    join public.gl_accounts a on a.id = l.account_id
   where e.code = p_entity_code and a.code = p_gl_account_code
     and j.journal_date <= p_period_end and j.status in ('posted', 'reversed') /* 0396: a reversal needs its original */
     -- The statement balance the books opened with is the bank's own number. Any other
     -- opening row on this account (an uncashed check, cash in the ATM) is still waiting.
     and not (coalesce(l.description, '') ~ '^(REVERSAL: )?bank_statement: '
              and (j.source_kind = 'opening_balance' or exists (select 1 from public.gl_journals o where o.id = j.reverses_journal_id and o.source_kind = 'opening_balance')))
     and not exists (
       select 1 from public.gl_bank_matches m join public.plaid_transactions t on t.transaction_id = m.transaction_id
        where m.journal_id = j.id and m.superseded_at is null and m.plaid_account_id = p_plaid_account_id
          and (m.journal_line_id is null or m.journal_line_id = l.id) and t.date <= p_period_end)
  order by 1, 4, 2;
end;
$$;

create or replace function public.gl_bank_rec_totals(
  p_entity_code text, p_plaid_account_id text, p_gl_account_code text, p_period_end date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_ledger bigint; r record;
begin
  if not public.is_owner() then
    raise exception 'GL_NOT_OWNER: only the owner may read the books' using errcode = 'insufficient_privilege';
  end if;
  -- The entity filter matters: 10200 is the same account row in all four sets of books.
  select coalesce(sum(l.amount_cents), 0) into v_ledger
    from public.gl_journal_lines l
    join public.gl_journals j on j.id = l.journal_id
    join public.gl_entities e on e.id = l.entity_id
    join public.gl_accounts a on a.id = l.account_id
   where e.code = p_entity_code and a.code = p_gl_account_code
     and j.journal_date <= p_period_end and j.status in ('posted', 'reversed');
  select coalesce(sum(i.amount_cents) filter (where i.side = 'bank'), 0) in_bank,
         coalesce(sum(i.amount_cents) filter (where i.side = 'books'), 0) in_books,
         count(*) filter (where i.why = 'no_entry') unrecorded
    into r from public.gl_bank_rec_items(p_entity_code, p_plaid_account_id, p_gl_account_code, p_period_end) i;
  return jsonb_build_object('ledger', v_ledger, 'in_bank', r.in_bank, 'in_books', r.in_books, 'unrecorded', r.unrecorded);
end;
$$;

create or replace function public.gl_bank_reconcile(
  p_entity_code text, p_plaid_account_id text, p_gl_account_code text,
  p_period_start date, p_period_end date, p_statement_closing_cents bigint)
returns jsonb language plpgsql security definer set search_path = public as $$
-- 0189, changed by 0396 (the card) and 0405 (everything up to the statement date).
declare
  v_entity public.gl_entities%rowtype;
  v_bank   public.plaid_accounts%rowtype;
  t        jsonb;
  v_ledger bigint; v_in_bank bigint; v_in_books bigint; v_unrecorded integer;
  v_diff   bigint; v_id uuid;
begin
  if not public.is_owner() then
    raise exception 'GL_NOT_OWNER: only the owner may post to the books' using errcode = 'insufficient_privilege';
  end if;
  select * into v_entity from public.gl_entities where code = p_entity_code;
  if not found then raise exception 'GL_BANK_MATCH_NOT_FOUND: no entity with code %', p_entity_code using errcode = 'raise_exception'; end if;
  if not exists (select 1 from public.gl_accounts where code = p_gl_account_code and (allowed_entity_codes is null or p_entity_code = any(allowed_entity_codes))) then
    raise exception 'GL_BANK_MATCH_NOT_FOUND: no account % available to the % books', p_gl_account_code, p_entity_code using errcode = 'raise_exception';
  end if;
  if p_gl_account_code not in ('10200','10300','10400','10900','33000' /* 0396 (GW-113) */) then
    raise exception 'GL_BANK_ACCOUNT_NOT_CASH: % is not a bank or card account, so a statement cannot prove its balance', p_gl_account_code using errcode = 'raise_exception';
  end if;
  select * into v_bank from public.plaid_accounts where account_id = p_plaid_account_id;
  if public.gl_bank_books_account(v_bank.role) is distinct from p_gl_account_code or v_bank.books_entity is distinct from p_entity_code then
    raise exception 'GL_BANK_ENTITY_MISMATCH: that account belongs to % in the % books', coalesce(public.gl_bank_books_account(v_bank.role), 'no account'), coalesce(v_bank.books_entity, 'unknown') using errcode = 'raise_exception';
  end if;
  if p_period_end < public.gl_cutover_date() - 1 then
    raise exception 'GL_BANK_PRE_CUTOVER: these books begin on %, so an earlier statement cannot be reconciled', public.gl_cutover_date() using errcode = 'raise_exception';
  end if;

  -- 0396: a card statement prints what is owed as a plain number. In the books it is a credit.
  if p_gl_account_code = '33000' then p_statement_closing_cents := -p_statement_closing_cents; end if;

  t := public.gl_bank_rec_totals(p_entity_code, p_plaid_account_id, p_gl_account_code, p_period_end);
  v_ledger := (t->>'ledger')::bigint; v_in_bank := (t->>'in_bank')::bigint;
  v_in_books := (t->>'in_books')::bigint; v_unrecorded := (t->>'unrecorded')::integer;
  -- Both sides are brought to the same day. What is left over is unexplained. NEVER plugged.
  v_diff := (v_ledger + v_in_bank) - (p_statement_closing_cents + v_in_books);

  insert into public.gl_bank_reconciliations (entity_id, plaid_account_id, gl_account_code, period_start, period_end,
    statement_closing_cents, ledger_balance_cents, in_bank_not_books_cents, in_books_not_bank_cents,
    adjusted_ledger_cents, adjusted_bank_cents, difference_cents, ties, unrecorded_item_count, complete)
  values (v_entity.id, p_plaid_account_id, p_gl_account_code, p_period_start, p_period_end,
    p_statement_closing_cents, v_ledger, v_in_bank, v_in_books,
    v_ledger + v_in_bank, p_statement_closing_cents + v_in_books, v_diff, v_diff = 0, v_unrecorded, v_diff = 0 and v_unrecorded = 0)
  on conflict (entity_id, plaid_account_id, period_start, period_end) do update set
    statement_closing_cents = excluded.statement_closing_cents, ledger_balance_cents = excluded.ledger_balance_cents,
    in_bank_not_books_cents = excluded.in_bank_not_books_cents, in_books_not_bank_cents = excluded.in_books_not_bank_cents,
    adjusted_ledger_cents = excluded.adjusted_ledger_cents, adjusted_bank_cents = excluded.adjusted_bank_cents,
    difference_cents = excluded.difference_cents, ties = excluded.ties,
    unrecorded_item_count = excluded.unrecorded_item_count, complete = excluded.complete,
    -- Running it again removes the sign-off: it was for the old numbers.
    signed_off_by = null, signed_off_at = null, updated_at = now()
  returning id into v_id;

  return jsonb_build_object('reconciliation_id', v_id, 'statement_closing_cents', p_statement_closing_cents, 'ledger_balance_cents', v_ledger,
    'unrecorded_item_count', v_unrecorded, 'complete', v_diff = 0 and v_unrecorded = 0,
    'in_bank_not_books_cents', v_in_bank, 'in_books_not_bank_cents', v_in_books,
    'adjusted_ledger_cents', v_ledger + v_in_bank, 'adjusted_bank_cents', p_statement_closing_cents + v_in_books,
    'difference_cents', v_diff, 'ties', v_diff = 0);
end;
$$;

create or replace function public.gl_sign_off_bank_reconciliation(p_reconciliation_id uuid, p_notes text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r public.gl_bank_reconciliations%rowtype; t jsonb;
begin
  if not public.is_owner() then
    raise exception 'GL_NOT_OWNER: only the owner may post to the books' using errcode = 'insufficient_privilege';
  end if;
  select * into r from public.gl_bank_reconciliations where id = p_reconciliation_id for update;
  if not found then raise exception 'GL_BANK_MATCH_NOT_FOUND: no reconciliation with that id' using errcode = 'raise_exception'; end if;
  if r.signed_off_at is not null then
    raise exception 'GL_BANK_ALREADY_SIGNED_OFF: that period was already signed off on %', r.signed_off_at using errcode = 'raise_exception';
  end if;
  -- 0405: sign what is true now, not what was true when it was last run.
  t := public.gl_bank_rec_totals((select code from public.gl_entities where id = r.entity_id), r.plaid_account_id, r.gl_account_code, r.period_end);
  if (t->>'ledger')::bigint <> r.ledger_balance_cents or (t->>'in_bank')::bigint <> r.in_bank_not_books_cents
     or (t->>'in_books')::bigint <> r.in_books_not_bank_cents or (t->>'unrecorded')::integer <> r.unrecorded_item_count then
    raise exception 'GL_BANK_CHANGED: the books or the bank lines changed since this was run. Run it again, look at the result, then sign off.' using errcode = 'raise_exception';
  end if;
  if r.unrecorded_item_count > 0 then
    raise exception 'GL_BANK_UNRECORDED_ITEMS: % bank line(s) up to this date still have no entry against them. The numbers may agree, but the books are not finished. Post those entries, match them, run this again, then sign off.', r.unrecorded_item_count using errcode = 'raise_exception';
  end if;
  if not r.ties then
    raise exception 'GL_BANK_DOES_NOT_TIE: this period is out by % cents. Find the missing line. Never adjust it away.', r.difference_cents using errcode = 'raise_exception';
  end if;
  update public.gl_bank_reconciliations
     set signed_off_by = auth.uid(), signed_off_at = now(), notes = coalesce(nullif(btrim(p_notes), ''), notes), updated_at = now()
   where id = r.id;
  return jsonb_build_object('reconciliation_id', r.id, 'signed_off', true, 'period_start', r.period_start, 'period_end', r.period_end, 'complete', r.complete);
end;
$$;

-- The self check: two matches on one entry are fine when they are two different lines.
do $self$
declare f record; o text := 'group by m.journal_id, m.plaid_account_id /* 0396 */';
        n text := 'group by m.journal_id, m.plaid_account_id /* 0396 */, coalesce(m.journal_line_id, m.journal_id) /* 0405 */';
begin
  select oid, prosrc into strict f from pg_proc where pronamespace = 'public'::regnamespace and proname = 'gl_audit_bank_wiring';
  if position(n in f.prosrc) > 0 then return; end if;
  if position(o in f.prosrc) = 0 then raise exception '0405: run 0396 first; nothing was changed'; end if;
  execute replace(pg_get_functiondef(f.oid), f.prosrc, replace(f.prosrc, o, n));
end $self$;

revoke all on function public.gl_bank_books_account(text), public.gl_post_bank_match(text, uuid, text, integer, text),
  public.gl_bank_rec_items(text, text, text, date), public.gl_bank_rec_totals(text, text, text, date),
  public.gl_bank_reconcile(text, text, text, date, date, bigint), public.gl_sign_off_bank_reconciliation(uuid, text) from public, anon;
grant execute on function public.gl_bank_books_account(text), public.gl_post_bank_match(text, uuid, text, integer, text),
  public.gl_bank_rec_items(text, text, text, date), public.gl_bank_rec_totals(text, text, text, date),
  public.gl_bank_reconcile(text, text, text, date, date, bigint), public.gl_sign_off_bank_reconciliation(uuid, text) to authenticated, service_role;

-- PROOF. Every row should say ok = true.
select n, what, ok from (
  select 1 n, 'one entry can be matched line by line' what, exists (select 1 from pg_indexes where schemaname = 'public' and indexname = 'gl_bank_matches_one_live_per_journal' and indexdef like '%journal_line_id%') ok
  union all select 2, 'everything up to the statement date counts', (select prosrc like '%gl_bank_rec_totals%' from pg_proc where pronamespace = 'public'::regnamespace and proname = 'gl_bank_reconcile')
  union all select 3, 'every function checks for the owner', (select count(*) = 5 and bool_and(prosrc like '%is_owner()%') from pg_proc where pronamespace = 'public'::regnamespace and proname in ('gl_post_bank_match','gl_bank_rec_items','gl_bank_rec_totals','gl_bank_reconcile','gl_sign_off_bank_reconciliation'))
  union all select 4, 'visitors cannot call any of them', not exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('gl_post_bank_match','gl_bank_rec_items','gl_bank_rec_totals','gl_bank_reconcile','gl_sign_off_bank_reconciliation') and has_function_privilege('anon', p.oid, 'execute'))
) z order by n;
