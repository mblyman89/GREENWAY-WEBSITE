-- 0399_tax_records.sql  (TAX-1)
--
-- WHY. The owner wants years of filed returns kept in one private place and
-- used as a yardstick for the new books (2026-12-25).
--
-- WHAT.
--   storage bucket tax-records   PRIVATE. No storage.objects policy, so only the
--                                server can store a file or make a short-lived
--                                link to one. PDF, JPG, PNG or HEIC, up to 25 MB.
--   tax_record_files             one row per file, written only after the server
--                                checked what arrived. Never deleted or edited,
--                                except once: marked removed, with who and why.
--   tax_record_figures           the figures typed from a return. A correction
--                                is a new row; the newest row counts and the
--                                older ones stay.
--
-- SAFE TO RUN TWICE. Changes no existing data. Until it is applied the screen
-- says so and saves nothing.

create table if not exists public.tax_record_files (
  id                uuid primary key default gen_random_uuid(),
  tax_year          integer not null check (tax_year between 2005 and 2100),
  form              text not null check (form in ('f1120s', 'k1', 'w2', 'f1040', 'w3', 'f940', 'f941', 'wa_payroll', 'wa_excise', 'other')),
  quarter           integer check (quarter between 1 and 4),
  storage_key       text not null unique check (storage_key like 'returns/%'),
  filename          text not null check (length(filename) between 1 and 180),
  mime              text not null check (mime in ('application/pdf', 'image/jpeg', 'image/png', 'image/heic')),
  size_bytes        bigint not null check (size_bytes > 0 and size_bytes <= 26214400),
  uploaded_by       uuid references public.staff_profiles (id) on delete set null,
  uploaded_by_name  text,
  uploaded_at       timestamptz not null default now(),
  removed_at        timestamptz,
  removed_by        uuid references public.staff_profiles (id) on delete set null,
  removed_by_name   text,
  removed_reason    text check (removed_reason is null or length(btrim(removed_reason)) between 3 and 300),
  constraint tax_record_files_removed_needs_reason check ((removed_at is null) = (removed_reason is null))
);
create index if not exists idx_tax_record_files_year on public.tax_record_files (tax_year, form);

create table if not exists public.tax_record_figures (
  id             uuid primary key default gen_random_uuid(),
  saved_seq      bigint generated always as identity,
  tax_year       integer not null check (tax_year between 2005 and 2100),
  form           text not null check (form in ('f1120s', 'k1', 'w2', 'f1040')),
  figures        jsonb not null check (jsonb_typeof(figures) = 'object'),
  saved_by       uuid references public.staff_profiles (id) on delete set null,
  saved_by_name  text,
  saved_at       timestamptz not null default now()
);
create index if not exists idx_tax_record_figures_year on public.tax_record_figures (tax_year, form, saved_seq);

create or replace function public.tax_records_guard()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_people constant text[] := array['uploaded_by', 'removed_by', 'saved_by'];
  v_removal constant text[] := array['removed_at', 'removed_by', 'removed_by_name', 'removed_reason'];
  v_new jsonb;
  v_old jsonb;
  k text;
begin
  if tg_op = 'DELETE' then
    raise exception 'TAX_RECORD_KEPT: a tax record cannot be deleted.';
  end if;
  v_new := to_jsonb(new);
  v_old := to_jsonb(old);
  -- A deleted staff profile clears its own link; nothing else about the row may move.
  if (v_new - v_people) = (v_old - v_people) then
    foreach k in array v_people loop
      if v_new ->> k is not null and v_new ->> k is distinct from v_old ->> k then
        raise exception 'TAX_RECORD_KEPT: who did it cannot be changed.';
      end if;
    end loop;
    return new;
  end if;
  if tg_table_name <> 'tax_record_files' then
    raise exception 'TAX_RECORD_KEPT: typed figures cannot be edited. Save them again; the newest counts.';
  end if;
  if v_old ->> 'removed_at' is not null
     or v_new ->> 'removed_at' is null
     or (v_new - v_removal) <> (v_old - v_removal) then
    raise exception 'TAX_RECORD_KEPT: a file cannot be edited, only marked removed once.';
  end if;
  return new;
end
$$;
revoke all on function public.tax_records_guard() from public, anon, authenticated;

drop trigger if exists trg_tax_record_files_guard on public.tax_record_files;
create trigger trg_tax_record_files_guard before update or delete on public.tax_record_files
  for each row execute function public.tax_records_guard();
drop trigger if exists trg_tax_record_figures_guard on public.tax_record_figures;
create trigger trg_tax_record_figures_guard before update or delete on public.tax_record_figures
  for each row execute function public.tax_records_guard();

alter table public.tax_record_files enable row level security;
alter table public.tax_record_figures enable row level security;
revoke all on table public.tax_record_files, public.tax_record_figures from public, anon, authenticated, service_role;
grant select, insert on table public.tax_record_files, public.tax_record_figures to service_role;
grant update (removed_at, removed_by, removed_by_name, removed_reason) on table public.tax_record_files to service_role;
grant usage, select on sequence public.tax_record_figures_saved_seq_seq to service_role;

insert into storage.buckets (id, name, public)
values ('tax-records', 'tax-records', false)
on conflict (id) do nothing;

do $m$
begin
  if exists (select 1 from information_schema.columns where table_schema = 'storage' and table_name = 'buckets' and column_name = 'file_size_limit') then
    execute 'update storage.buckets set file_size_limit = 26214400 where id = ''tax-records''';
  end if;
  if exists (select 1 from information_schema.columns where table_schema = 'storage' and table_name = 'buckets' and column_name = 'allowed_mime_types') then
    execute 'update storage.buckets set allowed_mime_types = array[''application/pdf'', ''image/jpeg'', ''image/png'', ''image/heic''] where id = ''tax-records''';
  end if;
end
$m$;

-- The proof: every row must say ok = true.
select 'the vault is private' as check, coalesce((select not public from storage.buckets where id = 'tax-records'), false) as ok
union all
select 'only the server can read it',
  not has_table_privilege('anon', 'public.tax_record_files', 'select')
  and not has_table_privilege('authenticated', 'public.tax_record_files', 'select')
  and not has_table_privilege('authenticated', 'public.tax_record_figures', 'select')
union all
select 'nothing can be deleted',
  not has_table_privilege('service_role', 'public.tax_record_files', 'delete')
  and not has_table_privilege('service_role', 'public.tax_record_figures', 'delete');
