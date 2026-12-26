-- 0403_year_end_step.sql   (GW-134, bible 15 I-01: start the 2027 books clean)
--
-- November and December 2026 are practice. On or after 1/1/2027 the owner
-- presses one button that, in ONE transaction:
--   1. copies every practice entry, with its lines, into gl_practice_archive;
--   2. clears those entries from the books;
--   3. moves the opening date from 10/31/2026 to 12/31/2026;
--   4. locks the 2026 months.
-- Sales, lots, counts, deliveries, payroll runs, bank lines, the chart of
-- accounts and the staged opening rows are not touched.
--
-- RUNNING THIS FILE CLEARS NOTHING. It only makes the preview and the button.
-- The database refuses the button before 1/1/2027.
--
-- Idempotent. Owner only.

create table if not exists public.gl_year_end_runs (
  id          uuid primary key default gen_random_uuid(),
  opened_on   date not null unique,           -- first day of the new books
  ran_at      timestamptz not null default now(),
  ran_by      uuid,
  summary     jsonb not null
);

create table if not exists public.gl_practice_archive (
  id           uuid primary key,              -- the id the row had in the books
  run_id       uuid not null references public.gl_year_end_runs(id),
  kind         text not null check (kind in ('entry','bank_match','bank_reconciliation')),
  entity_code  text not null,
  entry_date   date not null,
  status       text not null,
  source_ref   text,
  row_data     jsonb not null,
  lines        jsonb not null default '[]'::jsonb  -- entry lines, each with its account_code
);
create index if not exists idx_gl_practice_archive_ref on public.gl_practice_archive (source_ref) where source_ref is not null;
create index if not exists idx_gl_practice_archive_run on public.gl_practice_archive (run_id, kind);

alter table public.gl_year_end_runs enable row level security;
alter table public.gl_practice_archive enable row level security;
revoke all on table public.gl_year_end_runs, public.gl_practice_archive from public, anon, authenticated, service_role;
grant select on table public.gl_year_end_runs, public.gl_practice_archive to authenticated, service_role;
drop policy if exists gl_year_end_runs_owner_read on public.gl_year_end_runs;
create policy gl_year_end_runs_owner_read on public.gl_year_end_runs for select to authenticated using (public.is_owner());
drop policy if exists gl_practice_archive_owner_read on public.gl_practice_archive;
create policy gl_practice_archive_owner_read on public.gl_practice_archive for select to authenticated using (public.is_owner());

comment on table public.gl_year_end_runs is 'GW-134 (0403): the one time the practice entries were cleared, by whom, and what was in them.';
comment on table public.gl_practice_archive is 'GW-134 (0403): every November and December 2026 practice entry, whole, as it was when the 2027 books were started. Read only.';

-- Each cleared entry is looked up by these columns. Without an index that is a
-- full read of the table for every one of 17,000 entries.
create index if not exists idx_gl_audit_events_journal on public.gl_audit_events (journal_id) where journal_id is not null;
create index if not exists idx_gl_class_sugg_journal on public.gl_classification_suggestions (journal_id) where journal_id is not null;
create index if not exists idx_gl_override_log_journal on public.gl_override_log (journal_id) where journal_id is not null;
create index if not exists idx_plaid_transactions_gl_journal on public.plaid_transactions (gl_journal_id) where gl_journal_id is not null;
create index if not exists idx_plaid_transactions_gl_match on public.plaid_transactions (gl_match_id) where gl_match_id is not null;
create index if not exists idx_gl_journals_reverses on public.gl_journals (reverses_journal_id) where reverses_journal_id is not null;
create index if not exists idx_gl_journals_reversed_by on public.gl_journals (reversed_by_journal_id) where reversed_by_journal_id is not null;

-- What the button would do, and every reason it may not. Changes nothing.
create or replace function public.gl_year_end_preview()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_open  constant date := date '2027-01-01';
  v_today date := (now() at time zone 'America/Los_Angeles')::date;
  v_run   public.gl_year_end_runs%rowtype;
  v_stop  text[] := '{}';
  n       bigint;
  v_kinds jsonb; v_tb jsonb;
begin
  if not public.is_owner() then
    raise exception 'GL_FORBIDDEN: only the owner may look at or run the year-end step.' using errcode = 'insufficient_privilege';
  end if;

  select * into v_run from public.gl_year_end_runs where opened_on = v_open;
  if found then
    return jsonb_build_object('done', true, 'ran_at', v_run.ran_at, 'opens_on', v_open, 'summary', v_run.summary, 'blockers', '[]'::jsonb);
  end if;

  if v_today < v_open then
    v_stop := v_stop || format('Today is %s. December is not finished, so this can be pressed from %s.', to_char(v_today, 'MM/DD/YYYY'), to_char(v_open, 'MM/DD/YYYY'));
  end if;
  select count(*) into n from public.gl_periods where start_date < v_open and status <> 'open';
  if n > 0 then
    v_stop := v_stop || format('%s month(s) before 2027 are closed or locked. A closed month is not practice. Reopen it first if it was.', n);
  end if;
  select count(*) into n from public.gl_opening_balances where status = 'posted';
  if n > 0 then
    v_stop := v_stop || format('%s opening balance line(s) are already posted.', n);
  end if;
  select count(*) into n
    from public.gl_journals a join public.gl_journals b on b.id in (a.reverses_journal_id, a.reversed_by_journal_id)
   where a.journal_date >= v_open and b.journal_date < v_open;
  if n > 0 then
    v_stop := v_stop || format('%s entr(ies) dated in 2027 reverse a practice entry. Discard or reverse them first.', n);
  end if;
  select count(*) into n from public.gl_entities e
   where not exists (select 1 from public.gl_periods p where p.entity_id = e.id and p.start_date = v_open and p.status = 'open');
  if n > 0 then
    v_stop := v_stop || format('January 2027 is not open in %s set(s) of books. Open the 2027 months first.', n);
  end if;

  select coalesce(jsonb_agg(jsonb_build_object('books', books, 'kind', source_kind, 'posted', posted, 'drafts', drafts) order by books, source_kind), '[]'::jsonb) into v_kinds
  from (select e.code books, j.source_kind, count(*) filter (where j.status <> 'draft') posted, count(*) filter (where j.status = 'draft') drafts
          from public.gl_journals j join public.gl_entities e on e.id = j.entity_id
         where j.journal_date < v_open group by 1, 2) k;
  select coalesce(jsonb_agg(jsonb_build_object('books', books, 'account', code, 'cents', cents) order by books, code), '[]'::jsonb) into v_tb
  from (select e.code books, a.code, sum(l.amount_cents) cents
          from public.gl_journal_lines l
          join public.gl_journals j on j.id = l.journal_id and j.status <> 'draft' and j.journal_date < v_open
          join public.gl_entities e on e.id = j.entity_id
          join public.gl_accounts a on a.id = l.account_id
         group by 1, 2 having sum(l.amount_cents) <> 0) t;

  return jsonb_build_object(
    'done', false, 'opens_on', v_open, 'today', v_today,
    'entries',  (select count(*) from public.gl_journals where journal_date < v_open),
    'posted',   (select count(*) from public.gl_journals where journal_date < v_open and status <> 'draft'),
    'drafts',   (select count(*) from public.gl_journals where journal_date < v_open and status = 'draft'),
    'first_day',(select min(journal_date) from public.gl_journals where journal_date < v_open),
    'last_day', (select max(journal_date) from public.gl_journals where journal_date < v_open),
    'bank_matches', (select count(*) from public.gl_bank_matches m join public.gl_journals j on j.id = m.journal_id where j.journal_date < v_open),
    'reconciliations', (select count(*) from public.gl_bank_reconciliations where period_end < v_open),
    'kept_2027', (select count(*) from public.gl_journals where journal_date >= v_open),
    'kept_opening_rows', (select count(*) from public.gl_opening_balances where status <> 'posted'),
    'by_kind', v_kinds, 'practice_balances', v_tb, 'blockers', to_jsonb(v_stop));
end $$;

create or replace function public.gl_year_end_step(p_confirm text)
returns jsonb language plpgsql security definer set search_path = public set statement_timeout = '240s' set lock_timeout = '20s' as $$
declare
  v_open   constant date := date '2027-01-01';
  v_before jsonb; v_run uuid := gen_random_uuid();
  v_want bigint; v_saved bigint; v_gone bigint; v_matches bigint; v_recs bigint; n bigint;
begin
  if not public.is_owner() or auth.uid() is null then
    raise exception 'GL_FORBIDDEN: only the signed-in owner may start the 2027 books.' using errcode = 'insufficient_privilege';
  end if;
  if coalesce(btrim(p_confirm), '') <> 'START THE 2027 BOOKS' then
    raise exception 'GL_YEAR_END_CONFIRM: type exactly START THE 2027 BOOKS. Nothing was changed.' using errcode = 'raise_exception';
  end if;

  -- No entry may arrive between the count, the copy and the clearing.
  lock table public.gl_journals, public.gl_journal_lines, public.gl_bank_matches, public.gl_bank_reconciliations, public.gl_opening_balances in share row exclusive mode;

  v_before := public.gl_year_end_preview();
  if (v_before->>'done')::boolean then
    return jsonb_build_object('outcome', 'already_done', 'message', 'The 2027 books were already started. Nothing was changed.');
  end if;
  if jsonb_array_length(v_before->'blockers') > 0 then
    raise exception 'GL_YEAR_END_BLOCKED: % Nothing was changed.', (select string_agg(b, ' ') from jsonb_array_elements_text(v_before->'blockers') b) using errcode = 'raise_exception';
  end if;
  v_want := (v_before->>'entries')::bigint;

  insert into public.gl_year_end_runs (id, opened_on, ran_by, summary) values (v_run, v_open, auth.uid(), v_before);

  insert into public.gl_practice_archive (id, run_id, kind, entity_code, entry_date, status, source_ref, row_data, lines)
  select j.id, v_run, 'entry', e.code, j.journal_date, j.status, j.source_ref, to_jsonb(j),
         coalesce((select jsonb_agg(to_jsonb(l) || jsonb_build_object('account_code', a.code) order by l.line_no)
                     from public.gl_journal_lines l join public.gl_accounts a on a.id = l.account_id where l.journal_id = j.id), '[]'::jsonb)
    from public.gl_journals j join public.gl_entities e on e.id = j.entity_id
   where j.journal_date < v_open;
  get diagnostics v_saved = row_count;
  if v_saved <> v_want then
    raise exception 'GL_YEAR_END_COPY: % entries should have been copied and % were. Nothing was changed.', v_want, v_saved using errcode = 'raise_exception';
  end if;

  insert into public.gl_practice_archive (id, run_id, kind, entity_code, entry_date, status, source_ref, row_data)
  select m.id, v_run, 'bank_match', e.code, j.journal_date, case when m.superseded_at is null then 'live' else 'replaced' end, m.transaction_id, to_jsonb(m)
    from public.gl_bank_matches m join public.gl_journals j on j.id = m.journal_id join public.gl_entities e on e.id = m.entity_id
   where j.journal_date < v_open;
  insert into public.gl_practice_archive (id, run_id, kind, entity_code, entry_date, status, source_ref, row_data)
  select r.id, v_run, 'bank_reconciliation', e.code, r.period_end, case when r.signed_off_at is null then 'open' else 'signed' end, null, to_jsonb(r)
    from public.gl_bank_reconciliations r join public.gl_entities e on e.id = r.entity_id
   where r.period_end < v_open;

  -- The same switch the ledger's own guards already obey (0209, 0238). It is
  -- on for these statements only and dies with the transaction.
  perform set_config('greenway.factory_reset', 'on', true);
  delete from public.gl_bank_matches m using public.gl_journals j where j.id = m.journal_id and j.journal_date < v_open;
  get diagnostics v_matches = row_count;
  delete from public.gl_bank_reconciliations where period_end < v_open;
  get diagnostics v_recs = row_count;
  delete from public.gl_journal_lines l using public.gl_journals j where j.id = l.journal_id and j.journal_date < v_open;
  -- A reversal points at what it reversed and may not outlive it, so clear the
  -- last reversal first and work back. Each pass removes at least one.
  update public.gl_journals set reversed_by_journal_id = null where journal_date < v_open and reversed_by_journal_id is not null;
  v_gone := 0;
  loop
    delete from public.gl_journals j
     where j.journal_date < v_open and not exists (select 1 from public.gl_journals r where r.reverses_journal_id = j.id);
    get diagnostics n = row_count;
    exit when n = 0;
    v_gone := v_gone + n;
  end loop;
  perform set_config('greenway.factory_reset', 'off', true);

  if v_gone <> v_saved
     or v_matches <> (select count(*) from public.gl_practice_archive where run_id = v_run and kind = 'bank_match')
     or v_recs <> (select count(*) from public.gl_practice_archive where run_id = v_run and kind = 'bank_reconciliation')
     or (select count(*) from public.gl_journals) <> (v_before->>'kept_2027')::bigint then
    raise exception 'GL_YEAR_END_COUNT: what was cleared does not match what was copied. Nothing was changed.' using errcode = 'raise_exception';
  end if;

  update public.gl_conversion_config
     set cutover_date = v_open, opening_balance_date = v_open - 1, parallel_run_start = v_open,
         parallel_run_end = date '2027-01-31', updated_at = now(), updated_by = auth.uid()
   where id = 1;
  if not found then
    raise exception 'GL_YEAR_END_CONFIG: the conversion settings row is missing. Nothing was changed.' using errcode = 'raise_exception';
  end if;

  update public.gl_periods
     set status = 'locked', closed_at = now(), closed_by = auth.uid(), close_note = 'Practice months, cleared at the year-end step', updated_at = now()
   where start_date < v_open;

  return jsonb_build_object('outcome', 'done', 'entries', v_gone, 'bank_matches', v_matches, 'reconciliations', v_recs,
    'message', format('%s practice entries were copied to the archive and cleared. The books now open on 01/01/2027.', v_gone));
end $$;

-- After the step, nothing older may come back in: a retry button on a November
-- bill would otherwise put practice activity on top of the opening balances.
-- Before the step this does nothing.
create or replace function public.gl_guard_before_opening()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_open date;
begin
  select max(opened_on) into v_open from public.gl_year_end_runs;
  if v_open is null or new.journal_date >= v_open then return new; end if;
  if new.source_kind = 'opening_balance' and new.journal_date = v_open - 1 then return new; end if;
  raise exception 'GL_BEFORE_OPENING: % is before these books open (%). It is already inside the opening balances.', new.journal_date, v_open
    using errcode = 'raise_exception';
end $$;
drop trigger if exists trg_gl_before_opening on public.gl_journals;
create trigger trg_gl_before_opening before insert or update of journal_date on public.gl_journals
  for each row execute function public.gl_guard_before_opening();

revoke all on function public.gl_year_end_preview(), public.gl_year_end_step(text), public.gl_guard_before_opening() from public, anon, authenticated, service_role;
-- The service key can reach every function (0330), but both of these refuse
-- anyone who is not the signed-in owner, and the service key never is.
grant execute on function public.gl_year_end_preview(), public.gl_year_end_step(text) to authenticated, service_role;

select 'the archive is there' as check_name, to_regclass('public.gl_practice_archive') is not null as ok
union all select 'nothing has been cleared', not exists (select 1 from public.gl_practice_archive)
union all select 'the opening date has not moved', (select opening_balance_date = date '2026-10-31' from public.gl_conversion_config where id = 1)
union all select 'nobody outside can call it', not has_function_privilege('anon', 'public.gl_year_end_step(text)', 'execute');
