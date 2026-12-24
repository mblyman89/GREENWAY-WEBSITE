-- scripts/recon/entry-attachments-0393-pg-check.sql  (GAPS-1 C - migration 0393)
--
-- Behavioural check against a real Postgres 15 with every migration applied.
-- One transaction, rolled back.
begin;
\i supabase/migrations/0393_entry_attachments.sql
\i supabase/migrations/0393_entry_attachments.sql

insert into auth.users (id, email) values ('00000000-0000-4000-8000-0000000c0393', 'owner-0393@example.com');

create function pg_temp.refused(p_sql text, p_like text) returns void language plpgsql as $f$
begin
  begin
    execute p_sql;
  exception when others then
    assert sqlerrm like p_like, format('expected %s, got %s', p_like, sqlerrm);
    return;
  end;
  raise exception 'expected % but it was allowed: %', p_like, p_sql;
end $f$;

-- who may touch it
do $c$
declare r text;
begin
  foreach r in array array['anon', 'authenticated'] loop
    assert not has_table_privilege(r, 'public.gl_entry_attachments', 'select'), r || ' must not read attachments';
    assert not has_table_privilege(r, 'public.gl_entry_attachments', 'insert'), r || ' must not add attachments';
    assert not has_any_column_privilege(r, 'public.gl_entry_attachments', 'update'), r || ' must not change attachments';
  end loop;
  assert has_table_privilege('service_role', 'public.gl_entry_attachments', 'select, insert'), 'the server can';
  assert not has_table_privilege('service_role', 'public.gl_entry_attachments', 'delete'), 'nobody deletes';
  assert not has_column_privilege('service_role', 'public.gl_entry_attachments', 'storage_key', 'update'), 'the file cannot be swapped';
  assert (select relrowsecurity from pg_class where oid = 'public.gl_entry_attachments'::regclass), 'row security on';
  assert (select not public from storage.buckets where id = 'books-attachments'), 'the bucket is private';
end $c$;

-- as the server
set local role service_role;
insert into public.gl_entry_attachments (id, journal_id, storage_key, filename, mime, size_bytes, uploaded_by)
values ('00000000-0000-4000-8000-0000000c0001', gen_random_uuid(), 'entries/a/1.pdf', 'rent.pdf', 'application/pdf', 26214400, '00000000-0000-4000-8000-0000000c0393');
select pg_temp.refused($q$insert into public.gl_entry_attachments (journal_id, storage_key, filename, mime, size_bytes) values (gen_random_uuid(), 'entries/a/1.pdf', 'x', 'application/pdf', 1)$q$, '%duplicate key%');
select pg_temp.refused($q$insert into public.gl_entry_attachments (journal_id, storage_key, filename, mime, size_bytes) values (gen_random_uuid(), 'entries/a/2.pdf', 'x', 'application/pdf', 26214401)$q$, '%check constraint%');
select pg_temp.refused($q$insert into public.gl_entry_attachments (journal_id, storage_key, filename, mime, size_bytes) values (gen_random_uuid(), 'entries/a/3.htm', 'x', 'text/html', 1)$q$, '%check constraint%');
select pg_temp.refused($q$update public.gl_entry_attachments set filename = 'other.pdf'$q$, '%permission denied%');
select pg_temp.refused($q$delete from public.gl_entry_attachments$q$, '%permission denied%');
select pg_temp.refused($q$update public.gl_entry_attachments set removed_at = now()$q$, '%removed_needs_reason%');
update public.gl_entry_attachments set removed_at = now(), removed_by = '00000000-0000-4000-8000-0000000c0393', removed_by_name = 'Owner', removed_reason = 'wrong vendor';
select pg_temp.refused($q$update public.gl_entry_attachments set removed_at = null, removed_reason = null$q$, 'GL_ATTACHMENT_KEPT:%');
select pg_temp.refused($q$update public.gl_entry_attachments set removed_reason = 'another story'$q$, 'GL_ATTACHMENT_KEPT:%');
reset role;

-- even the database owner cannot rewrite it, and a staff profile can still be deleted
select pg_temp.refused($q$delete from public.gl_entry_attachments$q$, 'GL_ATTACHMENT_KEPT:%');
select pg_temp.refused($q$update public.gl_entry_attachments set size_bytes = 5$q$, 'GL_ATTACHMENT_KEPT:%');
delete from public.staff_profiles where id = '00000000-0000-4000-8000-0000000c0393';
do $c$
begin
  assert (select uploaded_by is null and removed_by is null and removed_by_name = 'Owner' and removed_reason = 'wrong vendor' from public.gl_entry_attachments), 'the record outlives the person';
end $c$;

select 'ENTRY ATTACHMENTS 0393 CHECK PASSED' as result;
rollback;
