-- scripts/recon/year-end-step-0403-pg-check.sql  (GW-134)
-- ONE transaction, rolled back. Practice entries of every shape (posted,
-- reversed twice over, draft), one real 2027 entry, one staged opening row.
begin;
\i supabase/migrations/0403_year_end_step.sql
\i supabase/migrations/0403_year_end_step.sql

create function pg_temp.refused(p_sql text) returns text language plpgsql as $f$
begin execute p_sql; return 'allowed'; exception when others then return sqlerrm; end $f$;

do $$
declare
  v_owner uuid := gen_random_uuid(); v_admin uuid := gen_random_uuid();
  v_a text; v_b text; ln jsonb; r jsonb; p jsonb; msg text; def text;
  a uuid; b uuid; d uuid; k uuid; rev uuid; rev2 uuid; v_per uuid; v_aud bigint; v_first date;
begin
  assert not has_function_privilege('anon', 'public.gl_year_end_step(text)', 'execute'), 'anon cannot';
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  assert pg_temp.refused($q$select public.gl_year_end_step('START THE 2027 BOOKS')$q$) like 'GL_FORBIDDEN%', 'the service key is refused';
  assert pg_temp.refused('select public.gl_year_end_preview()') like 'GL_FORBIDDEN%', 'the service key may not look';
  assert not has_table_privilege('authenticated', 'public.gl_practice_archive', 'delete'), 'the archive is read only';
  assert not has_table_privilege('service_role', 'public.gl_practice_archive', 'update'), 'the archive is read only to the site too';

  insert into auth.users (id, email) values (v_owner, 'ye-o@test.invalid'), (v_admin, 'ye-a@test.invalid');
  update public.staff_profiles set role = 'owner', active = true where id = v_owner;
  update public.staff_profiles set role = 'admin', active = true where id = v_admin;

  perform set_config('request.jwt.claim.sub', v_admin::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  assert pg_temp.refused('select public.gl_year_end_preview()') like 'GL_FORBIDDEN%', 'an admin may not look';
  assert pg_temp.refused($q$select public.gl_year_end_step('START THE 2027 BOOKS')$q$) like 'GL_FORBIDDEN%', 'an admin may not press';

  perform set_config('request.jwt.claim.sub', v_owner::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_owner, 'role', 'authenticated')::text, true);
  perform public.gl_open_fiscal_year(2026); perform public.gl_open_fiscal_year(2027);
  assert not exists (select 1 from public.gl_journals), 'the check starts from empty books';

  select code into v_a from public.gl_accounts where active and not is_control and not requires_cost_class and allowed_entity_codes is null and type = 'liability' order by code limit 1;
  select code into v_b from public.gl_accounts where active and not is_control and not requires_cost_class and allowed_entity_codes is null and type = 'liability' and code <> v_a order by code limit 1;
  ln := jsonb_build_array(jsonb_build_object('account_code', v_a, 'amount_cents', 500), jsonb_build_object('account_code', v_b, 'amount_cents', -500));

  a := (public.gl_submit_journal('greenway', '2026-11-05', 'manual', 'ye-a', 'practice', ln)->>'journal_id')::uuid; perform public.gl_post_journal(a);
  b := (public.gl_submit_journal('greenway', '2026-12-31', 'manual', 'ye-b', 'practice', ln)->>'journal_id')::uuid; perform public.gl_post_journal(b);
  rev := public.gl_reverse_journal(b, 'practice', '2026-12-31'); perform public.gl_post_journal(rev);
  rev2 := public.gl_reverse_journal(rev, 'practice again', '2026-12-31'); perform public.gl_post_journal(rev2);
  d := (public.gl_submit_journal('greenway', '2026-12-10', 'manual', 'ye-d', 'practice', ln)->>'journal_id')::uuid;
  k := (public.gl_submit_journal('greenway', '2027-01-02', 'manual', 'ye-k', 'real', ln)->>'journal_id')::uuid; perform public.gl_post_journal(k);
  insert into public.gl_opening_balances (entity_id, account_code, amount_cents, evidence_kind, evidence_ref)
    select id, v_a, 1000, 'other', 'check row' from public.gl_entities where code = 'greenway';
  assert (select status from public.gl_opening_balances where evidence_ref = 'check row') = 'staged';

  assert pg_temp.refused($q$select public.gl_year_end_step('start the 2027 books')$q$) like 'GL_YEAR_END_CONFIRM%', 'the wrong words do nothing';

  -- Whatever today is, the clock is put on 12/31/2026 and then on 1/1/2027.
  def := pg_get_functiondef('public.gl_year_end_preview()'::regprocedure);
  assert position('(now() at time zone ''America/Los_Angeles'')::date' in def) > 0, 'the preview reads the Pacific day';
  execute replace(def, '(now() at time zone ''America/Los_Angeles'')::date', 'date ''2026-12-31''');
  p := public.gl_year_end_preview();
  assert jsonb_array_length(p->'blockers') = 1 and p->'blockers'->>0 like 'Today is 12/31/2026%', 'only the calendar is in the way: ' || (p->'blockers')::text;
  msg := pg_temp.refused($q$select public.gl_year_end_step('START THE 2027 BOOKS')$q$);
  assert msg like 'GL_YEAR_END_BLOCKED: Today is 12/31/2026%', 'refused in December, got ' || msg;
  execute replace(def, '(now() at time zone ''America/Los_Angeles'')::date', 'date ''2027-01-01''');

  p := public.gl_year_end_preview();
  assert (p->>'entries')::int = 5 and (p->>'posted')::int = 4 and (p->>'drafts')::int = 1, 'counts: ' || p::text;
  assert (p->>'kept_2027')::int = 1 and (p->>'kept_opening_rows')::int = 1, 'what is kept: ' || p::text;
  assert (select sum((x->>'cents')::bigint) from jsonb_array_elements(p->'practice_balances') x) = 0, 'the practice balances balance';
  assert (select (x->>'cents')::bigint from jsonb_array_elements(p->'practice_balances') x where x->>'account' = v_a) = 1000, 'a reversed twice counts once';

  -- A closed December is not practice.
  select g.id into v_per from public.gl_periods g join public.gl_entities e on e.id = g.entity_id where e.code <> 'greenway' and g.start_date = '2026-12-01' limit 1;
  perform public.gl_close_period(v_per);
  assert pg_temp.refused($q$select public.gl_year_end_step('START THE 2027 BOOKS')$q$) like 'GL_YEAR_END_BLOCKED: 1 month%', 'a closed month stops it';
  perform public.gl_reopen_period(v_per, 'check');
  assert (select count(*) from public.gl_journals) = 6 and not exists (select 1 from public.gl_year_end_runs), 'refusals changed nothing';

  select count(*) into v_aud from public.gl_audit_events;
  r := public.gl_year_end_step(' START THE 2027 BOOKS ');
  assert r->>'outcome' = 'done' and (r->>'entries')::int = 5, 'done: ' || r::text;
  assert (select array_agg(id) from public.gl_journals) = array[k], 'only the 2027 entry is left';
  assert (select count(*) from public.gl_journal_lines) = 2, 'and its two lines';
  assert (select count(*) from public.gl_practice_archive where kind = 'entry' and jsonb_array_length(lines) = 2 and lines->0->>'account_code' is not null) = 5, 'every entry is archived whole';
  assert (select row_data->>'reversed_by_journal_id' from public.gl_practice_archive where id = b) = rev::text, 'the archive kept who reversed what';
  assert (select count(*) from public.gl_audit_events) >= v_aud, 'the history of who did what is still there';
  assert (select count(*) from public.gl_opening_balances) = 1, 'the opening worksheet is untouched';
  assert (select cutover_date = '2027-01-01' and opening_balance_date = '2026-12-31' from public.gl_conversion_config where id = 1), 'the opening date moved';
  assert not exists (select 1 from public.gl_periods where start_date < '2027-01-01' and status <> 'locked'), '2026 is locked';
  assert not exists (select 1 from public.gl_periods where start_date >= '2027-01-01' and status <> 'open'), '2027 is open';
  assert coalesce(current_setting('greenway.factory_reset', true), '') <> 'on', 'the switch is off again';
  assert (public.gl_year_end_preview()->>'done')::boolean, 'the page says it is done';
  assert public.gl_year_end_step('START THE 2027 BOOKS')->>'outcome' = 'already_done', 'a second press does nothing';
  assert (select array_agg(id) from public.gl_journals) = array[k], 'still there after the second press';

  msg := pg_temp.refused(format('select public.gl_submit_journal(''greenway'', ''2026-11-05'', ''manual'', ''ye-late'', ''late'', %L::jsonb)', ln));
  assert msg like '%GL_BEFORE_OPENING%', 'an old entry cannot come back, got ' || msg;
  assert pg_temp.refused(format('delete from public.gl_journals where id = %L', k)) like 'GL_IMMUTABLE%', 'a posted entry is still permanent';

  -- The opening entry itself, by its own door, lands on 12/31/2026 and posts.
  r := public.gl_bless_opening_balances('greenway');
  assert r->>'outcome' = 'blessed', 'the opening balances go in: ' || r::text;
  select journal_date into v_first from public.gl_journals where id = (r->>'journal_id')::uuid;
  assert v_first = '2026-12-31', 'dated 12/31/2026, got ' || v_first;
  perform public.gl_post_journal((r->>'journal_id')::uuid);
end
$$;
select 'YEAR END STEP 0403 CHECK PASSED';
rollback;
