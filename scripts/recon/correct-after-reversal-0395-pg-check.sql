-- scripts/recon/correct-after-reversal-0395-pg-check.sql  (GW-109/GW-119)
-- ONE transaction, rolled back. Post, reverse, post the corrected version; reverse
-- that and post again; press everything twice.
begin;
\i supabase/migrations/0395_correct_after_reversal.sql
\i supabase/migrations/0395_correct_after_reversal.sql
do $$
declare
  v_owner uuid := gen_random_uuid(); r jsonb; v_a text; v_b text; good jsonb; bad jsonb; ok boolean; n integer; v_net bigint;
  j1 uuid; j2 uuid; j3 uuid; rev uuid; rev2 uuid; v_per uuid;
begin
  insert into auth.users (id, email) values (v_owner,'ro@test.invalid');
  update public.staff_profiles set role='owner', active=true where id=v_owner;
  perform set_config('request.jwt.claim.sub', v_owner::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_owner, 'role', 'authenticated')::text, true);
  select code into v_a from public.gl_accounts where active and not is_control and not requires_cost_class and allowed_entity_codes is null and type='liability' order by code limit 1;
  select code into v_b from public.gl_accounts where active and not is_control and not requires_cost_class and allowed_entity_codes is null and type='liability' and code<>v_a order by code limit 1;
  bad  := jsonb_build_array(jsonb_build_object('account_code',v_a,'amount_cents',500),jsonb_build_object('account_code',v_b,'amount_cents',-500));
  good := jsonb_build_array(jsonb_build_object('account_code',v_a,'amount_cents',700),jsonb_build_object('account_code',v_b,'amount_cents',-700));

  r := public.gl_submit_journal('greenway','2026-11-02','manual','rv-1','test',bad); j1 := (r->>'journal_id')::uuid;
  perform public.gl_post_journal(j1);
  -- Different numbers are still refused while the first stands.
  ok := false; begin perform public.gl_submit_journal('greenway','2026-11-02','manual','rv-1','test',good);
  exception when others then ok := sqlerrm like 'GL_POST_CONFLICT%'; end; assert ok, 'a standing entry still blocks a second one';

  rev := public.gl_reverse_journal(j1, 'wrong amount');
  rev2 := public.gl_reverse_journal(j1, 'wrong amount');
  assert rev = rev2, 'a second press gives the same reversal';
  -- Until the reversal is approved the first entry stands.
  ok := false; begin perform public.gl_submit_journal('greenway','2026-11-02','manual','rv-1','test',good);
  exception when others then ok := sqlerrm like 'GL_POST_CONFLICT%'; end; assert ok, 'a waiting reversal does not free the place';
  perform public.gl_post_journal(rev);

  r := public.gl_submit_journal('greenway','2026-11-02','manual','rv-1','test',good); j2 := (r->>'journal_id')::uuid;
  assert r->>'outcome' = 'created' and r->>'status' = 'draft' and j2 <> j1, 'the corrected version is a new draft';
  assert (select assumption_note like '%Replaces entry #%' from public.gl_journals where id = j2), 'it says what it replaces';
  assert (select idempotency_key from public.gl_journals where id = j1) || '#r2' = (select idempotency_key from public.gl_journals where id = j2), 'the first keeps its key';
  perform public.gl_post_journal(j2);
  r := public.gl_submit_journal('greenway','2026-11-02','manual','rv-1','test',good);
  assert r->>'outcome' = 'duplicate' and (r->>'journal_id')::uuid = j2, 'a third press adds nothing';
  select coalesce(sum(l.amount_cents),0) into v_net from public.gl_journal_lines l join public.gl_journals j on j.id=l.journal_id join public.gl_accounts a on a.id=l.account_id
   where j.source_ref='rv-1' and a.code=v_a and j.status in ('posted','reversed');
  assert v_net = 700, 'the books hold the corrected amount once, not ' || v_net;

  -- And again, with the SAME numbers this time.
  perform public.gl_post_journal(public.gl_reverse_journal(j2, 'again'));
  r := public.gl_submit_journal('greenway','2026-11-02','manual','rv-1','test',good); j3 := (r->>'journal_id')::uuid;
  assert r->>'outcome' = 'created' and j3 not in (j1, j2), 'the same numbers may be entered again after a reversal';
  ok := false; begin perform public.gl_reverse_journal(j1, 'twice'); exception when others then ok := true; end;
  assert ok, 'a reversed entry is not reversed again';
  delete from public.gl_journals where id = j3;

  -- Lock a filed month.
  select p.id into v_per from public.gl_periods p join public.gl_entities e on e.id=p.entity_id where e.code='greenway' and p.start_date='2026-11-01';
  if v_per is not null then
    ok := false; begin perform public.gl_lock_period(v_per, 'filed'); exception when others then ok := sqlerrm like 'GL_PERIOD_NOT_CLOSED%'; end;
    assert ok, 'an open month cannot be locked';
    delete from public.gl_journals where status='draft' and journal_date between '2026-11-01' and '2026-11-30';
    perform public.gl_close_period(v_per); perform public.gl_lock_period(v_per, 'Form 1120-S filed');
    ok := false; begin perform public.gl_reopen_period(v_per, 'please reopen'); exception when others then ok := sqlerrm like 'GL_PERIOD_LOCKED%'; end;
    assert ok, 'a locked month stays locked';
    ok := false; begin perform public.gl_post_journal((public.gl_submit_journal('greenway','2026-11-03','manual','rv-l','test',good)->>'journal_id')::uuid);
    exception when others then ok := true; end; assert ok, 'a locked month takes no entry';
  end if;
  raise notice 'november period %', coalesce(v_per::text, 'none');
end
$$;
select 'CORRECT AFTER REVERSAL 0395 CHECK PASSED';
rollback;
