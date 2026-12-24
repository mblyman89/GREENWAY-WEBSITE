-- scripts/recon/discard-draft-0391-pg-check.sql  (BA-15 - migration 0391)
--
-- Behavioural check for gl_discard_draft against a real Postgres 15 with every
-- migration applied. One transaction, rolled back.
begin;
\i supabase/migrations/0391_discard_draft.sql
\i supabase/migrations/0391_discard_draft.sql

insert into auth.users (id, email) values
  ('00000000-0000-4000-8000-0000000b1501', 'owner-ba15@example.com'),
  ('00000000-0000-4000-8000-0000000b1502', 'admin-ba15@example.com');
update public.staff_profiles set role = 'owner', active = true where id = '00000000-0000-4000-8000-0000000b1501';
update public.staff_profiles set role = 'admin', active = true where id = '00000000-0000-4000-8000-0000000b1502';

create function pg_temp.draft(p_kind text, p_ref text, p_cents bigint default 5000, p_pair uuid default null, p_entity text default 'greenway')
returns uuid language plpgsql as $f$
declare v uuid; e uuid := (select id from public.gl_entities where code = p_entity);
begin
  insert into public.gl_journals (entity_id, journal_date, source_kind, source_ref, memo, created_by, intercompany_ref, assumption_note)
    values (e, date '2026-12-01', p_kind, p_ref, 'BA15 draft', auth.uid(), p_pair, 'a note') returning id into v;
  insert into public.gl_journal_lines (journal_id, line_no, account_id, entity_id, amount_cents, description)
    values (v, 1, (select id from public.gl_accounts where code = '10100'), e, p_cents, 'cash in'),
           (v, 2, (select id from public.gl_accounts where code = '40000'), e, -p_cents, 'equity');
  return v;
end $f$;

create function pg_temp.refused(p_id uuid, p_reason text, p_code text) returns void language plpgsql as $f$
begin
  begin
    perform public.gl_discard_draft(p_id, p_reason);
  exception when others then
    assert sqlerrm like p_code || ':%', format('expected %s, got %s', p_code, sqlerrm);
    return;
  end;
  raise exception 'expected % but the draft was discarded', p_code;
end $f$;

do $c$
declare
  owner_id uuid := '00000000-0000-4000-8000-0000000b1501';
  a uuid; b uuid; pair uuid; r jsonb; d text; run_id uuid; n int;
begin
  -- grants
  assert not has_function_privilege('anon', 'public.gl_discard_draft(uuid,text)', 'execute'), 'a visitor cannot call it';
  assert has_function_privilege('authenticated', 'public.gl_discard_draft(uuid,text)', 'execute'), 'the signed-in owner can';

  -- who
  perform set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-0000000b1502', true);
  a := pg_temp.draft('manual', null);
  perform pg_temp.refused(a, 'wrong amount', 'GL_FORBIDDEN');
  perform set_config('request.jwt.claim.sub', '', true);
  perform pg_temp.refused(a, 'wrong amount', 'GL_FORBIDDEN');
  perform set_config('request.jwt.claim.sub', owner_id::text, true);

  -- why
  perform pg_temp.refused(a, null, 'GL_REASON_REQUIRED');
  perform pg_temp.refused(a, '  x ', 'GL_REASON_REQUIRED');
  perform pg_temp.refused(gen_random_uuid(), 'wrong amount', 'GL_NOT_FOUND');

  -- the plain case: gone, lines gone, and the record says all of it
  r := public.gl_discard_draft(a, 'typed the wrong amount');
  assert (r->>'discarded')::int = 1, 'one draft';
  assert not exists (select 1 from public.gl_journals where id = a), 'journal gone';
  assert not exists (select 1 from public.gl_journal_lines where journal_id = a), 'lines gone';
  select detail into d from public.gl_audit_events where event_kind = 'journal_discarded' and actor = owner_id and detail like '%' || a::text || '%';
  assert d like '%typed the wrong amount%' and d like '%5000 cents%' and d like '%"account": "10100"%'
     and d like '%cash in%' and d like '%a note%', 'the record holds the reason and every line: ' || coalesce(d, 'NULL');
  perform pg_temp.refused(a, 'again again', 'GL_NOT_FOUND');

  -- the same event can be made again afterwards (its key was freed)
  r := public.gl_submit_journal('greenway', date '2026-12-01', 'bank', 'till-close:ba15', 'BA15 till',
    '[{"account_code":"10100","amount_cents":700},{"account_code":"40000","amount_cents":-700}]'::jsonb);
  perform public.gl_discard_draft((r->>'journal_id')::uuid, 'the count was wrong');
  r := public.gl_submit_journal('greenway', date '2026-12-01', 'bank', 'till-close:ba15', 'BA15 till',
    '[{"account_code":"10100","amount_cents":900},{"account_code":"40000","amount_cents":-900}]'::jsonb);
  assert r->>'outcome' = 'created', 're-made with a different amount, no conflict';

  -- an approved draft over the limit: its audit and override rows stay, unlinked
  a := pg_temp.draft('manual', null, 600000);
  perform public.gl_approve_journal(a, 'BA15 approval');
  select count(*) into n from public.gl_override_log where journal_id = a;
  assert n = 1, 'the override names the draft';
  select count(*) into n from public.gl_audit_events;
  perform public.gl_discard_draft(a, 'approved by mistake');
  assert (select count(*) from public.gl_audit_events) = n + 1, 'no audit row was lost';
  assert exists (select 1 from public.gl_override_log where journal_id is null and reason = 'BA15 approval'), 'the override row stays';
  assert coalesce(current_setting('greenway.discard_draft', true), '') = '', 'the opening is closed again';

  -- the guards still refuse everything else, even with the flag set
  b := pg_temp.draft('manual', null, 600000);
  perform public.gl_approve_journal(b, 'BA15 second');
  begin update public.gl_audit_events set journal_id = null where journal_id = b; raise exception 'accepted';
  exception when others then assert sqlerrm like 'GL_IMMUTABLE:%', sqlerrm; end;
  begin update public.gl_override_log set journal_id = null where journal_id = b; raise exception 'accepted';
  exception when others then assert sqlerrm like 'GL_OVERRIDE_LOG_APPEND_ONLY:%', sqlerrm; end;
  perform set_config('greenway.discard_draft', b::text, true);
  begin update public.gl_audit_events set journal_id = null, detail = 'rewritten' where journal_id = b; raise exception 'accepted';
  exception when others then assert sqlerrm like 'GL_IMMUTABLE:%', sqlerrm; end;
  begin update public.gl_override_log set journal_id = null, reason = 'rewritten' where journal_id = b; raise exception 'accepted';
  exception when others then assert sqlerrm like 'GL_OVERRIDE_LOG_APPEND_ONLY:%', sqlerrm; end;
  begin delete from public.gl_audit_events where journal_id = b; raise exception 'accepted';
  exception when others then assert sqlerrm like 'GL_IMMUTABLE:%', sqlerrm; end;
  begin delete from public.gl_override_log where journal_id = b; raise exception 'accepted';
  exception when others then assert sqlerrm like 'GL_OVERRIDE_LOG_APPEND_ONLY:%', sqlerrm; end;
  perform set_config('greenway.discard_draft', '', true);

  -- posted and reversed history is refused; a reversing draft is not
  perform public.gl_post_journal(b);
  perform pg_temp.refused(b, 'no longer wanted', 'GL_ALREADY_POSTED');
  a := public.gl_reverse_journal(b, 'BA15 reversal');
  perform public.gl_discard_draft(a, 'changed my mind');
  assert (select status = 'posted' and reversed_by_journal_id is null from public.gl_journals where id = b), 'the original is untouched';
  a := public.gl_reverse_journal(b, 'BA15 reversal again');
  perform public.gl_post_journal(a);
  perform pg_temp.refused(b, 'no longer wanted', 'GL_ALREADY_POSTED');

  -- written once: refused by name; a reversal of one is not
  perform pg_temp.refused(pg_temp.draft('purchase', 'BA15-1#receipt'), 'wrong goods', 'GL_DISCARD_NOT_REMAKEABLE');
  perform pg_temp.refused(pg_temp.draft('inventory', 'audit:ba15'), 'wrong count', 'GL_DISCARD_NOT_REMAKEABLE');
  perform pg_temp.refused(pg_temp.draft('excise', 'excise-remit:2026-11'), 'wrong month', 'GL_DISCARD_NOT_REMAKEABLE');
  perform pg_temp.refused(pg_temp.draft('opening_balance', null), 'wrong side', 'GL_DISCARD_NOT_REMAKEABLE');
  perform public.gl_discard_draft(pg_temp.draft('reversal', 'BA15-1#receipt'), 'not needed');

  -- both halves of a transfer, or neither
  pair := gen_random_uuid();
  a := pg_temp.draft('intercompany', 'ba15:atm', 5000, pair, 'atm');
  b := pg_temp.draft('intercompany', 'ba15:greenway', 5000, pair);
  r := public.gl_discard_draft(a, 'wrong transfer');
  assert (r->>'discarded')::int = 2, 'both halves';
  assert not exists (select 1 from public.gl_journals where intercompany_ref = pair), 'neither half is left';
  pair := gen_random_uuid();
  a := pg_temp.draft('intercompany', 'ba15b:atm', 5000, pair, 'atm');
  b := pg_temp.draft('intercompany', 'ba15b:greenway', 5000, pair);
  update public.gl_journals set status = 'posted', journal_no = 991501, posted_at = now(), posted_by = owner_id where id = b;
  perform pg_temp.refused(a, 'wrong transfer', 'GL_DISCARD_PAIR_POSTED');
  assert exists (select 1 from public.gl_journals where id = a), 'the draft half is still there';

  -- a pay run forgets the entry and can be posted again
  a := pg_temp.draft('payroll', 'payroll:ba15');
  insert into public.payroll_runs (label, pay_date, gl_journal_id, gl_posted_at, gl_content_fingerprint)
    values ('BA15 run', date '2027-01-08', a, now(), 'abc') returning id into run_id;
  perform public.gl_discard_draft(a, 'hours were wrong');
  assert (select gl_journal_id is null and gl_posted_at is null and gl_content_fingerprint is null from public.payroll_runs where id = run_id), 'pay run is free again';

  -- a permanent record names it
  a := pg_temp.draft('inventory', 'count-ba15');
  insert into public.inventory_audit_sessions (label, gl_journal_id) values ('BA15 audit', a);
  perform pg_temp.refused(a, 'wrong count', 'GL_DISCARD_IN_USE');
end $c$;

select 'DISCARD DRAFT 0391 CHECK PASSED';
rollback;
