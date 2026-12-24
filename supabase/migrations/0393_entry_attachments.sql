-- 0393_entry_attachments.sql  (GAPS-1 C)
--
-- WHY. An auditor asks for the paper behind a number. QuickBooks and Sage 50
-- keep the receipt with the entry; these books could not.
--
-- WHAT.
--   storage bucket books-attachments   PRIVATE. No storage.objects policy, so
--                                      only the server can store a file or make
--                                      a short-lived link to one. PDF, JPG, PNG
--                                      or HEIC, up to 25 MB.
--   gl_entry_attachments               one row per file, written only after the
--                                      server checked what arrived. A row is
--                                      never deleted and never edited, except
--                                      once: marked removed, with who, when and
--                                      why. The file itself stays.
--
-- journal_id has NO foreign key. This table is KEEP in the factory reset and
-- gl_journals is WIPE, and a discarded draft is deleted while the record of
-- its paper stays.
--
-- SAFE TO RUN TWICE. Changes no existing data. Apply by hand in the SQL editor.
-- Until it is applied the screen says so and saves nothing.

create table if not exists public.gl_entry_attachments (
  id                uuid primary key default gen_random_uuid(),
  journal_id        uuid not null,
  storage_key       text not null unique check (storage_key like 'entries/%'),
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
  constraint gl_entry_attachments_removed_needs_reason check ((removed_at is null) = (removed_reason is null))
);

create index if not exists idx_gl_entry_attachments_journal
  on public.gl_entry_attachments (journal_id, uploaded_at);

create or replace function public.gl_entry_attachments_guard()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'GL_ATTACHMENT_KEPT: attachment % cannot be deleted. Mark it removed, with a reason.', old.id;
  end if;
  -- A deleted staff profile clears its own link; nothing else about the row may move.
  if (to_jsonb(new) - array['uploaded_by', 'removed_by']) = (to_jsonb(old) - array['uploaded_by', 'removed_by'])
     and (new.uploaded_by is null or new.uploaded_by = old.uploaded_by)
     and (new.removed_by is null or new.removed_by = old.removed_by) then
    return new;
  end if;
  if old.removed_at is not null then
    raise exception 'GL_ATTACHMENT_KEPT: attachment % was already removed; its record cannot change.', old.id;
  end if;
  if new.removed_at is null
     or (to_jsonb(new) - array['removed_at', 'removed_by', 'removed_by_name', 'removed_reason'])
        <> (to_jsonb(old) - array['removed_at', 'removed_by', 'removed_by_name', 'removed_reason']) then
    raise exception 'GL_ATTACHMENT_KEPT: attachment % cannot be edited, only marked removed.', old.id;
  end if;
  return new;
end
$$;

revoke all on function public.gl_entry_attachments_guard() from public, anon, authenticated;

drop trigger if exists trg_gl_entry_attachments_guard on public.gl_entry_attachments;
create trigger trg_gl_entry_attachments_guard
  before update or delete on public.gl_entry_attachments
  for each row execute function public.gl_entry_attachments_guard();

alter table public.gl_entry_attachments enable row level security;
revoke all on table public.gl_entry_attachments from public, anon, authenticated, service_role;
grant select, insert on table public.gl_entry_attachments to service_role;
grant update (removed_at, removed_by, removed_by_name, removed_reason) on table public.gl_entry_attachments to service_role;

insert into storage.buckets (id, name, public)
values ('books-attachments', 'books-attachments', false)
on conflict (id) do nothing;

do $m$
begin
  if exists (select 1 from information_schema.columns where table_schema = 'storage' and table_name = 'buckets' and column_name = 'file_size_limit') then
    execute 'update storage.buckets set file_size_limit = 26214400 where id = ''books-attachments''';
  end if;
  if exists (select 1 from information_schema.columns where table_schema = 'storage' and table_name = 'buckets' and column_name = 'allowed_mime_types') then
    execute 'update storage.buckets set allowed_mime_types = array[''application/pdf'', ''image/jpeg'', ''image/png'', ''image/heic''] where id = ''books-attachments''';
  end if;
end
$m$;
