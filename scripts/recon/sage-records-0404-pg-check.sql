-- scripts/recon/sage-records-0404-pg-check.sql  (0404) ONE transaction, rolled back.
begin;
\i supabase/migrations/0404_sage_records.sql
\i supabase/migrations/0404_sage_records.sql
create function pg_temp.refused(p_sql text) returns text language plpgsql as $f$
begin execute p_sql; return 'allowed'; exception when others then return sqlerrm; end $f$;
do $$
declare u uuid; v_owner uuid := gen_random_uuid(); v_mgr uuid := gen_random_uuid(); n integer; msg text;
begin
  insert into public.sage_import_uploads (file_name, storage_path, report_kind) values ('t.csv','x/t.csv','trial_balance') returning id into u;
  n := public.sage_records_replace(u, '[{"line_no":1,"account_id":"1-A","amount_cents":500,"raw":{"a":"1"}},{"line_no":2,"is_total":true,"amount_cents":-500,"record_date":"2026-12-10","raw":{"a":"Total"}}]', true, 'ok');
  assert n = 2 and (select count(*) = 2 from public.sage_records where upload_id = u and report_kind = 'trial_balance'), 'two lines kept';
  assert (select records_count = 2 and records_tie_ok from public.sage_import_uploads where id = u), 'the upload says so';
  n := public.sage_records_replace(u, '[{"line_no":1,"account_id":"1-A","amount_cents":700,"raw":{"a":"1"}}]', false, 'x');
  assert (select sum(amount_cents) = 700 and count(*) = 1 from public.sage_records where upload_id = u), 'a second load replaces, never doubles';
  msg := pg_temp.refused(format($q$select public.sage_records_replace(%L, '[{"line_no":1,"raw":{"n":"123-45-6789"}}]', true, '')$q$, u));
  assert msg like '%no_ssn%', 'a social security number is refused: ' || msg;
  assert (select sum(amount_cents) = 700 from public.sage_records where upload_id = u), 'a refused load leaves the old lines';
  assert pg_temp.refused('select public.sage_records_replace(gen_random_uuid(), ''[]'', true, '''')') like 'SAGE_UPLOAD_MISSING%', 'unknown upload';
  assert pg_temp.refused(format('select public.sage_records_replace(%L, null, true, '''')', u)) like 'SAGE_ROWS_BAD%', 'no list';
  assert not has_table_privilege('service_role', 'public.sage_records', 'insert') and not has_table_privilege('authenticated', 'public.sage_records', 'delete'), 'one door only';
  assert not has_table_privilege('anon', 'public.sage_records', 'select'), 'anon cannot read';

  insert into auth.users (id, email) values (v_owner, 'sr-o@test.invalid'), (v_mgr, 'sr-m@test.invalid');
  update public.staff_profiles set role = 'owner', active = true where id = v_owner;
  update public.staff_profiles set role = 'manager', active = true where id = v_mgr;
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', v_mgr::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_mgr, 'role', 'authenticated')::text, true);
  assert (select count(*) = 0 from public.sage_records), 'a manager sees none';
  perform set_config('request.jwt.claim.sub', v_owner::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_owner, 'role', 'authenticated')::text, true);
  assert (select count(*) = 1 from public.sage_records), 'the owner sees them';
  reset role;
  delete from public.sage_import_uploads where id = u;
  assert not exists (select 1 from public.sage_records where upload_id = u), 'the lines go with the upload';
  raise notice 'SAGE RECORDS 0404 CHECK PASSED';
end $$;
rollback;
