-- 0378_sage_agent.sql - A2 Sage agent (docs/sage-bridge/SAGE-AUTO-IMPORT-RESEARCH.md)
-- 1. sage_agent_devices: the Windows tray agent on the Sage 50 server; only sha256(token) is stored.
-- 2. sage_agent_jobs: owner-approved batches (the same Sage-format CSV the hub downloads) the agent
--    posts through the Sage 50 SDK, with per-entry results so a retry never posts an entry twice.
-- Additive and idempotent. Service role only. Nothing is deleted.

create table if not exists public.sage_agent_devices (
  id           uuid primary key default gen_random_uuid(),
  label        text not null check (char_length(label) between 1 and 80),
  token_hash   text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  created_by   uuid,
  created_at   timestamptz not null default now(),
  last_seen_at timestamptz,
  last_version text check (last_version is null or char_length(last_version) <= 40),
  last_status  jsonb,
  revoked_at   timestamptz
);

create table if not exists public.sage_agent_jobs (
  id          uuid primary key default gen_random_uuid(),
  kind        text not null check (kind in ('journal', 'receipts')),
  source      text not null check (char_length(source) between 1 and 40),
  label       text not null default '' check (char_length(label) <= 200),
  csv         text not null,
  entries     integer not null default 0,
  status      text not null default 'queued' check (status in ('queued', 'claimed', 'posted', 'partial', 'error', 'cancelled')),
  attempts    integer not null default 0,
  device_id   uuid references public.sage_agent_devices(id),
  claimed_at  timestamptz,
  finished_at timestamptz,
  results     jsonb not null default '[]'::jsonb,
  error       text,
  created_by  uuid,
  created_at  timestamptz not null default now()
);
create index if not exists sage_agent_jobs_status_idx on public.sage_agent_jobs (status, created_at);

alter table public.sage_agent_devices enable row level security;
alter table public.sage_agent_jobs enable row level security;
revoke all on table public.sage_agent_devices, public.sage_agent_jobs from public, anon, authenticated;
grant select, insert, update on table public.sage_agent_devices, public.sage_agent_jobs to service_role;

comment on table public.sage_agent_devices is 'A2 (0378): paired Greenway Sage Agent (Windows tray app on the Sage 50 server). sha256(token) only.';
comment on table public.sage_agent_jobs is 'A2 (0378): owner-approved Sage batches posted by the agent via the Sage 50 SDK; per-entry results prevent double posting.';
