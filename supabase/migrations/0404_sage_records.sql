-- 0404_sage_records.sql   (bible 15 I-02: the owner's Sage data, in the database)
--
-- The 20 Sage reports the owner uploaded sit as files in a private bucket. This
-- gives every line of them a row, so the opening balances, vendor bills and
-- year-to-date figures can be checked against Sage with a query.
--
-- RUNNING THIS FILE LOADS NOTHING. It makes the place and the one door in.
-- Owner reads. The site (service role) writes only through the function, which
-- replaces one report's lines in a single transaction. Social Security numbers
-- are refused by the table itself.
--
-- Idempotent. Additive: changes no existing row.

create table if not exists public.sage_records (
  upload_id     uuid not null,
  line_no       integer not null check (line_no > 0),
  report_kind   text not null,
  is_total      boolean not null default false,
  record_date   date,
  account_id    text,
  party_id      text,
  party_name    text,
  reference     text,
  description   text,
  amount_cents  bigint,
  raw           jsonb not null,
  primary key (upload_id, line_no),
  constraint sage_records_no_ssn_chk check (raw::text !~ '[^0-9-][0-9]{3}-[0-9]{2}-[0-9]{4}[^0-9-]')
);
create index if not exists idx_sage_records_account on public.sage_records (account_id, record_date) where account_id is not null;
create index if not exists idx_sage_records_party on public.sage_records (party_id, record_date) where party_id is not null;

alter table public.sage_import_uploads
  add column if not exists records_loaded_at timestamptz,
  add column if not exists records_count integer,
  add column if not exists records_tie_ok boolean,
  add column if not exists records_note text;

alter table public.sage_records enable row level security;
revoke all on table public.sage_records from public, anon, authenticated, service_role;
grant select on table public.sage_records to authenticated, service_role;
drop policy if exists sage_records_owner_read on public.sage_records;
create policy sage_records_owner_read on public.sage_records for select to authenticated using (public.is_owner());

comment on table public.sage_records is
  '0404: every line of the Sage 50 reports the owner uploaded. A copy to check against, never the books. Owner only. No Social Security numbers.';

create or replace function public.sage_records_replace(p_upload uuid, p_rows jsonb, p_tie_ok boolean, p_note text)
returns integer language plpgsql security definer set search_path = public as $$
declare v_kind text; v_n integer; v_want integer;
begin
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' then
    raise exception 'SAGE_ROWS_BAD: the lines did not arrive as a list. Nothing was changed.' using errcode = 'raise_exception';
  end if;
  select report_kind into v_kind from public.sage_import_uploads where id = p_upload for update;
  if not found then
    raise exception 'SAGE_UPLOAD_MISSING: that upload is no longer here. Nothing was changed.' using errcode = 'raise_exception';
  end if;
  v_want := jsonb_array_length(p_rows);

  delete from public.sage_records where upload_id = p_upload;
  insert into public.sage_records (upload_id, line_no, report_kind, is_total, record_date, account_id, party_id, party_name, reference, description, amount_cents, raw)
  select p_upload, r.line_no, v_kind, coalesce(r.is_total, false), r.record_date, r.account_id, r.party_id, r.party_name, r.reference, r.description, r.amount_cents, r.raw
    from jsonb_to_recordset(p_rows) as r(line_no integer, is_total boolean, record_date date, account_id text, party_id text, party_name text, reference text, description text, amount_cents bigint, raw jsonb);
  get diagnostics v_n = row_count;
  if v_n <> v_want then
    raise exception 'SAGE_ROWS_SHORT: % of % lines were kept, so none were. Nothing was changed.', v_n, v_want using errcode = 'raise_exception';
  end if;

  update public.sage_import_uploads
     set records_loaded_at = now(), records_count = v_n, records_tie_ok = p_tie_ok, records_note = left(p_note, 400)
   where id = p_upload;
  return v_n;
end $$;

-- Deleting an upload takes its lines with it.
create or replace function public.sage_records_follow_upload()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  delete from public.sage_records where upload_id = old.id;
  return old;
end $$;
drop trigger if exists trg_sage_records_follow_upload on public.sage_import_uploads;
create trigger trg_sage_records_follow_upload after delete on public.sage_import_uploads
  for each row execute function public.sage_records_follow_upload();

revoke all on function public.sage_records_follow_upload() from public, anon, authenticated;
revoke all on function public.sage_records_replace(uuid, jsonb, boolean, text) from public, anon, authenticated, service_role;
grant execute on function public.sage_records_replace(uuid, jsonb, boolean, text) to service_role;

select 'the table is there' as check_name, to_regclass('public.sage_records') is not null as ok
union all select 'row security is on', (select relrowsecurity from pg_class where oid = 'public.sage_records'::regclass)
union all select 'no upload was touched', not exists (select 1 from public.sage_import_uploads where records_loaded_at is not null) or exists (select 1 from public.sage_records)
union all select 'only the site can load', not has_function_privilege('anon', 'public.sage_records_replace(uuid,jsonb,boolean,text)', 'execute') and not has_function_privilege('authenticated', 'public.sage_records_replace(uuid,jsonb,boolean,text)', 'execute');
