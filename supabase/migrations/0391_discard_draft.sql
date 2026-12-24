-- 0391_discard_draft.sql   (BA-15)
--
-- A WAY TO THROW A WRONG DRAFT AWAY.
--
-- Michael, verbatim: "please move on to the discard
-- button and the guided walk through."
--
-- Until now a draft that was wrong could only be posted and then reversed: two
-- permanent entries to undo something that never happened. A draft is a
-- proposal. Nothing in any report counts it, so it can be thrown away, as long
-- as WHO, WHY and WHAT IT SAID are written down first.
--
-- gl_discard_draft(journal, reason)
--   * owner only, and a written reason is required
--   * a posted or reversed entry is refused: history is only ever reversed
--   * refuses a draft that nothing could make again (goods received, inventory
--     counts, the excise payment, opening balances) and one that a sealed bag, a
--     supply run or a bank match already names
--   * both halves of an intercompany transfer go together, or neither does
--   * writes the whole draft into gl_audit_events (journal_discarded) BEFORE it
--     is deleted
--
-- The two append-only guards get one narrow opening: while this function is
-- discarding journal X, the foreign key may set journal_id from X to null on
-- the audit and override rows that named it. Nothing else on those rows can
-- change, and they can still never be deleted.
--
-- Safe to run twice. Changes no existing row.

alter table public.gl_audit_events drop constraint if exists gl_audit_events_event_kind_allowed;
alter table public.gl_audit_events add constraint gl_audit_events_event_kind_allowed check (
  event_kind in (
    'journal_posted', 'journal_reversed', 'period_closed', 'period_reopened', 'period_locked',
    'account_created', 'account_deactivated', 'opening_balance_posted', 'journal_submitted',
    'journal_autoposted', 'template_approved', 'journal_approved', 'approval_policy_changed',
    'owner_override_used', 'owner_override_enabled', 'owner_override_disabled',
    'journal_discarded'
  )
);

-- True only inside gl_discard_draft, and only for the journal it is discarding.
create or replace function public.gl_discarding_draft(p_journal_id uuid)
returns boolean
language sql
stable
set search_path to 'public'
as $function$
  select p_journal_id is not null
     and coalesce(current_setting('greenway.discard_draft', true), '') = p_journal_id::text;
$function$;

create or replace function public.gl_guard_audit_append_only()
returns trigger
language plpgsql
as $function$
begin
  if public.gl_factory_reset_active() then
    -- 0209: the append-only trail of a rehearsal is itself rehearsal data.
    if tg_op = 'DELETE' then
      return old;
    end if;
    -- 0238: while the reset deletes gl_journals and gl_periods, the ON DELETE
    -- SET NULL foreign keys null the pointers on these rows before 0209
    -- deletes them. Permit exactly that and nothing else: each pointer is
    -- unchanged or null, and every other column is identical.
    if tg_op = 'UPDATE'
       and (new.journal_id is null or new.journal_id = old.journal_id)
       and (new.period_id  is null or new.period_id  = old.period_id)
       and (new.entity_id  is null or new.entity_id  = old.entity_id)
       and (to_jsonb(new) - 'journal_id' - 'period_id' - 'entity_id')
         = (to_jsonb(old) - 'journal_id' - 'period_id' - 'entity_id')
    then
      return new;
    end if;
  end if;
  -- 0391: the draft this row names is being discarded. Only the pointer may go.
  if tg_op = 'UPDATE' then
    if new.journal_id is null
       and public.gl_discarding_draft(old.journal_id)
       and (to_jsonb(new) - 'journal_id') = (to_jsonb(old) - 'journal_id')
    then
      return new;
    end if;
  end if;
  raise exception 'GL_IMMUTABLE: gl_audit_events is append-only.'
    using errcode = 'raise_exception';
end $function$;

create or replace function public.gl_override_log_is_append_only()
returns trigger
language plpgsql
as $function$
begin
  -- 0238: the overrides used while rehearsing are rehearsal data. Only the
  -- factory reset may discard them, and nobody may ever rewrite one.
  if tg_op = 'DELETE' and public.gl_factory_reset_active() then
    return old;
  end if;
  -- 0391: the draft this row names is being discarded. Only the pointer may go.
  if tg_op = 'UPDATE' then
    if new.journal_id is null
       and public.gl_discarding_draft(old.journal_id)
       and (to_jsonb(new) - 'journal_id') = (to_jsonb(old) - 'journal_id')
    then
      return new;
    end if;
  end if;
  raise exception 'GL_OVERRIDE_LOG_APPEND_ONLY: the override log records what was actually done and can never be edited or deleted. If an override was a mistake, reverse the journal - that correction is itself part of the record.'
    using errcode = 'raise_exception';
end $function$;

create or replace function public.gl_discard_draft(p_journal_id uuid, p_reason text)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  j        public.gl_journals%rowtype;
  v_ref    text;
  v_reason text := btrim(coalesce(p_reason, ''));
  v_ids    uuid[];
  v_id     uuid;
  v_lines  jsonb;
  v_total  bigint;
  v_done   jsonb := '[]'::jsonb;
begin
  if not public.is_owner() then
    raise exception 'GL_FORBIDDEN: only the owner can discard a draft'
      using errcode = 'raise_exception';
  end if;
  if length(v_reason) < 3 then
    raise exception 'GL_REASON_REQUIRED: a written reason is required to discard a draft'
      using errcode = 'raise_exception';
  end if;

  select * into j from public.gl_journals where id = p_journal_id for update;
  if not found then
    raise exception 'GL_NOT_FOUND: journal % does not exist', p_journal_id
      using errcode = 'no_data_found';
  end if;
  if j.status <> 'draft' then
    raise exception 'GL_ALREADY_POSTED: journal % has status %; only a draft can be discarded', j.id, j.status
      using errcode = 'raise_exception';
  end if;

  -- The other half of an intercompany transfer goes with it. A reversal keeps
  -- the original's reference and stands on its own, so it is not a half.
  v_ids := array[j.id];
  if j.source_kind = 'intercompany' and j.intercompany_ref is not null then
    perform 1 from public.gl_journals
     where intercompany_ref = j.intercompany_ref and source_kind = 'intercompany'
     order by id for update;
    if exists (select 1 from public.gl_journals
                where intercompany_ref = j.intercompany_ref and source_kind = 'intercompany' and status = 'posted') then
      raise exception 'GL_DISCARD_PAIR_POSTED: the other half of this transfer is already posted, so this half cannot be thrown away'
        using errcode = 'raise_exception';
    end if;
    select array_agg(id order by id) into v_ids from public.gl_journals
     where intercompany_ref = j.intercompany_ref and source_kind = 'intercompany' and status = 'draft';
  end if;

  foreach v_id in array v_ids loop
    select * into j from public.gl_journals where id = v_id;
    v_ref := coalesce(j.source_ref, '');

    -- Nothing could make these again. The event behind them already happened
    -- and its screen writes the entry once.
    if j.source_kind = 'opening_balance'
       or (j.source_kind <> 'reversal'
           and (v_ref like '%#receipt' or v_ref like 'audit:%' or v_ref like 'excise-remit:%')) then
      raise exception 'GL_DISCARD_NOT_REMAKEABLE: % is written once and no screen can make it again', coalesce(nullif(v_ref, ''), j.source_kind)
        using errcode = 'raise_exception';
    end if;
    if exists (select 1 from public.gl_bank_matches m where m.journal_id = j.id)
       or exists (select 1 from public.gl_opening_balances o where o.journal_id = j.id)
       or exists (select 1 from public.deposit_bags b where b.seal_journal_id = j.id)
       or exists (select 1 from public.supply_runs s where j.id in (s.advance_journal_id, s.settle_journal_id))
       or exists (select 1 from public.inventory_audit_sessions a where a.gl_journal_id = j.id) then
      raise exception 'GL_DISCARD_IN_USE: another permanent record already names draft %', j.id
        using errcode = 'raise_exception';
    end if;

    select coalesce(jsonb_agg(jsonb_build_object(
             'account', a.code, 'cents', l.amount_cents, 'cost_class', l.cost_class, 'description', l.description)
             order by l.line_no), '[]'::jsonb),
           coalesce(sum(greatest(l.amount_cents, 0)), 0)
      into v_lines, v_total
      from public.gl_journal_lines l join public.gl_accounts a on a.id = l.account_id
     where l.journal_id = j.id;

    -- Written before the delete, so a draft can never vanish without a record.
    insert into public.gl_audit_events (event_kind, entity_id, journal_id, actor, detail)
    values ('journal_discarded', j.entity_id, null, auth.uid(),
            format('discarded draft (%s cents): %s | %s', v_total, v_reason,
                   jsonb_build_object(
                     'journal_id', j.id, 'journal_date', j.journal_date, 'source_kind', j.source_kind,
                     'source_ref', j.source_ref, 'memo', j.memo, 'assumption_note', j.assumption_note,
                     'intercompany_ref', j.intercompany_ref, 'reverses_journal_id', j.reverses_journal_id,
                     'created_by', j.created_by, 'created_at', j.created_at,
                     'approved_by', j.approved_by, 'approved_at', j.approved_at, 'lines', v_lines)));

    -- The foreign keys clear the pointers; these are the stamps beside them.
    update public.payroll_runs set gl_posted_at = null, gl_content_fingerprint = null where gl_journal_id = j.id;
    update public.inbound_manifests set gl_posted_at = null where gl_journal_id = j.id;
    update public.noncannabis_invoices set gl_posted_at = null where gl_journal_id = j.id;

    perform set_config('greenway.discard_draft', j.id::text, true);
    delete from public.gl_journals where id = j.id;
    perform set_config('greenway.discard_draft', '', true);

    v_done := v_done || jsonb_build_object('journal_id', j.id, 'source_kind', j.source_kind, 'source_ref', j.source_ref, 'total_cents', v_total);
  end loop;

  return jsonb_build_object('discarded', jsonb_array_length(v_done), 'drafts', v_done);
end $function$;

revoke all on function public.gl_discarding_draft(uuid) from public, anon;
grant execute on function public.gl_discarding_draft(uuid) to authenticated, service_role;
revoke all on function public.gl_discard_draft(uuid, text) from public, anon;
grant execute on function public.gl_discard_draft(uuid, text) to authenticated, service_role;

comment on function public.gl_discard_draft(uuid, text) is
  'BA-15 (0391): owner-only. Throws a DRAFT journal away with a written reason after copying the whole entry into gl_audit_events. Posted entries are refused; they are only ever reversed.';
