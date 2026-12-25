-- scripts/recon/write-locks-0394-pg-check.sql  (GW-072/073/087/088/089/123/126)
-- ONE transaction, rolled back. Re-opens the doors, applies 0394 twice, then tries
-- each door as each kind of caller.
begin;
grant all on all tables in schema public to anon, authenticated;
drop policy if exists menu_items_staff_write on public.menu_items;
drop policy if exists x_drift_write on public.orders;
create policy x_drift_write on public.orders for all using (public.is_staff()) with check (public.is_staff());

\i supabase/migrations/0394_write_locks.sql
\i supabase/migrations/0394_write_locks.sql

do $$
declare
  v_owner uuid := gen_random_uuid(); v_admin uuid := gen_random_uuid(); v_mgr uuid := gen_random_uuid(); v_bud uuid := gen_random_uuid();
  u uuid; f text; ok boolean; n integer; r jsonb; v_a text; v_b text; v_lines jsonb; v_post uuid; v_draft uuid;
begin
  insert into auth.users (id, email) values (v_owner,'wo@test.invalid'),(v_admin,'wa@test.invalid'),(v_mgr,'wm@test.invalid'),(v_bud,'wb@test.invalid');
  -- The server, with no user, may name the owner.
  update public.staff_profiles set role='owner', active=true where id=v_owner;
  update public.staff_profiles set role='admin', active=true where id=v_admin;
  update public.staff_profiles set role='manager', active=true where id=v_mgr;
  update public.staff_profiles set role='readonly', active=true where id=v_bud;
  insert into public.loyalty_signups (first_name, last_name, mobile_phone, phone_normalized, birthday, email) values ('Test', 'Person', '3605550100', '3605550100', '1980-01-01', 't@test.invalid');

  select code into v_a from public.gl_accounts where active and not is_control and not requires_cost_class and allowed_entity_codes is null and type='liability' order by code limit 1;
  select code into v_b from public.gl_accounts where active and not is_control and not requires_cost_class and allowed_entity_codes is null and type='liability' and code<>v_a order by code limit 1;
  v_lines := jsonb_build_array(jsonb_build_object('account_code',v_a,'amount_cents',500),jsonb_build_object('account_code',v_b,'amount_cents',-500));
  execute 'set local role service_role';
  r := public.gl_submit_journal('greenway','2026-11-02','manual','lock-1','test',v_lines); v_post := (r->>'journal_id')::uuid;
  r := public.gl_submit_journal('greenway','2026-11-02','manual','lock-2','test',v_lines); v_draft := (r->>'journal_id')::uuid;
  perform public.gl_post_journal(v_post);

  -- The server: a posted entry cannot be changed, moved or emptied.
  foreach f in array array[
    format('update public.gl_journal_lines set journal_id = %L where journal_id = %L', v_draft, v_post),
    format('update public.gl_journal_lines set journal_id = %L where journal_id = %L', v_post, v_draft),
    format('update public.gl_journal_lines set amount_cents = 1 where journal_id = %L', v_post),
    format('update public.gl_journals set source_ref = ''other'' where id = %L', v_post),
    format('update public.gl_journals set idempotency_key = null where id = %L', v_post),
    format('update public.gl_journals set assumption_note = ''x'' where id = %L', v_post),
    format('update public.gl_journals set approval_note = ''x'' where id = %L', v_post),
    format('update public.gl_journals set line_fingerprint = ''x'' where id = %L', v_post),
    'truncate public.gl_journal_lines cascade','truncate public.audit_logs','truncate public.gl_periods cascade'] loop
    ok := false; begin execute f; exception when others then ok := sqlerrm ~ 'GL_IMMUTABLE|NO_TRUNCATE|permission denied'; end;
    assert ok, 'the server was allowed: ' || f;
  end loop;
  -- A draft still moves freely.
  update public.gl_journals set memo = 'still a draft' where id = v_draft;
  execute 'reset role';
  -- Even the database owner meets the wall on TRUNCATE.
  ok := false; begin execute 'truncate public.gl_journals cascade'; exception when others then ok := sqlerrm like 'NO_TRUNCATE%'; end;
  assert ok, 'truncate is refused for everyone';

  -- Visitors.
  execute 'set local role anon';
  foreach f in array array['insert into public.loyalty_signups (first_name, last_name) values (''x'',''y'')','update public.menu_items set name = name','delete from public.orders'] loop
    ok := false; begin execute f; exception when insufficient_privilege then ok := true; end;
    assert ok, 'a visitor was allowed: ' || f;
  end loop;
  execute 'reset role';

  -- Every signed-in login, the owner included, is refused direct writes.
  foreach u in array array[v_owner, v_admin, v_mgr, v_bud] loop
    perform set_config('request.jwt.claim.sub', u::text, true);
    perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
    foreach f in array array['update public.inventory_lots set updated_at = now()','delete from public.orders','delete from public.menu_variants',
      format('update public.staff_profiles set role = ''owner'' where id = %L', u),'insert into public.sick_leave_requests default values',
      'delete from public.gl_journals','truncate public.customers'] loop
      ok := false; begin execute f; exception when insufficient_privilege then ok := true; end;
      assert ok, 'a login was allowed: ' || f;
    end loop;
    -- Reading still works, and the private tables narrow by role.
    perform 1 from public.menu_items; perform 1 from public.vendors;
    select count(*) into n from public.loyalty_signups;
    assert (n >= 1) = (u <> v_bud), 'sign-ups are read by managers and up only';
    execute 'reset role';
  end loop;

  -- The owner's own screens still save.
  perform set_config('request.jwt.claim.sub', v_owner::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_owner, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  update public.gl_opening_balances set exclusion_reason = exclusion_reason;
  update public.gl_payroll_allocations set updated_at = updated_at;
  update public.inventory_audit_sessions set status = status;
  execute 'reset role';

  -- An admin cannot make an owner, even with a write rule put back by mistake.
  execute 'grant update on public.staff_profiles to authenticated';
  execute 'create policy x_back on public.staff_profiles for all using (public.is_admin()) with check (public.is_admin())';
  perform set_config('request.jwt.claim.sub', v_admin::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  foreach f in array array[format('update public.staff_profiles set role = ''owner'' where id = %L', v_admin),
                           format('update public.staff_profiles set active = false where id = %L', v_owner)] loop
    ok := false; begin execute f; exception when insufficient_privilege then ok := sqlerrm like 'STAFF_OWNER_ROLE%'; end;
    assert ok, 'an admin was allowed: ' || f;
  end loop;
  execute 'reset role';
  assert not exists (select 1 from pg_policies where schemaname='storage' and cmd='ALL' and qual like '%is_staff()%'), 'file folders are read only to staff';
end
$$;
select 'WRITE LOCKS 0394 CHECK PASSED';
rollback;
