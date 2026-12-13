-- ============================================================================
-- 0387 - REGISTER SCAN LOG  (register-scan-fixes A)
--
-- WHY. Owner (2026-12-13, verbatim): "logging failed/ all scans so we know when
-- one failed or is not in the system etc". Until now a register scan left no
-- trace: a package that was never received, a duplicate barcode, or a size not
-- on the register simply showed a message on one iPad and was gone. This table
-- keeps one row per scan so Back office -> Inventory -> Register scans can list
-- the failures, the duplicates, and the next step for each.
--
-- SHAPE. Append-only. The register queues each scan on the iPad (offline-safe,
-- never blocks the scan) and POSTs batches to /api/pos/scan-events, which
-- inserts with the device's own client_event_id. A retried batch hits the
-- UNIQUE key (23505) and is treated as already stored (rule 12 pattern).
--
-- GRANTS (rule 15). Service role only: select + insert. UPDATE / DELETE are
-- explicitly revoked from service_role so a default-privilege rule can never
-- make the log editable. RLS on, no policies: no browser role reads it.
--
-- RETENTION (rule 18). Scans are diagnostics, not business records. Rows older
-- than 180 days are pruned by pos_scan_events_prune(), called once a day by the
-- existing platform-health cron. The function refuses to keep fewer than 90
-- days and deletes at most 20,000 rows per call. It is SECURITY DEFINER
-- because service_role deliberately has no DELETE on the table; the definer
-- body can only delete old rows of THIS table, with a pinned search_path, and
-- only service_role may execute it. KEEP on the factory-reset list (rule 19).
--
-- Idempotent: safe to run twice. Nothing existing is changed or deleted.
-- ============================================================================

create table if not exists public.pos_scan_events (
  id              uuid primary key default gen_random_uuid(),
  client_event_id uuid not null,
  scanned_at      timestamptz not null,
  received_at     timestamptz not null default now(),
  device_id       uuid,
  register_id     uuid,
  staff_id        uuid,
  screen          text not null,
  source          text not null,
  raw_code        text not null,
  code            text not null,
  result          text not null,
  reason          text,
  product_key     text,
  variant_id      text,
  product_name    text,
  candidate_count int,
  constraint pos_scan_events_client_event_uniq unique (client_event_id),
  constraint pos_scan_events_screen_chk check (screen in ('sale', 'price_lookup')),
  constraint pos_scan_events_source_chk check (source in ('search_enter', 'wedge')),
  constraint pos_scan_events_result_chk check (result in ('added', 'pick', 'duplicate', 'refused', 'not_found', 'fix_and_sell')),
  constraint pos_scan_events_raw_len_chk check (char_length(raw_code) between 1 and 200),
  constraint pos_scan_events_code_len_chk check (char_length(code) between 1 and 200),
  constraint pos_scan_events_reason_len_chk check (reason is null or char_length(reason) <= 300),
  constraint pos_scan_events_name_len_chk check (product_name is null or char_length(product_name) <= 200),
  constraint pos_scan_events_key_len_chk check (product_key is null or char_length(product_key) <= 200),
  constraint pos_scan_events_variant_len_chk check (variant_id is null or char_length(variant_id) <= 200),
  constraint pos_scan_events_candidates_chk check (candidate_count is null or candidate_count between 0 and 1000)
);

create index if not exists pos_scan_events_result_scanned_idx on public.pos_scan_events (result, scanned_at desc);
create index if not exists pos_scan_events_code_idx on public.pos_scan_events (code);
create index if not exists pos_scan_events_scanned_idx on public.pos_scan_events (scanned_at desc);

alter table public.pos_scan_events enable row level security;
revoke all on table public.pos_scan_events from public, anon, authenticated;
grant select, insert on table public.pos_scan_events to service_role;
revoke update, delete, truncate on table public.pos_scan_events from service_role;

comment on table public.pos_scan_events is
  '0387 (register-scan-fixes A): one row per register scan (added, pick, duplicate, refused, not_found, fix_and_sell). Append-only, service role only. Pruned after 180 days by pos_scan_events_prune (platform-health cron). CONSUMER: /admin/inventory/scans.';

create or replace function public.pos_scan_events_prune(p_keep_days int default 180)
returns int
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_keep int := greatest(coalesce(p_keep_days, 180), 90);
  v_deleted int := 0;
begin
  with doomed as (
    select id from public.pos_scan_events
    where scanned_at < now() - make_interval(days => v_keep)
    order by scanned_at
    limit 20000
  )
  delete from public.pos_scan_events e using doomed d where e.id = d.id;
  get diagnostics v_deleted = row_count;
  return v_deleted;
end;
$$;

revoke execute on function public.pos_scan_events_prune(int) from public, anon, authenticated;
grant execute on function public.pos_scan_events_prune(int) to service_role;

comment on function public.pos_scan_events_prune(int) is
  '0387: deletes register scan rows older than p_keep_days (never fewer than 90), at most 20,000 per call. SECURITY DEFINER because service_role has no DELETE on pos_scan_events. Called daily by /api/cron/platform-health.';

notify pgrst, 'reload schema';
