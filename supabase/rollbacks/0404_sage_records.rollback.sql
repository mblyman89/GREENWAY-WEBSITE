-- Rollback 0404. The uploaded files themselves stay in the private bucket.
drop trigger if exists trg_sage_records_follow_upload on public.sage_import_uploads;
drop function if exists public.sage_records_follow_upload();
drop function if exists public.sage_records_replace(uuid, jsonb, boolean, text);
drop table if exists public.sage_records;
alter table public.sage_import_uploads
  drop column if exists records_loaded_at, drop column if exists records_count,
  drop column if exists records_tie_ok, drop column if exists records_note;
