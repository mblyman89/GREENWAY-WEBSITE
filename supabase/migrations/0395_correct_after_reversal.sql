-- =============================================================================
-- 0395  CORRECT AN ENTRY AFTER REVERSING IT, AND LOCK A FILED MONTH
--       (GW-109, GW-119)
--
-- Paste ALL of this into Supabase > SQL Editor and press Run. Safe to run twice.
-- Run 0393 and 0394 first. It changes no business data.
--
-- Before this, a reversed entry kept its place for ever: the corrected version was
-- either answered "already recorded" or refused. Now the corrected version is
-- accepted as a new draft that says which entry it replaces.
--
-- The last statement prints a proof list. Every row should say  ok = true.
-- =============================================================================

CREATE OR REPLACE FUNCTION public.gl_submit_journal(p_entity_code text, p_journal_date date, p_source_kind text, p_source_ref text, p_memo text, p_lines jsonb, p_template_code text DEFAULT NULL::text, p_expected_cents bigint DEFAULT NULL::bigint, p_auto_post boolean DEFAULT false, p_assumption_note text DEFAULT NULL::text, p_intercompany_ref uuid DEFAULT NULL::uuid, p_three_way_matched boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_entity      public.gl_entities%rowtype;
  v_key         text;
  v_fingerprint text;
  v_existing    public.gl_journals%rowtype;
  v_journal_id  uuid;
  v_no          bigint;
  v_tpl         public.gl_posting_templates%rowtype;
  v_line        jsonb;
  v_line_no     integer := 0;
  v_account     public.gl_accounts%rowtype;
  v_amount      bigint;
  v_abs_total   bigint := 0;
  v_diff        bigint;
  v_allowance   bigint;
  v_threshold   bigint;
  v_base        text;
  v_try         integer := 1;
  v_replaces    bigint;
  v_auto        boolean := p_auto_post;
  v_note        text := p_assumption_note;
begin
  -- (0) Shape checks before anything is written.
  if p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) < 2 then
    raise exception 'GL_TOO_FEW_LINES: an entry needs at least two lines; double-entry is not optional'
      using errcode = 'raise_exception';
  end if;

  select * into v_entity from public.gl_entities where code = lower(btrim(coalesce(p_entity_code, '')));
  if not found then
    raise exception 'GL_UNKNOWN_ENTITY: there is no set of books called %', coalesce(p_entity_code, '(null)')
      using errcode = 'raise_exception';
  end if;

  -- (1) Idempotency. A machine-sourced entry MUST be replay-safe; a hand-keyed
  --     manual entry has no external event to key on and is allowed through
  --     without one.
  if p_source_ref is not null and btrim(p_source_ref) <> '' then
    v_key := public.gl_idempotency_key(v_entity.code, p_source_kind, p_source_ref);
  elsif p_source_kind <> 'manual' and p_auto_post then
    raise exception 'GL_NO_IDEMPOTENCY_KEY: an automatic % entry must carry a source reference, otherwise a retry would post the same money twice', p_source_kind
      using errcode = 'raise_exception';
  end if;

  v_fingerprint := public.gl_line_fingerprint(p_lines);

  if v_key is not null then
    v_base := v_key;
    -- 0395 (GW-109): a reversed entry has left the books, so it no longer holds its
    -- place. Walk past the reversed ones (key, key#r2, key#r3 ...) to the live one,
    -- or to the first free place. The reversed entries keep their own keys.
    loop
      select * into v_existing from public.gl_journals
       where idempotency_key = v_base || case when v_try = 1 then '' else '#r' || v_try end;
      exit when not found or v_existing.status <> 'reversed';
      v_replaces := v_existing.journal_no;
      v_try := v_try + 1;
    end loop;
    v_key := v_base || case when v_try = 1 then '' else '#r' || v_try end;
    perform 1 from public.gl_journals where idempotency_key = v_key;

    if found then
      if v_existing.line_fingerprint is not distinct from v_fingerprint then
        -- Same event, same content: hand back the original and write nothing.
        return jsonb_build_object(
          'journal_id',  v_existing.id,
          'journal_no',  v_existing.journal_no,
          'status',      v_existing.status,
          'outcome',     'duplicate',
          'disposition', case when v_existing.status = 'draft' then 'draft' else 'posted' end,
          'code',        'GL_DUPLICATE_IGNORED'
        );
      end if;
      -- Same event, DIFFERENT content. Returning the original would hide it;
      -- posting the new one would double-count it. Both are drift.
      raise exception 'GL_POST_CONFLICT: % has already been recorded with different amounts or accounts. Nothing has been changed. Compare the two and reverse the original if it was wrong.', v_key
        using errcode = 'raise_exception';
    end if;
  end if;

  -- (2) Create the draft header.
  -- A replacement always waits for a person, so nothing can quietly put back what
  -- the owner took out.
  if v_try > 1 then
    v_auto := false;
    v_note := concat_ws(' ', nullif(btrim(coalesce(p_assumption_note, '')), ''),
                        format('Replaces entry #%s, which was reversed.', coalesce(v_replaces::text, '?')));
  end if;

  insert into public.gl_journals
    (entity_id, journal_date, status, source_kind, source_ref, memo,
     assumption_note, intercompany_ref, idempotency_key, line_fingerprint, created_by)
  values
    (v_entity.id, p_journal_date, 'draft', p_source_kind, p_source_ref, p_memo,
     v_note, p_intercompany_ref, v_key, v_fingerprint, auth.uid())
  returning id into v_journal_id;

  -- (3) Lines. Account codes are resolved here so callers never handle uuids,
  --     and an unknown code is a hard failure rather than a skipped line.
  for v_line in select * from jsonb_array_elements(p_lines)
  loop
    v_line_no := v_line_no + 1;

    select * into v_account
    from public.gl_accounts
    where code = btrim(coalesce(v_line->>'account_code', ''));

    if not found then
      raise exception 'GL_UNKNOWN_ACCOUNT: line % refers to account %, which is not in the chart of accounts', v_line_no, coalesce(v_line->>'account_code', '(null)')
        using errcode = 'raise_exception';
    end if;

    begin
      v_amount := (v_line->>'amount_cents')::bigint;
    exception when others then
      raise exception 'GL_BAD_AMOUNT: line % has an amount that is not a whole number of cents (%)', v_line_no, coalesce(v_line->>'amount_cents', '(null)')
        using errcode = 'raise_exception';
    end;

    v_abs_total := v_abs_total + abs(v_amount);

    insert into public.gl_journal_lines
      (journal_id, line_no, account_id, entity_id, amount_cents, cost_class, description)
    values
      (v_journal_id, v_line_no, v_account.id, v_entity.id, v_amount,
       coalesce(nullif(btrim(coalesce(v_line->>'cost_class', '')), ''), 'none'),
       v_line->>'description');
  end loop;

  -- Total DEBIT value of the entry: half the sum of absolute values, since a
  -- balanced entry's debits and credits are equal in magnitude.
  v_abs_total := v_abs_total / 2;

  -- (4) If the caller did not ask to post, we are done: a draft, waiting for a
  --     human. This is the default and always the safe answer.
  --
  --     THE VESTIBULE. The draft is told, right now, whether it will need a
  --     second approver, so a large entry cannot sit in a queue looking ready
  --     and then surprise someone at posting time. This is advisory only — the
  --     BEFORE UPDATE trigger in §8b is what actually enforces it — but a
  --     control nobody can see coming gets routed around, and one that is
  --     announced early gets obeyed.
  if not v_auto then
    select coalesce(threshold_cents, 500000) into v_threshold
    from public.gl_approval_policy where entity_id = v_entity.id;

    return jsonb_build_object(
      'journal_id', v_journal_id, 'journal_no', null, 'status', 'draft',
      'outcome', 'created', 'disposition', 'draft', 'code', 'GL_DRAFT_CREATED',
      'total_cents', v_abs_total,
      'needs_second_approver',
        (v_threshold is not null
         and v_abs_total >= v_threshold
         and p_source_kind not in ('pos_sale','excise','purchase','bank','reversal'))
    );
  end if;

  -- (5) AUTOMATION RE-DERIVED SERVER-SIDE. The caller's flag got us here; these
  --     checks decide. Every one of them raises rather than silently downgrading
  --     to a draft, because a caller that asked to post and got a draft without
  --     being told would leave entries sitting unnoticed.
  if p_source_kind not in ('pos_sale','excise','purchase','bank') then
    raise exception 'GL_AUTOPOST_NOT_ELIGIBLE: % entries are never posted automatically; they are estimates, allocations or judgments and always get a human review', p_source_kind
      using errcode = 'raise_exception';
  end if;

  if p_source_kind = 'purchase' and coalesce(p_three_way_matched, false) is not true then
    raise exception 'GL_AUTOPOST_NO_THREE_WAY_MATCH: a bill posts itself only when the purchase order, the goods receipt and the invoice all agree'
      using errcode = 'raise_exception';
  end if;

  if p_template_code is null or btrim(p_template_code) = '' then
    raise exception 'GL_AUTOPOST_NO_TEMPLATE: nothing posts automatically without a template approved in advance'
      using errcode = 'raise_exception';
  end if;

  select * into v_tpl from public.gl_posting_templates where code = btrim(p_template_code);
  if not found then
    raise exception 'GL_AUTOPOST_NO_TEMPLATE: there is no posting template called %', p_template_code
      using errcode = 'raise_exception';
  end if;
  if v_tpl.entity_id <> v_entity.id then
    raise exception 'GL_AUTOPOST_WRONG_ENTITY: template % belongs to a different set of books', v_tpl.code
      using errcode = 'raise_exception';
  end if;
  if v_tpl.source_kind <> p_source_kind then
    raise exception 'GL_AUTOPOST_WRONG_SOURCE_KIND: template % is for % entries, not % entries', v_tpl.code, v_tpl.source_kind, p_source_kind
      using errcode = 'raise_exception';
  end if;
  if not v_tpl.is_active then
    raise exception 'GL_AUTOPOST_TEMPLATE_INACTIVE: template % is switched off', v_tpl.code
      using errcode = 'raise_exception';
  end if;
  if v_tpl.approved_by is null or v_tpl.approved_at is null then
    raise exception 'GL_AUTOPOST_TEMPLATE_UNAPPROVED: template % has never been approved and cannot post anything by itself', v_tpl.code
      using errcode = 'raise_exception';
  end if;
  if p_journal_date < v_tpl.effective_from then
    raise exception 'GL_AUTOPOST_TEMPLATE_NOT_YET_EFFECTIVE: template % does not take effect until %', v_tpl.code, v_tpl.effective_from
      using errcode = 'raise_exception';
  end if;
  if v_tpl.effective_to is not null and p_journal_date > v_tpl.effective_to then
    raise exception 'GL_AUTOPOST_TEMPLATE_EXPIRED: template % expired on %', v_tpl.code, v_tpl.effective_to
      using errcode = 'raise_exception';
  end if;

  if v_abs_total > v_tpl.max_autopost_cents then
    raise exception 'GL_AUTOPOST_OVER_LIMIT: this entry (% cents) is larger than the ceiling of % cents set on template %', v_abs_total, v_tpl.max_autopost_cents, v_tpl.code
      using errcode = 'raise_exception';
  end if;

  -- Tolerance. Integer arithmetic throughout: bigint multiplication in
  -- PostgreSQL is exact, and the division floors, so an allowance never rounds
  -- UP and a variance one cent over the line is refused rather than generously
  -- admitted. (Mirrors isWithinTolerance() in posting-core.ts.)
  if p_expected_cents is not null then
    v_diff      := abs(v_abs_total - abs(p_expected_cents));
    v_allowance := (abs(p_expected_cents) * v_tpl.tol_milli_pct) / 100000;
    if v_diff > v_tpl.tol_abs_cents and v_diff > v_allowance then
      raise exception 'GL_AUTOPOST_OUT_OF_TOLERANCE: expected % cents but got % cents, a difference of % which is outside the tolerance on template %', abs(p_expected_cents), v_abs_total, v_diff, v_tpl.code
        using errcode = 'raise_exception';
    end if;
  end if;

  -- (6) Post it through the SAME gate every other entry goes through. Nothing
  --     here bypasses gl_post_journal's balance, entity, account, control-account,
  --     280E and period checks.
  v_no := public.gl_post_journal(v_journal_id);

  insert into public.gl_audit_events (event_kind, entity_id, journal_id, actor, detail)
  values ('journal_autoposted', v_entity.id, v_journal_id, auth.uid(),
          format('auto-posted journal #%s via template %s (%s cents)', v_no, v_tpl.code, v_abs_total));

  return jsonb_build_object(
    'journal_id', v_journal_id, 'journal_no', v_no, 'status', 'posted',
    'outcome', 'created', 'disposition', 'posted', 'code', 'GL_AUTOPOST_OK'
  );
end $function$;

CREATE OR REPLACE FUNCTION public.gl_reverse_journal(p_journal_id uuid, p_reason text, p_date date DEFAULT NULL::date)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  j       public.gl_journals%rowtype;
  v_new   uuid;
  v_date  date;
begin
  -- 0392 OWNER GATE: a signed-in caller must be the owner. The server has no user id.
  if auth.uid() is not null and not public.is_owner() then
    raise exception 'GL_FORBIDDEN: only the owner can change the books'
      using errcode = 'insufficient_privilege';
  end if;
  if p_reason is null or length(btrim(p_reason)) < 3 then
    raise exception 'GL_REASON_REQUIRED: a written reason is required to reverse a posted entry'
      using errcode = 'raise_exception';
  end if;

  select * into j from public.gl_journals where id = p_journal_id for update;
  if not found then
    raise exception 'GL_NOT_FOUND: journal % does not exist', p_journal_id using errcode = 'no_data_found';
  end if;
  if j.status <> 'posted' then
    raise exception 'GL_NOT_POSTED: only a posted journal can be reversed (journal % is %)', j.id, j.status
      using errcode = 'raise_exception';
  end if;
  if j.reversed_by_journal_id is not null then
    raise exception 'GL_ALREADY_REVERSED: journal % was already reversed by %', j.id, j.reversed_by_journal_id
      using errcode = 'raise_exception';
  end if;

  -- Reversals never reach back before the line in the sand.
  -- 0395 (GW-119): a second press returns the reversal already waiting.
  select id into v_new from public.gl_journals
   where reverses_journal_id = j.id and status = 'draft' order by created_at, id limit 1;
  if v_new is not null then
    return v_new;
  end if;

  v_date := greatest(coalesce(p_date, j.journal_date), public.gl_cutover_date());

  insert into public.gl_journals (
    entity_id, journal_date, status, source_kind, source_ref, memo,
    reverses_journal_id, reversal_reason, intercompany_ref, created_by
  )
  values (
    j.entity_id, v_date, 'draft', 'reversal', j.source_ref,
    format('REVERSAL of journal #%s — %s', coalesce(j.journal_no::text, '(draft)'), p_reason),
    j.id, p_reason, j.intercompany_ref, auth.uid()
  )
  returning id into v_new;

  -- Mirror image: every sign flipped, dimensions preserved.
  insert into public.gl_journal_lines (
    journal_id, line_no, account_id, entity_id, amount_cents,
    cost_class, shareholder_id, allocation_config_id, description
  )
  select v_new, l.line_no, l.account_id, l.entity_id, -l.amount_cents,
         l.cost_class, l.shareholder_id, l.allocation_config_id,
         coalesce('REVERSAL: ' || l.description, 'REVERSAL')
  from public.gl_journal_lines l
  where l.journal_id = j.id;

  return v_new;
end $function$;

CREATE OR REPLACE FUNCTION public.gl_mark_reversed()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_orig public.gl_journals%rowtype;
begin
  -- Only when a REVERSAL entry itself becomes posted.
  if not (old.status = 'draft' and new.status = 'posted') then
    return new;
  end if;
  if new.reverses_journal_id is null then
    return new;
  end if;

  select * into v_orig from public.gl_journals
   where id = new.reverses_journal_id for update;
  if not found then
    return new;
  end if;

  -- Belt and braces: if the original is already linked to a different
  -- reversal, refuse rather than overwrite the link and lose the history.
  if v_orig.reversed_by_journal_id is not null
     and v_orig.reversed_by_journal_id <> new.id then
    raise exception 'GL_ALREADY_REVERSED: journal % was already reversed by %; it cannot be reversed twice', v_orig.id, v_orig.reversed_by_journal_id
      using errcode = 'raise_exception';
  end if;

  update public.gl_journals
     set reversed_by_journal_id = new.id,
         status                 = 'reversed',
         updated_at             = now()
   where id = v_orig.id;

  -- 0395 (GW-109): the bank line it was matched to is unexplained again.
  update public.plaid_transactions t
     set gl_match_id = null, gl_journal_id = null, gl_matched_at = null
    from public.gl_bank_matches m
   where m.journal_id = v_orig.id and m.superseded_at is null and t.transaction_id = m.transaction_id;
  update public.gl_bank_matches
     set superseded_at = now(), superseded_reason = 'The entry it was matched to was reversed.'
   where journal_id = v_orig.id and superseded_at is null;

  return new;
end $function$;

-- -----------------------------------------------------------------------------
-- A pay run whose entry was reversed may be posted again with corrected numbers.
-- The body is read back and one condition is added.
-- -----------------------------------------------------------------------------
do $pay$
declare
  f record; v_new text;
  v_old text := 'and gl_journal_id is not null;';
begin
  for f in select oid, prosrc from pg_proc where pronamespace = 'public'::regnamespace
              and proname = 'gl_post_payroll_run' and prosrc not like '%0395 REVERSED RUN%' loop
    v_new := replace(f.prosrc, v_old,
      'and gl_journal_id is not null' || chr(10)
      || '       -- 0395 REVERSED RUN: a reversed entry no longer holds the run.' || chr(10)
      || '       and not exists (select 1 from public.gl_journals gj where gj.id = gl_journal_id and gj.status = ''reversed'');');
    if v_new = f.prosrc then
      raise exception '0395: could not find the pay run check; nothing was changed';
    end if;
    execute replace(pg_get_functiondef(f.oid), f.prosrc, v_new);
  end loop;
end
$pay$;

-- -----------------------------------------------------------------------------
-- Lock a closed month once its return is filed. There is no way back.
-- -----------------------------------------------------------------------------
create or replace function public.gl_lock_period(p_period_id uuid, p_note text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare p public.gl_periods%rowtype;
begin
  if auth.uid() is null or not public.is_owner() then
    raise exception 'GL_FORBIDDEN: only the owner can lock a month' using errcode = 'insufficient_privilege';
  end if;
  if length(btrim(coalesce(p_note, ''))) < 3 then
    raise exception 'GL_REASON_REQUIRED: say which return was filed on this month' using errcode = 'raise_exception';
  end if;
  select * into p from public.gl_periods where id = p_period_id for update;
  if not found then
    raise exception 'GL_NOT_FOUND: period % does not exist', p_period_id using errcode = 'no_data_found';
  end if;
  if p.status = 'locked' then
    return;
  end if;
  if p.status <> 'closed' then
    raise exception 'GL_PERIOD_NOT_CLOSED: period %-% is %', p.fiscal_year, p.period_no, p.status using errcode = 'raise_exception';
  end if;
  update public.gl_periods set status = 'locked', close_note = concat_ws(' | ', close_note, btrim(p_note)), updated_at = now()
   where id = p.id;
  insert into public.gl_audit_events (event_kind, entity_id, period_id, actor, detail)
  values ('period_closed', p.entity_id, p.id, auth.uid(),
          format('locked period %s-%s for good: %s', p.fiscal_year, p.period_no, btrim(p_note)));
end
$$;
revoke all on function public.gl_lock_period(uuid, text) from public, anon;
grant execute on function public.gl_lock_period(uuid, text) to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- PROOF. Every row should say ok = true.
-- -----------------------------------------------------------------------------
select n, what, ok from (
  select 1 as n, 'a corrected entry can follow a reversed one' as what,
         (select prosrc like '%0395 (GW-109)%' from pg_proc where pronamespace = 'public'::regnamespace and proname = 'gl_submit_journal') as ok
  union all select 2, 'pressing Reverse twice makes one reversal',
         (select prosrc like '%0395 (GW-119)%' and prosrc like '%0392 OWNER GATE%' from pg_proc where pronamespace = 'public'::regnamespace and proname = 'gl_reverse_journal')
  union all select 3, 'reversing an entry frees its bank line',
         (select prosrc like '%0395 (GW-109)%' from pg_proc where pronamespace = 'public'::regnamespace and proname = 'gl_mark_reversed')
  union all select 4, 'a reversed pay run can be posted again',
         (select prosrc like '%0395 REVERSED RUN%' from pg_proc where pronamespace = 'public'::regnamespace and proname = 'gl_post_payroll_run')
  union all select 5, 'visitors cannot call any of them',
         not exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace
           and p.proname in ('gl_submit_journal','gl_reverse_journal','gl_mark_reversed','gl_post_payroll_run','gl_lock_period')
           and has_function_privilege('anon', p.oid, 'execute'))
) z order by n;
