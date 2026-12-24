-- =============================================================================
-- 0392  SECURITY LOCKDOWN (BA-15)
--
-- "Please fix the security issues you mentioned."  - Michael
--
-- Paste ALL of this into Supabase > SQL Editor and press Run. It replaces the
-- earlier URGENT-lock-employee-data.sql; there is no need to run both, and no
-- harm if both were run. Safe to run twice.
--
-- It changes WHO may read and call things. It does not change or delete any
-- business data. The website, the registers and the back office keep working:
-- they reach these tables through the server key, which is left as it is.
--
-- The last statement prints a proof list. Every row should say  ok = true.
-- =============================================================================


-- -----------------------------------------------------------------------------
-- 1. Three views that skipped row security. No screen reads them.
-- -----------------------------------------------------------------------------
do $views$
declare v text;
begin
  foreach v in array array['employees_on_payroll','gl_fixed_assets_summary','gl_template_readiness'] loop
    execute format('revoke all on public.%I from public, anon, authenticated', v);
    execute format('alter view public.%I set (security_invoker = true)', v);
    execute format('grant select on public.%I to service_role', v);
  end loop;
end
$views$;

-- -----------------------------------------------------------------------------
-- 2. Old staff-wide policies that later migrations removed and that came back.
--    Workforce screens read and write through the server, never through these.
-- -----------------------------------------------------------------------------
drop policy if exists audit_staff_read         on public.audit_logs;
drop policy if exists employees_staff_read     on public.employees;
drop policy if exists employees_staff_write    on public.employees;
drop policy if exists shifts_staff_write       on public.shifts;
drop policy if exists time_punches_staff_write on public.time_punches;

revoke all on public.audit_logs from anon;
revoke insert, update, delete on public.audit_logs from authenticated;

-- The company's own account number: administrators only.
drop policy if exists ach_company_settings_read on public.ach_company_settings;
create policy ach_company_settings_read on public.ach_company_settings
  for select using (public.is_admin());

-- -----------------------------------------------------------------------------
-- 3. Employee columns. 0130 allowed a short safe list; two later migrations
--    re-granted the rest. Back to the safe list, and no direct writes at all.
--    (Revoking at table level also clears every column-level grant.)
-- -----------------------------------------------------------------------------
revoke all on public.employees from public, anon, authenticated;
grant select (
  id, full_name, staff_id, job_role, active, notes, created_at, updated_at,
  hire_date, employment_status, termination_date, termination_reason,
  badge_number, age_21_verified, saw_username
) on public.employees to authenticated;

-- -----------------------------------------------------------------------------
-- 4. The change history on employees stops copying private values. It still
--    records THAT a private field changed, by name, and who changed it.
-- -----------------------------------------------------------------------------
create or replace function public.log_employees_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  sensitive  text[] := array[
    'clock_pin','bank_routing','bank_account_number','bank_account_type',
    'ssn_full','ssn_last_four','date_of_birth',
    'home_street','home_street2','home_city','home_state','home_zip',
    'phone_mobile','phone_home','personal_email',
    'emergency_contact_name','emergency_contact_relationship',
    'emergency_contact_phone','emergency_contact_alt_phone',
    'gender','ethnicity'];
  changed    text[] := '{}';
  before_j   jsonb;
  after_j    jsonb;
  col        text;
begin
  -- (NEW is unassigned in DELETE triggers and OLD in INSERT triggers, and
  -- Postgres does not promise AND short-circuit order  so every reference
  -- below is nested under its tg_op branch.)
  if tg_op = 'UPDATE' then
    if to_jsonb(old) = to_jsonb(new) then
      return new;  -- true no-op write: nothing to record
    end if;
  end if;

  if tg_op in ('UPDATE','DELETE') then
    before_j := to_jsonb(old) - sensitive;
  end if;
  if tg_op in ('INSERT','UPDATE') then
    after_j := to_jsonb(new) - sensitive;
  end if;

  foreach col in array sensitive loop
    if tg_op = 'INSERT' then
      if to_jsonb(new) -> col is not null and to_jsonb(new) ->> col is not null then
        changed := changed || col;
      end if;
    elsif tg_op = 'UPDATE' then
      if (to_jsonb(old) -> col) is distinct from (to_jsonb(new) -> col) then
        changed := changed || col;
      end if;
    elsif tg_op = 'DELETE' then
      if to_jsonb(old) -> col is not null and to_jsonb(old) ->> col is not null then
        changed := changed || col;
      end if;
    end if;
  end loop;
  if array_length(changed, 1) is not null then
    after_j := coalesce(after_j, '{}'::jsonb)
                 || jsonb_build_object('_sensitive_changed', to_jsonb(changed));
  end if;

  -- NB: in a plpgsql DELETE trigger NEW is unassigned (and vice versa for
  -- INSERT/OLD)  referencing the wrong one raises  so branch on tg_op.
  insert into public.audit_logs
    (actor_id, action, entity_type, entity_id, before_json, after_json)
  values
    (auth.uid(),                              -- null for service-role writes
     'employee.db.' || lower(tg_op),
     'employee',
     case when tg_op = 'DELETE' then old.id::text else new.id::text end,
     before_j,
     after_j);

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;
revoke all on function public.log_employees_change() from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 5. Books policies back to owner-only (0185's own loop, unchanged).
-- -----------------------------------------------------------------------------
do $regate$
declare
  r           record;
  v_using     text;
  v_check     text;
  v_cmd       text;
  v_roles     text;
  v_sql       text;
  v_count     integer := 0;
begin
  for r in
    select
      p.polname                                    as polname,
      c.relname                                    as tablename,
      p.polcmd                                     as polcmd,
      pg_get_expr(p.polqual,      p.polrelid)      as qual,
      pg_get_expr(p.polwithcheck, p.polrelid)      as withcheck,
      -- p.polroles contains OID 0 for a policy written "to public" (the
      -- common case). pg_get_userbyid(0) does NOT raise and does NOT return
      -- 'public' -- it returns the literal string 'unknown (OID=0)', which
      -- then gets pasted straight into a CREATE POLICY ... TO clause and
      -- fails with a syntax error. Filter on the OID itself, not on what a
      -- pretty-printer happens to call it.
      array(
        select pg_get_userbyid(oid) from unnest(p.polroles) as oid
        where oid <> 0
      )                                            as rolenames
    from pg_policy p
    join pg_class c     on c.oid = p.polrelid
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relname like 'gl\_%'
      and (
        coalesce(pg_get_expr(p.polqual,      p.polrelid), '') like '%is_admin()%'
        or coalesce(pg_get_expr(p.polwithcheck, p.polrelid), '') like '%is_admin()%'
      )
  loop
    -- Swap the helper, leave the rest of the expression byte-for-byte.
    v_using := replace(coalesce(r.qual,      ''), 'is_admin()', 'is_owner()');
    v_check := replace(coalesce(r.withcheck, ''), 'is_admin()', 'is_owner()');

    v_cmd := case r.polcmd
               when 'r' then 'select'
               when 'a' then 'insert'
               when 'w' then 'update'
               when 'd' then 'delete'
               else 'all'
             end;

    v_roles := case
                 when array_length(r.rolenames, 1) is null then 'public'
                 else array_to_string(r.rolenames, ', ')
               end;

    execute format('drop policy if exists %I on public.%I', r.polname, r.tablename);

    v_sql := format('create policy %I on public.%I for %s to %s',
                    r.polname, r.tablename, v_cmd, v_roles);

    if v_using <> '' then
      v_sql := v_sql || format(' using (%s)', v_using);
    end if;
    if v_check <> '' then
      v_sql := v_sql || format(' with check (%s)', v_check);
    end if;

    execute v_sql;
    v_count := v_count + 1;
  end loop;

  raise notice '0392: re-gated % gl_* policies from is_admin() to is_owner()', v_count;
end
$regate$;

-- The trial balance check read is_admin() in its body. Same reason, same fix.
do $tb$
declare v text;
begin
  select pg_get_functiondef(p.oid) into v from pg_proc p
   where p.pronamespace = 'public'::regnamespace and p.proname = 'gl_trial_balance_check'
     and p.prosrc like '%not public.is_admin()%';
  if v is not null then
    execute replace(v, 'not public.is_admin()', 'not public.is_owner()');
  end if;
end
$tb$;

-- -----------------------------------------------------------------------------
-- 6. Books tables: nothing for visitors, and the posted record is written only
--    by the ledger functions, never directly.
-- -----------------------------------------------------------------------------
do $gltables$
declare r record;
begin
  for r in
    select c.relname from pg_class c
     where c.relnamespace = 'public'::regnamespace
       and c.relkind in ('r','p','v') and c.relname like 'gl\_%'
  loop
    execute format('revoke all on public.%I from public, anon', r.relname);
  end loop;
  foreach r.relname in array array['gl_journals','gl_journal_lines','gl_journal_sequences',
                                   'gl_audit_events','gl_override_log','gl_periods'] loop
    execute format('revoke insert, update, delete on public.%I from authenticated', r.relname);
  end loop;
end
$gltables$;

-- TRUNCATE empties a table without asking row security. No website role needs it.
do $trunc$
declare r record;
begin
  for r in
    select c.oid::regclass as t from pg_class c
     where c.relnamespace = 'public'::regnamespace and c.relkind in ('r','p')
       and pg_get_userbyid(c.relowner) = current_user
       and (has_table_privilege('anon', c.oid, 'truncate')
            or has_table_privilege('authenticated', c.oid, 'truncate'))
  loop
    execute format('revoke truncate, references, trigger on %s from anon, authenticated', r.t);
  end loop;
end
$trunc$;
alter default privileges in schema public
  revoke truncate, references, trigger on tables from anon, authenticated;

-- -----------------------------------------------------------------------------
-- 7. Books functions: visitors who are not signed in may call none of them.
--    Whoever else could call one keeps it, now by name instead of by "public".
-- -----------------------------------------------------------------------------
do $glfuncs$
declare
  f record;
begin
  for f in
    select p.oid::regprocedure as sig,
           has_function_privilege('authenticated', p.oid, 'execute') as auth_ok,
           has_function_privilege('service_role',  p.oid, 'execute') as srv_ok
      from pg_proc p
     where p.pronamespace = 'public'::regnamespace and p.prokind = 'f'
       and (p.proname like 'gl\_%' or p.proname = 'inventory_audit_post_session')
  loop
    execute format('revoke execute on function %s from public, anon', f.sig);
    if f.auth_ok then execute format('grant execute on function %s to authenticated', f.sig); end if;
    if f.srv_ok  then execute format('grant execute on function %s to service_role',  f.sig); end if;
  end loop;

  -- Creating an entry and handing out numbers is the server's job alone.
  -- The announcer pair and one trigger function drifted open the same way.
  for f in
    select p.oid::regprocedure as sig from pg_proc p
     where p.pronamespace = 'public'::regnamespace
       and p.proname in ('gl_submit_journal','gl_submit_intercompany_pair','gl_next_journal_no',
                         'announcer_claim_work','announcer_expire_stale',
                         'product_fact_provenance_append_only')
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', f.sig);
  end loop;
end
$glfuncs$;

-- Posting, approving, reversing, closing and reopening run as the signed-in
-- owner, so signed-in callers keep the door, and the door now checks who it is.
-- Each body is read back and given one guard at its top; nothing else changes.
do $guard$
declare
  f       record;
  v_guard text := chr(10)
    || '  -- 0392 OWNER GATE: a signed-in caller must be the owner. The server has no user id.' || chr(10)
    || '  if auth.uid() is not null and not public.is_owner() then' || chr(10)
    || '    raise exception ''GL_FORBIDDEN: only the owner can change the books''' || chr(10)
    || '      using errcode = ''insufficient_privilege'';' || chr(10)
    || '  end if;' || chr(10);
  v_def   text;
  v_new   text;
begin
  for f in
    select p.oid, p.proname, p.prosrc from pg_proc p
     where p.pronamespace = 'public'::regnamespace
       and p.proname in ('gl_post_journal','gl_approve_journal','gl_reverse_journal',
                         'gl_close_period','gl_reopen_period')
       and p.prosrc not like '%0392 OWNER GATE%'
  loop
    v_new := regexp_replace(f.prosrc, '(\nbegin[ ]*)\r?\n', '\1' || replace(v_guard, '\', '\\'));
    if v_new = f.prosrc then
      raise exception '0392: could not find where % begins; nothing was changed', f.proname;
    end if;
    v_def := pg_get_functiondef(f.oid);
    execute replace(v_def, f.prosrc, v_new);
  end loop;
end
$guard$;

-- -----------------------------------------------------------------------------
-- 8. Two functions that had gone back to an older version.
-- -----------------------------------------------------------------------------
-- 8a. A typed entry may buy a building (21000+); only inventory is refused. (0178)
create or replace function public.gl_guard_inventory_manual()
returns trigger language plpgsql as $$
declare
  v_src   text;
  v_code  text;
begin
  select j.source_kind into v_src
  from public.gl_journals j where j.id = new.journal_id;

  if v_src <> 'manual' then
    return new;
  end if;

  -- INVENTORY IS 20000-20999. Fixed assets live at 21000+ in the same block and
  -- are deliberately NOT covered: a property purchase is hand-keyed from a
  -- closing statement, which is evidence, not a plug.
  select a.code into v_code
  from public.gl_accounts a
  where a.id = new.account_id
    and a.type = 'asset'
    and a.code >= '20000'
    and a.code <= '20999';

  if v_code is not null then
    raise exception 'GL_INVENTORY_MANUAL: account % is inventory and cannot be adjusted by a typed journal entry. Inventory moves only with goods: post the receipt, the sale, or a counted adjustment (source_kind inventory/purchase/pos_sale/opening_balance) so the number has evidence behind it.', v_code
      using errcode = 'raise_exception';
  end if;

  return new;
end $$;

-- 8b. A new login starts switched off until you turn it on. (0127)
create or replace function public.handle_new_auth_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.staff_profiles (id, email, full_name, active)
  values (new.id, new.email, coalesce(new.raw_user_meta_data->>'full_name', new.email), false)
  on conflict (id) do nothing;
  return new;
end $$;


-- =============================================================================
-- PROOF. Every row should say ok = true.
-- =============================================================================
select item, ok from (
  select 1 as n, 'visitors cannot read the payroll employee view' as item,
         not has_table_privilege('anon','public.employees_on_payroll','select')
         and not has_table_privilege('authenticated','public.employees_on_payroll','select') as ok
  union all select 2, 'visitors cannot read the employee table',
         not has_any_column_privilege('anon','public.employees','select')
  union all select 3, 'staff logins cannot read bank, SSN or birth date columns',
         not exists (select 1 from unnest(array['clock_pin','bank_routing','bank_account_number',
             'ssn_full','ssn_last_four','date_of_birth','home_street']) c
             where has_column_privilege('authenticated','public.employees',c,'select'))
  union all select 4, 'staff logins cannot edit the employee table directly',
         not has_any_column_privilege('authenticated','public.employees','update')
  union all select 5, 'the old staff-wide policies are gone',
         not exists (select 1 from pg_policies where schemaname='public' and policyname in
           ('audit_staff_read','employees_staff_read','employees_staff_write','shifts_staff_write','time_punches_staff_write'))
  union all select 6, 'only the owner can read the audit history',
         (select array_agg(policyname::text) from pg_policies where schemaname='public' and tablename='audit_logs') = array['audit_owner_read']
  union all select 7, 'the employee history no longer copies private values',
         (select prosrc like '%''ssn_full''%' from pg_proc where pronamespace='public'::regnamespace and proname='log_employees_change')
  union all select 8, 'every books policy is owner-only',
         not exists (select 1 from pg_policies where schemaname='public' and tablename like 'gl\_%'
           and coalesce(qual,'')||coalesce(with_check,'') like '%is_admin()%')
  union all select 9, 'visitors cannot touch any books table',
         not exists (select 1 from pg_class c where c.relnamespace='public'::regnamespace and c.relkind in ('r','p','v')
           and c.relname like 'gl\_%' and has_table_privilege('anon',c.oid,'select,insert,update,delete,truncate'))
  union all select 10, 'visitors cannot call any books function',
         not exists (select 1 from pg_proc p where p.pronamespace='public'::regnamespace
           and p.proname like 'gl\_%' and has_function_privilege('anon',p.oid,'execute'))
  union all select 11, 'posting, approving, reversing and closing check for the owner',
         (select count(*) from pg_proc where pronamespace='public'::regnamespace and prosrc like '%0392 OWNER GATE%') = 5
  union all select 12, 'typed entries can record a building again',
         (select prosrc like '%20999%' from pg_proc where pronamespace='public'::regnamespace and proname='gl_guard_inventory_manual')
  union all select 13, 'a new login starts switched off',
         (select prosrc like '%, false)%' from pg_proc where pronamespace='public'::regnamespace and proname='handle_new_auth_user')
  union all select 14, 'the server can still do its work',
         has_table_privilege('service_role','public.employees','select')
         and has_function_privilege('service_role',(select oid from pg_proc where pronamespace='public'::regnamespace and proname='gl_submit_journal'),'execute')
) z order by n;
