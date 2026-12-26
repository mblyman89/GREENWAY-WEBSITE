-- Rollback for 0405_reconcile_by_month_end.sql
-- Puts back the matching, reconciling and sign-off functions as they were on 12/25/2026 (0189 as changed by 0392 and 0396).
-- No match or reconciliation is removed. If an entry has been matched line by line, the first
-- statement refuses: undo those matches on Bank matching first.

do $$ begin
  if exists (select 1 from public.gl_bank_matches where superseded_at is null group by journal_id, plaid_account_id having count(*) > 1) then
    raise exception '0405 rollback: an entry has two matched lines on one account. Undo those matches first; nothing was changed.';
  end if;
end $$;

CREATE OR REPLACE FUNCTION public.gl_bank_reconcile(p_entity_code text, p_plaid_account_id text, p_gl_account_code text, p_period_start date, p_period_end date, p_statement_closing_cents bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_entity      public.gl_entities%rowtype;
  v_account     public.gl_accounts%rowtype;
  v_ledger      bigint := 0;
  v_in_bank     bigint := 0;
  v_in_books    bigint := 0;
  v_adj_ledger  bigint;
  v_adj_bank    bigint;
  v_difference  bigint;
  v_ties        boolean;
  v_unrecorded  integer := 0;
  v_complete    boolean;
  v_id          uuid;
begin
  if not public.is_owner() then
    raise exception 'GL_NOT_OWNER: only the owner may post to the books'
      using errcode = 'insufficient_privilege';
  end if;

  -- 0396: a card statement prints what is owed as a plain number. In the books it is a credit.
  if p_gl_account_code = '33000' then
    p_statement_closing_cents := -p_statement_closing_cents;
  end if;

  select * into v_entity from public.gl_entities where code = p_entity_code;
  if not found then
    raise exception 'GL_BANK_MATCH_NOT_FOUND: no entity with code %', p_entity_code
      using errcode = 'raise_exception';
  end if;

  -- NOTE ON THE CHART OF ACCOUNTS: gl_accounts has NO entity_id column. The
  -- chart is SHARED across all four sets of books, and an account is scoped to
  -- particular entities by `allowed_entity_codes` (NULL meaning "available to
  -- every entity") — see migration 0172 §1 and the gl_submit_journal check at
  -- 0172 lines 727-728. The per-entity separation lives on gl_journal_lines,
  -- which carries its own entity_id.
  --
  -- This was originally written as `where code = ... and entity_id = ...`, which
  -- is a column that does not exist. plpgsql does not validate a function body
  -- when the function is created, so the migration applied perfectly cleanly and
  -- the function was broken only when someone actually called it. It was caught
  -- by running it against a real database, which is exactly why that step is not
  -- optional.
  select * into v_account
    from public.gl_accounts
   where code = p_gl_account_code
     and (allowed_entity_codes is null or p_entity_code = any(allowed_entity_codes));
  if not found then
    raise exception 'GL_BANK_MATCH_NOT_FOUND: no account % available to the % books', p_gl_account_code, p_entity_code
      using errcode = 'raise_exception';
  end if;

  if p_gl_account_code not in ('10200','10300','10400','10900','33000' /* 0396 (GW-113) */) then
    raise exception 'GL_BANK_ACCOUNT_NOT_CASH: % is not a cash account, so a bank statement cannot prove its balance', p_gl_account_code
      using errcode = 'raise_exception';
  end if;

  -- The ledger balance of the cash account through the period end. Signed
  -- ledger convention throughout: positive = debit = money.
  --
  -- THE `l.entity_id` FILTER IS LOAD-BEARING. Because the chart of accounts is
  -- shared, account 10200 is the SAME gl_accounts row for the shop, the ATM
  -- business and the land. Summing on account_id alone would silently blend all
  -- four sets of books into one balance — the exact commingling that IRM
  -- 4.10.4.2.3.4(4)(j) calls out, produced by the tool meant to prevent it, and
  -- it would never look wrong because the number would still be a plausible
  -- balance.
  select coalesce(sum(l.amount_cents), 0) into v_ledger
    from public.gl_journal_lines l
    join public.gl_journals j on j.id = l.journal_id
   where l.account_id = v_account.id
     and l.entity_id = v_entity.id
     and j.journal_date <= p_period_end
     and j.status in ('posted', 'reversed') /* 0396: a reversal needs its original */;

  -- Settled bank lines in the period with no entry yet. Negated on the way in,
  -- because Plaid POSITIVE = money out and the ledger needs a credit.
  --
  -- The COUNT is taken at the same time and is every bit as important as the
  -- sum: these lines are real money that has already moved with nothing written
  -- down against it. They are NOT timing differences and they do not clear
  -- themselves. See the D8 note on the table definition - the sum alone can net
  -- to a figure that makes the month look balanced while entries are missing.
  select coalesce(sum(-t.amount_cents), 0), count(*)
    into v_in_bank, v_unrecorded
    from public.plaid_transactions t
   where t.account_id = p_plaid_account_id
     and t.date between p_period_start and p_period_end
     and t.pending = false
     and t.removed = false
     and t.gl_match_id is null;

  -- Entries on the books that have not reached the bank: uncashed cheques and
  -- deposits in transit. These are NOT errors — they are correctly recorded and
  -- correctly not yet cleared, so the STATEMENT is adjusted for them.
  select coalesce(sum(l.amount_cents), 0) into v_in_books
    from public.gl_journal_lines l
    join public.gl_journals j on j.id = l.journal_id
   where l.account_id = v_account.id
     and l.entity_id = v_entity.id
     and j.journal_date between p_period_start and p_period_end
     and j.status in ('posted', 'reversed') /* 0396 */
     and not exists (
       select 1 from public.gl_bank_matches m
        where m.journal_id = j.id and m.superseded_at is null and m.plaid_account_id = p_plaid_account_id /* 0396 */
     );

  v_adj_ledger := v_ledger + v_in_bank;
  v_adj_bank   := p_statement_closing_cents + v_in_books;
  v_difference := v_adj_ledger - v_adj_bank;
  v_ties       := (v_difference = 0);
  -- TIES IS ARITHMETIC. COMPLETE IS TRUTH.
  v_complete   := (v_ties and v_unrecorded = 0);

  insert into public.gl_bank_reconciliations (
    entity_id, plaid_account_id, gl_account_code, period_start, period_end,
    statement_closing_cents, ledger_balance_cents,
    in_bank_not_books_cents, in_books_not_bank_cents,
    adjusted_ledger_cents, adjusted_bank_cents, difference_cents, ties,
    unrecorded_item_count, complete
  ) values (
    v_entity.id, p_plaid_account_id, p_gl_account_code, p_period_start, p_period_end,
    p_statement_closing_cents, v_ledger, v_in_bank, v_in_books,
    v_adj_ledger, v_adj_bank, v_difference, v_ties,
    v_unrecorded, v_complete
  )
  on conflict (entity_id, plaid_account_id, period_start, period_end)
  do update set
    statement_closing_cents = excluded.statement_closing_cents,
    ledger_balance_cents    = excluded.ledger_balance_cents,
    in_bank_not_books_cents = excluded.in_bank_not_books_cents,
    in_books_not_bank_cents = excluded.in_books_not_bank_cents,
    adjusted_ledger_cents   = excluded.adjusted_ledger_cents,
    adjusted_bank_cents     = excluded.adjusted_bank_cents,
    difference_cents        = excluded.difference_cents,
    ties                    = excluded.ties,
    unrecorded_item_count   = excluded.unrecorded_item_count,
    complete                = excluded.complete,
    -- RE-RUNNING A RECONCILIATION REVOKES ITS SIGN-OFF. The facts underneath it
    -- have just been recomputed; a signature that predates the recomputation no
    -- longer attests to anything. Michael signs the numbers he actually saw.
    signed_off_by           = null,
    signed_off_at           = null,
    updated_at              = now()
  returning id into v_id;

  return jsonb_build_object(
    'reconciliation_id',       v_id,
    'statement_closing_cents', p_statement_closing_cents,
    'ledger_balance_cents',    v_ledger,
    'unrecorded_item_count',   v_unrecorded,
    'complete',                v_complete,
    'in_bank_not_books_cents', v_in_bank,
    'in_books_not_bank_cents', v_in_books,
    'adjusted_ledger_cents',   v_adj_ledger,
    'adjusted_bank_cents',     v_adj_bank,
    'difference_cents',        v_difference,
    'ties',                    v_ties
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.gl_post_bank_match(p_transaction_id text, p_journal_id uuid, p_event_kind text, p_confidence_milli_pct integer DEFAULT 0, p_match_method text DEFAULT 'manual'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_txn        public.plaid_transactions%rowtype;
  v_journal    public.gl_journals%rowtype;
  v_cash_cents bigint;
  v_cash_count integer;
  v_expected   bigint;
  v_match_id   uuid;
  v_cutover    date := public.gl_cutover_date() /* 0396 (GW-113) */;
begin
  -- OWNER-ONLY. Verbatim owner directive: "there is no reason anyone else needs
  -- to see my books or my financials ever." An admin may still pay vendors and
  -- run payroll; what an admin may not do is write the ledger the tax return is
  -- built from, because only the owner signs that return.
  if not public.is_owner() then
    raise exception 'GL_NOT_OWNER: only the owner may post to the books'
      using errcode = 'insufficient_privilege';
  end if;

  select * into v_txn
    from public.plaid_transactions
   where transaction_id = p_transaction_id;

  if not found then
    raise exception 'GL_BANK_MATCH_NOT_FOUND: no bank line with that id'
      using errcode = 'raise_exception';
  end if;

  select * into v_journal from public.gl_journals where id = p_journal_id;
  if not found then
    raise exception 'GL_BANK_MATCH_NOT_FOUND: no journal with that id'
      using errcode = 'raise_exception';
  end if;

  -- A pending line's amount AND date can both still change, and some vanish.
  -- Posting one creates an entry whose source later contradicts it.
  if v_txn.pending then
    raise exception 'GL_BANK_PENDING_ROW: that bank line is still pending and cannot be posted yet'
      using errcode = 'raise_exception';
  end if;

  -- removed = true is Plaid's soft delete: the bank reversed or cancelled it.
  -- The correct entry for an event that did not happen is no entry at all.
  if v_txn.removed then
    raise exception 'GL_BANK_REMOVED_ROW: the bank withdrew that line, so there is nothing to record'
      using errcode = 'raise_exception';
  end if;

  -- Standing rule 10: the line in the sand. Anything earlier belongs to the Sage
  -- books and to closed, filed years.
  if v_txn.date < v_cutover then
    raise exception 'GL_BANK_PRE_CUTOVER: that bank line is dated before %, which is earlier than these books begin', v_cutover
      using errcode = 'raise_exception';
  end if;

  if p_event_kind is null or btrim(p_event_kind) = '' then
    raise exception 'GL_BANK_UNCLASSIFIED: that line has not been identified yet, so it cannot post'
      using errcode = 'raise_exception';
  end if;

  -- Double-posting, BOTH directions. The unique indexes in §2 also enforce this
  -- at the storage layer; these raises exist so the owner gets a sentence he can
  -- act on instead of a constraint-violation string.
  if exists (
    select 1 from public.gl_bank_matches
     where transaction_id = p_transaction_id and superseded_at is null
  ) then
    raise exception 'GL_BANK_ALREADY_MATCHED: that bank line is already matched to an entry'
      using errcode = 'raise_exception';
  end if;

  if exists (
    select 1 from public.gl_bank_matches
     where journal_id = p_journal_id and superseded_at is null
       and plaid_account_id = v_txn.account_id /* 0396: a card payment is on two statements */
  ) then
    raise exception 'GL_BANK_JOURNAL_ALREADY_MATCHED: that entry is already matched to a different bank line'
      using errcode = 'raise_exception';
  end if;

  -- Find the cash line on the journal. Cash accounts are 10200 (Bank —
  -- Operating), 10300 (Bank — ATM Vault), 10400 (Undeposited Funds) and 10900
  -- (Cash — Clearing/In Transit): all seeded in migration 0173, none invented
  -- here.
  select count(*), coalesce(sum(l.amount_cents), 0)
    into v_cash_count, v_cash_cents
    from public.gl_journal_lines l
    join public.gl_accounts a on a.id = l.account_id
   where l.journal_id = p_journal_id
     and case when (select lower(btrim(p.role)) from public.plaid_accounts p where p.account_id = v_txn.account_id) = 'credit'
              then a.code = '33000' /* 0396: the credit card */
              else a.code in ('10200','10300','10400','10900') end;

  if v_cash_count = 0 then
    raise exception 'GL_BANK_ACCOUNT_NOT_CASH: that entry has no cash line, so there is nothing for the bank to agree with'
      using errcode = 'raise_exception';
  end if;

  -- ── THE SIGN WALL ──────────────────────────────────────────────────────────
  -- Checked BEFORE the amount, and the order matters. If both the sign and the
  -- magnitude are wrong, the sign is the more dangerous error and the more
  -- useful thing to be told, because a magnitude error is visible on inspection
  -- and a sign error is not.
  v_expected := -v_txn.amount_cents;

  if not public.gl_bank_sign_agrees(v_txn.amount_cents, v_cash_cents) then
    if abs(v_cash_cents) = abs(v_expected) then
      raise exception 'GL_BANK_SIGN_DISAGREES: the bank and the entry disagree about which way the money moved (bank % / entry %)',
        v_txn.amount_cents, v_cash_cents
        using errcode = 'raise_exception';
    else
      raise exception 'GL_BANK_AMOUNT_MISMATCH: the bank shows % and the entry shows % on the cash line',
        v_expected, v_cash_cents
        using errcode = 'raise_exception';
    end if;
  end if;

  -- Four separate sets of books. Money that crosses between them is a loan or a
  -- distribution, never a shared entry. IRM 4.10.4.2.3.4(4)(j).
  if v_journal.entity_id is null then
    raise exception 'GL_BANK_ENTITY_MISMATCH: that entry has no entity, so it cannot be matched'
      using errcode = 'raise_exception';
  end if;

  insert into public.gl_bank_matches (
    transaction_id, plaid_account_id, journal_id, entity_id,
    plaid_amount_cents, ledger_cash_cents, event_kind,
    confidence_milli_pct, matched_by, match_method
  ) values (
    p_transaction_id, v_txn.account_id, p_journal_id, v_journal.entity_id,
    v_txn.amount_cents, v_cash_cents, btrim(p_event_kind),
    coalesce(p_confidence_milli_pct, 0), auth.uid(), coalesce(p_match_method, 'manual')
  )
  returning id into v_match_id;

  -- Stamp the bridge so the paper and the ledger point at each other, which is
  -- what WAC 314-55-087(2)(b) means by tracing in both directions.
  update public.plaid_transactions
     set gl_match_id   = v_match_id,
         gl_journal_id = p_journal_id,
         gl_matched_at = now()
   where transaction_id = p_transaction_id;

  return jsonb_build_object(
    'match_id',          v_match_id,
    'transaction_id',    p_transaction_id,
    'journal_id',        p_journal_id,
    'plaid_amount_cents', v_txn.amount_cents,
    'ledger_cash_cents',  v_cash_cents,
    'event_kind',        btrim(p_event_kind)
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.gl_sign_off_bank_reconciliation(p_reconciliation_id uuid, p_notes text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  r public.gl_bank_reconciliations%rowtype;
begin
  if not public.is_owner() then
    raise exception 'GL_NOT_OWNER: only the owner may post to the books'
      using errcode = 'insufficient_privilege';
  end if;

  select * into r from public.gl_bank_reconciliations
   where id = p_reconciliation_id for update;
  if not found then
    raise exception 'GL_BANK_MATCH_NOT_FOUND: no reconciliation with that id'
      using errcode = 'raise_exception';
  end if;

  if r.signed_off_at is not null then
    raise exception 'GL_BANK_ALREADY_SIGNED_OFF: that period was already signed off on %', r.signed_off_at
      using errcode = 'raise_exception';
  end if;

  -- THE REFUSAL THAT MATTERS. Named separately from "it does not tie", because
  -- the two mean completely different things and deserve different advice.
  if r.unrecorded_item_count > 0 then
    raise exception 'GL_BANK_UNRECORDED_ITEMS: % bank line(s) in this period still have no entry against them. The books balance, but they are not finished - money has moved that is written down nowhere. Post those entries, run the reconciliation again, then sign off.', r.unrecorded_item_count
      using errcode = 'raise_exception';
  end if;

  if not r.ties then
    raise exception 'GL_BANK_DOES_NOT_TIE: this period is out by % cents. You may sign off an unexplained difference, but you must say what it is in a note. Never adjust it away.', r.difference_cents
      using errcode = 'raise_exception';
  end if;

  update public.gl_bank_reconciliations
     set signed_off_by = auth.uid(),
         signed_off_at = now(),
         notes         = coalesce(nullif(btrim(p_notes), ''), notes),
         updated_at    = now()
   where id = r.id;

  return jsonb_build_object(
    'reconciliation_id', r.id,
    'signed_off',        true,
    'period_start',      r.period_start,
    'period_end',        r.period_end,
    'complete',          r.complete
  );
end;
$function$;

do $self$
declare f record; n text := ', coalesce(m.journal_line_id, m.journal_id) /* 0405 */';
begin
  select oid, prosrc into strict f from pg_proc where pronamespace = 'public'::regnamespace and proname = 'gl_audit_bank_wiring';
  if position(n in f.prosrc) = 0 then return; end if;
  execute replace(pg_get_functiondef(f.oid), f.prosrc, replace(f.prosrc, n, ''));
end $self$;

drop function if exists public.gl_bank_rec_totals(text, text, text, date);
drop function if exists public.gl_bank_rec_items(text, text, text, date);
drop function if exists public.gl_bank_books_account(text);
drop index if exists public.gl_bank_matches_one_live_per_journal;
create unique index if not exists gl_bank_matches_one_live_per_journal
  on public.gl_bank_matches (journal_id, plaid_account_id) where superseded_at is null;
alter table public.gl_bank_matches drop column if exists journal_line_id;

select 'rolled back' as what, not exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace and proname = 'gl_bank_rec_items') as ok;
