-- =============================================================================
-- 0394  WRITE LOCKS (GW-072, GW-073, GW-087, GW-088, GW-089, GW-123, GW-126)
--
-- "It is what will protect me from the government."  - Michael
--
-- Paste ALL of this into Supabase > SQL Editor and press Run. Safe to run twice.
-- Run 0393 first.
--
-- It changes WHO may write and read. It does not change or delete any business
-- data. The website, the registers and the back office keep working: they save
-- through the server key, which keeps every right except emptying the ledger.
--
-- The last statement prints a proof list. Every row should say  ok = true.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. GW-072. 122 tables could be changed directly by any signed-in staff login,
--    past every check and past the history. Staff may still read them.
-- -----------------------------------------------------------------------------
do $p$
declare r record;
begin
  for r in select tablename, policyname from pg_policies
            where schemaname = 'public' and cmd = 'ALL'
              and qual in ('is_staff()', 'public.is_staff()') loop
    execute format('drop policy %I on public.%I', r.policyname, r.tablename);
    if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = r.tablename
                     and cmd = 'SELECT' and qual in ('is_staff()', 'public.is_staff()')) then
      execute format('drop policy if exists %I on public.%I', left(r.policyname, 57) || '_read', r.tablename);
      execute format('create policy %I on public.%I for select using (public.is_staff())',
                     left(r.policyname, 57) || '_read', r.tablename);
    end if;
  end loop;
end
$p$;

-- The website saves loyalty sign-ups through the server, never as a visitor.
drop policy if exists loyalty_signups_public_insert on public.loyalty_signups;

revoke insert, update, delete, truncate on all tables in schema public from public, anon, authenticated;
alter default privileges in schema public revoke insert, update, delete, truncate on tables from anon, authenticated;

-- The four tables the owner's own screens save to with his login. Their own
-- rules already say owner only.
grant insert, update, delete on public.gl_opening_balances      to authenticated;
grant insert, update         on public.gl_payroll_allocations   to authenticated;
grant insert, update         on public.inventory_audit_sessions to authenticated;
grant insert                 on public.inventory_audit_lines    to authenticated;

-- -----------------------------------------------------------------------------
-- 2. GW-073. An admin login could make itself owner.
-- -----------------------------------------------------------------------------
drop policy if exists staff_admin_write on public.staff_profiles;

create or replace function public.guard_owner_role()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare touches boolean;
begin
  touches := case tg_op
    when 'INSERT' then new.role = 'owner'
    when 'DELETE' then old.role = 'owner'
    else (new.role = 'owner' or old.role = 'owner')
         and (new.role is distinct from old.role or new.active is distinct from old.active
              or new.id is distinct from old.id)
  end;
  if touches and auth.uid() is not null and not public.is_owner() then
    raise exception 'STAFF_OWNER_ROLE: only the owner can give, take away or switch off the owner role'
      using errcode = 'insufficient_privilege';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end
$$;
revoke all on function public.guard_owner_role() from public, anon, authenticated;
drop trigger if exists trg_guard_owner_role on public.staff_profiles;
create trigger trg_guard_owner_role before insert or update or delete on public.staff_profiles
  for each row execute function public.guard_owner_role();

-- -----------------------------------------------------------------------------
-- 3. GW-087. Two tables were open to any login, even one that was switched off.
-- -----------------------------------------------------------------------------
drop policy if exists sick_leave_requests_insert on public.sick_leave_requests;
drop policy if exists sick_leave_requests_select on public.sick_leave_requests;
create policy sick_leave_requests_select on public.sick_leave_requests for select using (public.is_manager());
drop policy if exists inbound_email_log_read on public.inbound_email_log;
create policy inbound_email_log_read on public.inbound_email_log for select using (public.is_manager());

-- -----------------------------------------------------------------------------
-- 4. GW-126. Customer, medical, pay-time and Sage records read by fewer people.
-- -----------------------------------------------------------------------------
do $n$
declare r record; who text;
begin
  for r in select tablename, policyname from pg_policies
            where schemaname = 'public' and cmd = 'SELECT' and qual in ('is_staff()', 'public.is_staff()')
              and tablename in ('sage_import_uploads', 'sage_chat_messages',
                'customers', 'orders', 'order_lines', 'loyalty_signups', 'loyalty_accounts', 'loyalty_ledger',
                'loyalty_redemptions', 'customer_returns', 'patient_authorizations', 'medical_exempt_sales',
                'newsletter_sends', 'newsletter_email_events', 'time_punches') loop
    who := case when r.tablename like 'sage\_%' then 'is_owner' else 'is_manager' end;
    execute format('alter policy %I on public.%I using (public.%I())', r.policyname, r.tablename, who);
  end loop;
end
$n$;

-- -----------------------------------------------------------------------------
-- 5. GW-123. The same mistake on the file folders: any staff login could replace
--    or delete lab results, invoices and Sage exports. Uploads go through links
--    the server signs, so nobody needs this.
-- -----------------------------------------------------------------------------
do $s$
declare r record; who text;
begin
  for r in select policyname from pg_policies
            where schemaname = 'storage' and tablename = 'objects' and cmd = 'ALL'
              and qual like '%is_staff()%' loop
    execute format('drop policy %I on storage.objects', r.policyname);
  end loop;
  for r in select policyname, qual from pg_policies
            where schemaname = 'storage' and tablename = 'objects' and cmd = 'SELECT'
              and policyname in ('sage_imports_staff_read', 'medforms_bucket_staff_read', 'pos_raw_staff_read') loop
    who := case when r.policyname = 'sage_imports_staff_read' then 'is_owner' else 'is_manager' end;
    execute format('alter policy %I on storage.objects using (bucket_id = %L and public.%I())', r.policyname,
      case r.policyname when 'sage_imports_staff_read' then 'sage-imports'
                        when 'medforms_bucket_staff_read' then 'medical-forms' else 'pos-raw' end, who);
  end loop;
end
$s$;

-- -----------------------------------------------------------------------------
-- 6. GW-088. A line could be moved OUT of a posted entry: only the entry it was
--    moving to was checked. Now both are.
-- -----------------------------------------------------------------------------
create or replace function public.gl_guard_posted_lines()
returns trigger
language plpgsql
as $$
declare v_bad uuid;
begin
  -- 0209: during a factory reset the lines go with their journals.
  if tg_op = 'DELETE' and public.gl_factory_reset_active() then
    return old;
  end if;

  select id into v_bad from public.gl_journals
   where status in ('posted', 'reversed')
     and id in (case when tg_op <> 'INSERT' then old.journal_id end,
                case when tg_op <> 'DELETE' then new.journal_id end)
   limit 1;
  if v_bad is not null then
    raise exception 'GL_IMMUTABLE: journal % is posted; its lines cannot be added, changed or removed. Reverse and repost (ASC 250).', v_bad
      using errcode = 'raise_exception';
  end if;

  return case when tg_op = 'DELETE' then old else new end;
end
$$;

-- -----------------------------------------------------------------------------
-- 7. GW-089. Every field of a posted entry is fixed for good, and nobody
--    can empty the ledger or the history in one stroke.
-- -----------------------------------------------------------------------------
create or replace function public.gl_guard_posted_journal()
returns trigger
language plpgsql
as $$
declare v_free text[] := array['status', 'reversed_by_journal_id', 'updated_at'];
begin
  if tg_op = 'DELETE' then
    -- 0209: the factory reset may discard rehearsal books. Nothing else may.
    if public.gl_factory_reset_active() then
      return old;
    end if;
    if old.status in ('posted','reversed') then
      raise exception 'GL_IMMUTABLE: journal % is posted and cannot be deleted. Reverse it instead (ASC 250).', old.id
        using errcode = 'raise_exception';
    end if;
    return old;
  end if;

  if old.status in ('posted','reversed') then
    -- Everything is fixed except the link to the entry that reverses it. Written
    -- as "all but these three", so a column added later is protected too.
    if (to_jsonb(new) - v_free) is distinct from (to_jsonb(old) - v_free)
    or (new.status not in ('posted','reversed'))
    or (old.status = 'reversed' and new.status <> 'reversed')
    then
      raise exception 'GL_IMMUTABLE: journal % is posted; posted entries cannot be edited. Reverse and repost (ASC 250).', old.id
        using errcode = 'raise_exception';
    end if;
  end if;

  return new;
end
$$;

create or replace function public.guard_no_truncate()
returns trigger
language plpgsql
as $$
begin
  if public.gl_factory_reset_active() then
    return null;
  end if;
  raise exception 'NO_TRUNCATE: % is a permanent record and cannot be emptied', tg_table_name
    using errcode = 'insufficient_privilege';
end
$$;
revoke all on function public.guard_no_truncate() from public, anon, authenticated;

do $t$
declare t text;
begin
  foreach t in array array['audit_logs','gl_journals','gl_journal_lines','gl_accounts','gl_periods'] loop
    execute format('revoke truncate on public.%I from service_role', t);
    execute format('drop trigger if exists trg_no_truncate on public.%I', t);
    execute format('create trigger trg_no_truncate before truncate on public.%I for each statement execute function public.guard_no_truncate()', t);
  end loop;
end
$t$;

-- -----------------------------------------------------------------------------
-- PROOF. Every row should say ok = true.
-- -----------------------------------------------------------------------------
select n, what, ok from (
  select 1 as n, 'no staff login can change a table through a staff-wide rule' as what,
         not exists (select 1 from pg_policies where schemaname = 'public' and cmd <> 'SELECT'
                       and coalesce(qual,'') || coalesce(with_check,'') like '%is_staff()%'
                       and tablename <> 'handbook_acknowledgments') as ok
  union all select 2, 'logins can write to four owner tables and nothing else',
         (select coalesce(string_agg(c.relname::text, ',' order by c.relname::text), '') from pg_class c
           where c.relnamespace = 'public'::regnamespace and c.relkind in ('r','p','v','m','f')
             and (has_table_privilege('authenticated', c.oid, 'insert,update,delete,truncate')
                  or has_any_column_privilege('authenticated', c.oid, 'insert,update')))
           = 'gl_opening_balances,gl_payroll_allocations,inventory_audit_lines,inventory_audit_sessions'
  union all select 3, 'visitors can write to nothing',
         not exists (select 1 from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r','p','v','m','f')
             and (has_table_privilege('anon', c.oid, 'insert,update,delete,truncate')
                  or has_any_column_privilege('anon', c.oid, 'insert,update')))
  union all select 4, 'only the owner can hand out the owner role',
         exists (select 1 from pg_trigger where tgrelid = 'public.staff_profiles'::regclass and tgname = 'trg_guard_owner_role')
         and not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'staff_profiles' and cmd <> 'SELECT')
  union all select 5, 'no table is open to every login',
         not exists (select 1 from pg_policies where schemaname = 'public'
                       and coalesce(qual,'') || coalesce(with_check,'') like '%auth.role()%authenticated%')
  union all select 6, 'customer, medical and Sage records are closed to the floor staff',
         not exists (select 1 from pg_policies where schemaname = 'public' and qual like '%is_staff()%'
                       and tablename in ('sage_import_uploads','sage_chat_messages','customers','orders','patient_authorizations','medical_exempt_sales','time_punches'))
  union all select 7, 'no staff login can replace or delete a stored file',
         not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and cmd <> 'SELECT'
                       and coalesce(qual,'') || coalesce(with_check,'') like '%is_staff()%')
  union all select 8, 'a line cannot leave a posted entry',
         (select prosrc like '%old.journal_id end%new.journal_id end%' from pg_proc
           where pronamespace = 'public'::regnamespace and proname = 'gl_guard_posted_lines')
  union all select 9, 'the reference on a posted entry cannot change',
         (select prosrc like '%to_jsonb(new) - v_free%' from pg_proc
           where pronamespace = 'public'::regnamespace and proname = 'gl_guard_posted_journal')
  union all select 10, 'the ledger and the history cannot be emptied',
         (select count(*) from pg_trigger where tgname = 'trg_no_truncate') = 5
         and not has_table_privilege('service_role', 'public.gl_journals', 'truncate')
         and not has_table_privilege('service_role', 'public.audit_logs', 'truncate')
  union all select 11, 'the server can still do its work',
         has_table_privilege('service_role', 'public.orders', 'insert')
         and has_table_privilege('service_role', 'public.gl_journals', 'insert')
         and has_table_privilege('service_role', 'public.staff_profiles', 'update')
) z order by n;
