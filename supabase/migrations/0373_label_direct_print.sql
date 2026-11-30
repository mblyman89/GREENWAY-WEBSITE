-- 0373_label_direct_print.sql - D289
-- Owner: "is it possible to have the back office set the settings for the size? I dont like that I have
-- to change the size inside "print for system dialog" page ... I want to use the pi for this."
--
-- Direct printing to the Brother QL-1110NWBC through the shop Raspberry Pi. The back office renders each
-- label to the Brothers own raster language (size, length, cut mode, quality are inside every job), queues
-- it here, and the Pi agent (pi-agent/greenway_label_printer.py) polls /api/label-printer, pipes the bytes
-- to the printer on TCP port 9100, then confirms. Mirrors the receipt printer queue (0047).
--
-- Two objects:
--   1. label_printer_settings: singleton (id = 1). Pi poll token, the Brothers IP the Pi prints to,
--      heartbeat, and the last status the Pi read from the printer (what roll is loaded, errors).
--   2. label_print_jobs: the queue. `payload` is the job (base64 control bytes + raster blobs, built and
--      checked by src/lib/printing/brother-raster-core.ts). Raster only, no customer data.
--
-- Idempotent: safe to re-run. RLS on, the Pi route uses the service role.

do $$
begin
  if not exists (select 1 from pg_type where typname = 'label_job_status') then
    create type public.label_job_status as enum ('queued', 'printing', 'printed', 'failed', 'cancelled');
  end if;
end$$;

create table if not exists public.label_printer_settings (
  id                smallint primary key default 1,
  poll_token        text,
  printer_host      text,
  printer_port      integer not null default 9100,
  last_poll_at      timestamptz,
  last_status       jsonb,
  agent_version     text,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  constraint label_printer_settings_singleton check (id = 1),
  constraint label_printer_settings_port check (printer_port between 1 and 65535)
);

insert into public.label_printer_settings (id) values (1) on conflict (id) do nothing;

create table if not exists public.label_print_jobs (
  id            uuid primary key default gen_random_uuid(),
  title         text not null default 'Labels',
  media_key     text not null,
  labels        integer not null default 1,
  summary       text,
  payload       jsonb not null,
  status        public.label_job_status not null default 'queued',
  job_token     text,
  attempts      smallint not null default 0,
  error_note    text,
  queued_by     uuid,
  queued_at     timestamptz not null default now(),
  claimed_at    timestamptz,
  printed_at    timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint label_print_jobs_labels check (labels between 1 and 1000)
);

create index if not exists label_print_jobs_status_idx on public.label_print_jobs (status, queued_at);
create unique index if not exists label_print_jobs_token_idx on public.label_print_jobs (job_token) where job_token is not null;

drop trigger if exists set_updated_at_label_printer_settings on public.label_printer_settings;
create trigger set_updated_at_label_printer_settings
  before update on public.label_printer_settings
  for each row execute function public.set_updated_at();

drop trigger if exists set_updated_at_label_print_jobs on public.label_print_jobs;
create trigger set_updated_at_label_print_jobs
  before update on public.label_print_jobs
  for each row execute function public.set_updated_at();

alter table public.label_printer_settings enable row level security;
alter table public.label_print_jobs       enable row level security;

drop policy if exists label_printer_settings_read on public.label_printer_settings;
create policy label_printer_settings_read on public.label_printer_settings for select using (public.is_staff());

drop policy if exists label_printer_settings_write on public.label_printer_settings;
create policy label_printer_settings_write on public.label_printer_settings for all
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists label_print_jobs_read on public.label_print_jobs;
create policy label_print_jobs_read on public.label_print_jobs for select using (public.is_staff());

drop policy if exists label_print_jobs_write on public.label_print_jobs;
create policy label_print_jobs_write on public.label_print_jobs for all
  using (public.is_staff()) with check (public.is_staff());

-- The server uses the service role (R-RET: every table created after 0330 grants it).
grant select, insert, update, delete on table public.label_printer_settings to service_role;
grant select, insert, update, delete on table public.label_print_jobs to service_role;
