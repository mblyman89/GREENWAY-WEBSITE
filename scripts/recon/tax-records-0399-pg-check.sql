-- scripts/recon/tax-records-0399-pg-check.sql  (TAX-1 - migration 0399)
-- Behavioural check with every migration applied. One transaction, rolled back.
begin;
\i supabase/migrations/0399_tax_records.sql
\i supabase/migrations/0399_tax_records.sql

insert into auth.users (id, email) values ('00000000-0000-4000-8000-0000000c0399', 'owner-0399@example.com');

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

do $c$
declare r text; t text;
begin
  foreach t in array array['public.tax_record_files', 'public.tax_record_figures'] loop
    foreach r in array array['anon', 'authenticated'] loop
      assert not has_table_privilege(r, t, 'select') and not has_table_privilege(r, t, 'insert') and not has_any_column_privilege(r, t, 'update'), r || ' must not touch ' || t;
    end loop;
    assert has_table_privilege('service_role', t, 'select') and has_table_privilege('service_role', t, 'insert'), 'the server can';
    assert not has_table_privilege('service_role', t, 'delete'), 'nobody deletes';
    assert (select relrowsecurity from pg_class where oid = t::regclass), 'row security on';
  end loop;
  assert not has_any_column_privilege('service_role', 'public.tax_record_figures', 'update'), 'figures are never edited';
  assert (select not public from storage.buckets where id = 'tax-records'), 'the bucket is private';
end $c$;

set local role service_role;
insert into public.tax_record_files (tax_year, form, storage_key, filename, mime, size_bytes, uploaded_by) values (2021, 'f1120s', 'returns/2021/1.pdf', 'a.pdf', 'application/pdf', 10, '00000000-0000-4000-8000-0000000c0399');
insert into public.tax_record_figures (tax_year, form, figures, saved_by) values (2021, 'f1120s', '{"receipts": 1}', '00000000-0000-4000-8000-0000000c0399');
insert into public.tax_record_figures (tax_year, form, figures) values (2021, 'f1120s', '{"receipts": 2}');
select pg_temp.refused($q$insert into public.tax_record_files (tax_year, form, storage_key, filename, mime, size_bytes) values (1999, 'f1120s', 'returns/1.pdf', 'a', 'application/pdf', 1)$q$, '%check constraint%');
select pg_temp.refused($q$insert into public.tax_record_files (tax_year, form, storage_key, filename, mime, size_bytes) values (2021, 'zzz', 'returns/2.pdf', 'a', 'application/pdf', 1)$q$, '%check constraint%');
select pg_temp.refused($q$insert into public.tax_record_figures (tax_year, form, figures) values (2021, 'f940', '{}')$q$, '%check constraint%');
select pg_temp.refused($q$update public.tax_record_files set tax_year = 2020$q$, '%permission denied%');
select pg_temp.refused($q$update public.tax_record_figures set figures = '{}'$q$, '%permission denied%');
select pg_temp.refused($q$delete from public.tax_record_figures$q$, '%permission denied%');
select pg_temp.refused($q$update public.tax_record_files set removed_at = now()$q$, '%removed_needs_reason%');
update public.tax_record_files set removed_at = now(), removed_by = '00000000-0000-4000-8000-0000000c0399', removed_by_name = 'Owner', removed_reason = 'wrong year';
select pg_temp.refused($q$update public.tax_record_files set removed_at = null, removed_reason = null$q$, 'TAX_RECORD_KEPT:%');
reset role;

select pg_temp.refused($q$delete from public.tax_record_files$q$, 'TAX_RECORD_KEPT:%');
select pg_temp.refused($q$update public.tax_record_figures set figures = '{}'$q$, 'TAX_RECORD_KEPT:%');
delete from public.staff_profiles where id = '00000000-0000-4000-8000-0000000c0399';
do $c$
begin
  assert (select uploaded_by is null and removed_by is null and removed_by_name = 'Owner' from public.tax_record_files), 'the record outlives the person';
  assert (select (figures ->> 'receipts')::int = 2 from public.tax_record_figures order by saved_seq desc limit 1), 'the newest figures are last';
  assert (select count(*) = 2 from public.tax_record_figures), 'the older figures stay';
end $c$;

select 'TAX RECORDS 0399 CHECK PASSED' as result;
rollback;
