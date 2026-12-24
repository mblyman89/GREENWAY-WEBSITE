-- scripts/recon/security-lockdown-0392-pg-check.sql  (BA-15 - migration 0392)
-- ONE transaction, rolled back. Re-creates every way the live database had drifted
-- open, applies 0392 twice, then proves what each kind of caller can and cannot do.
begin;

-- The drift, as measured on the live database.
create policy audit_staff_read on public.audit_logs for select using (public.is_staff());
create policy employees_staff_read on public.employees for select using (public.is_staff());
create policy employees_staff_write on public.employees for all using (public.is_staff()) with check (public.is_staff());
create policy shifts_staff_write on public.shifts for all using (public.is_staff()) with check (public.is_staff());
create policy time_punches_staff_write on public.time_punches for all using (public.is_staff()) with check (public.is_staff());
grant all on all tables in schema public to anon, authenticated;
grant execute on all functions in schema public to anon, authenticated;
do $$
declare r record;
begin
  for r in select policyname, tablename from pg_policies where schemaname='public'
            and policyname in ('gl_journals_admin_all','gl_accounts_admin_all','gl_periods_admin_all') loop
    execute format('alter policy %I on public.%I using (public.is_admin()) with check (public.is_admin())', r.policyname, r.tablename);
  end loop;
end $$;

\i supabase/migrations/0392_security_lockdown.sql
\i supabase/migrations/0392_security_lockdown.sql

do $$
declare
  v_owner uuid := gen_random_uuid(); v_admin uuid := gen_random_uuid(); v_emp uuid; v_new uuid := gen_random_uuid();
  r jsonb; v_j uuid; v_j2 uuid; v_no bigint; v_txt text; n integer; f text; ok boolean; v_person uuid;
  v_a text; v_b text; v_lines jsonb; v_period uuid; v_building text;
begin
  insert into auth.users (id, email) values (v_owner,'o@test.invalid'),(v_admin,'a@test.invalid'),(v_new,'n@test.invalid');
  assert (select not active from public.staff_profiles where id = v_new), 'a new login starts off';
  update public.staff_profiles set role='owner', active=true where id=v_owner;
  update public.staff_profiles set role='admin', active=true where id=v_admin;

  -- The history keeps the NAME of a private field and never its value.
  insert into public.employees (full_name, ssn_full, date_of_birth, home_street) values ('Test Person','123456789','1990-01-01','1 Secret Way') returning id into v_emp;
  update public.employees set home_city='Hiddenville', ssn_full='987654321' where id=v_emp;
  select string_agg(coalesce(before_json::text,'')||coalesce(after_json::text,''),'') into v_txt
    from public.audit_logs where entity_id = v_emp::text;
  assert v_txt !~ '123456789|987654321|Secret Way|Hiddenville|1990-01-01', 'no private value in the history';
  assert v_txt ~ '_sensitive_changed' and v_txt ~ 'ssn_full' and v_txt ~ 'home_city' and v_txt ~ 'Test Person', 'the field names stay';

  -- The server drafts and posts exactly as before.
  select code into v_a from public.gl_accounts where active and not is_control and not requires_cost_class and allowed_entity_codes is null and type='liability' order by code limit 1;
  select code into v_b from public.gl_accounts where active and not is_control and not requires_cost_class and allowed_entity_codes is null and type='liability' and code<>v_a order by code limit 1;
  v_lines := jsonb_build_array(jsonb_build_object('account_code',v_a,'amount_cents',500),jsonb_build_object('account_code',v_b,'amount_cents',-500));
  execute 'set local role service_role';
  r := public.gl_submit_journal('greenway','2026-11-02','manual','sec-1','test',v_lines); v_j := (r->>'journal_id')::uuid;
  r := public.gl_submit_journal('greenway','2026-11-02','manual','sec-2','test',v_lines); v_j2 := (r->>'journal_id')::uuid;
  v_no := public.gl_post_journal(v_j);
  assert v_no is not null, 'the server still posts';
  perform 1 from public.employees_on_payroll;
  execute 'reset role';

  -- A visitor.
  execute 'set local role anon';
  foreach f in array array[
    'select 1 from public.employees_on_payroll','select 1 from public.employees','select 1 from public.audit_logs',
    'select 1 from public.gl_journals','select 1 from public.gl_trial_balance','truncate public.customers',
    format('select public.gl_post_journal(%L)', v_j2), 'select public.gl_open_fiscal_year(2027)',
    'select public.announcer_expire_stale(1)'] loop
    ok := false; begin execute f; exception when insufficient_privilege then ok := true; end;
    assert ok, 'a visitor must be refused: '||f;
  end loop;
  execute 'reset role';

  -- An administrator who is not the owner: signed in, but not allowed in the books.
  perform set_config('request.jwt.claim.sub', v_admin::text, true);
  select id into v_period from public.gl_periods where status='open' order by start_date desc limit 1;
  execute 'set local role authenticated';
  foreach f in array array[
    format('select public.gl_post_journal(%L)', v_j2), format('select public.gl_approve_journal(%L,null)', v_j2),
    format('select public.gl_reverse_journal(%L,%L,null)', v_j, 'because'), format('select public.gl_close_period(%L,null)', v_period),
    format('select public.gl_reopen_period(%L,%L)', v_period, 'because'), 'select public.gl_trial_balance_check(''greenway'',null,null)',
    'select public.gl_submit_journal(''greenway'',''2026-11-02'',''manual'',''x'',''t'',''[]'')',
    'select ssn_full from public.employees','select bank_account_number from public.employees',
    'update public.employees set full_name=''x''','insert into public.audit_logs(action) values (''x'')',
    'delete from public.gl_journal_lines','truncate public.gl_journals'] loop
    ok := false; begin execute f; exception when insufficient_privilege then ok := true; end;
    assert ok, 'an administrator must be refused: '||f;
  end loop;
  select count(*) into n from public.gl_journals;  assert n = 0, 'an administrator sees no entries';
  select count(*) into n from public.audit_logs;   assert n = 0, 'an administrator sees no history';
  select count(id) into n from public.employees;   assert n >= 1, 'the safe list still reads';
  execute 'reset role';

  -- The owner, signed in.
  perform set_config('request.jwt.claim.sub', v_owner::text, true);
  execute 'set local role authenticated';
  assert public.gl_post_journal(v_j2) is not null, 'the owner posts';
  perform public.gl_reverse_journal(v_j2, 'test reversal', null);
  perform public.gl_trial_balance_check('greenway', null, null);
  select count(*) into n from public.gl_journals; assert n >= 2, 'the owner sees the entries';
  select count(*) into n from public.audit_logs;  assert n >= 1, 'the owner sees the history';
  execute 'reset role';

  -- A typed entry can record a building again, and still cannot touch inventory.
  perform set_config('request.jwt.claim.sub', '', true);
  select code into v_building from public.gl_accounts where active and type='asset' and code >= '21000' and code < '30000' and not is_control and allowed_entity_codes is null order by code limit 1;
  if v_building is not null then
    perform public.gl_submit_journal('greenway','2026-11-02','manual','sec-b','test',
      jsonb_build_array(jsonb_build_object('account_code',v_building,'amount_cents',500),jsonb_build_object('account_code',v_a,'amount_cents',-500)));
  end if;
  ok := false;
  begin
    perform public.gl_submit_journal('greenway','2026-11-02','manual','sec-i','test',
      jsonb_build_array(jsonb_build_object('account_code','20000','amount_cents',500),jsonb_build_object('account_code',v_a,'amount_cents',-500)));
  exception when raise_exception then ok := sqlerrm like 'GL_INVENTORY_MANUAL%';
  end;
  assert ok, 'inventory is still refused';
  raise notice 'building account %', coalesce(v_building,'(entity-limited)');
end
$$;

select 'SECURITY LOCKDOWN 0392 CHECK PASSED';
rollback;
