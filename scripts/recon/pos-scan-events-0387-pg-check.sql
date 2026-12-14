-- scripts/recon/pos-scan-events-0387-pg-check.sql  (register-scan-fixes A - migration 0387)
-- ONE transaction, rolled back. Applies 0387 twice (idempotent), then proves the
-- shape, the grants (rule 15) and the retention function (rule 18).
begin;

\i supabase/migrations/0387_pos_scan_events.sql
\i supabase/migrations/0387_pos_scan_events.sql

do $$
declare ok boolean := false; n int;
begin
  -- grants: service_role reads + adds, never edits or deletes; browsers get nothing
  assert has_table_privilege('service_role', 'public.pos_scan_events', 'SELECT'), 'service_role reads scans';
  assert has_table_privilege('service_role', 'public.pos_scan_events', 'INSERT'), 'service_role adds scans';
  assert not has_table_privilege('service_role', 'public.pos_scan_events', 'UPDATE'), 'scans are never changed';
  assert not has_table_privilege('service_role', 'public.pos_scan_events', 'DELETE'), 'scans are never deleted directly';
  assert not has_table_privilege('anon', 'public.pos_scan_events', 'SELECT'), 'anon cannot read scans';
  assert not has_table_privilege('authenticated', 'public.pos_scan_events', 'SELECT'), 'authenticated cannot read scans';
  assert not has_table_privilege('authenticated', 'public.pos_scan_events', 'INSERT'), 'authenticated cannot add scans';
  assert has_function_privilege('service_role', 'public.pos_scan_events_prune(int)', 'EXECUTE'), 'service_role runs the prune';
  assert not has_function_privilege('anon', 'public.pos_scan_events_prune(int)', 'EXECUTE'), 'anon cannot prune';
  assert not has_function_privilege('authenticated', 'public.pos_scan_events_prune(int)', 'EXECUTE'), 'authenticated cannot prune';

  -- shape
  insert into public.pos_scan_events (client_event_id, scanned_at, screen, source, raw_code, code, result)
    values ('00000000-0000-4000-8000-000000000001', now(), 'sale', 'wedge', 'ABC123', 'abc123', 'not_found');
  begin
    insert into public.pos_scan_events (client_event_id, scanned_at, screen, source, raw_code, code, result)
      values ('00000000-0000-4000-8000-000000000001', now(), 'sale', 'wedge', 'ABC123', 'abc123', 'not_found');
  exception when unique_violation then ok := true;
  end;
  assert ok, 'a retried event is refused by client_event_id (23505 = already stored)';
  ok := false;
  begin
    insert into public.pos_scan_events (client_event_id, scanned_at, screen, source, raw_code, code, result)
      values (gen_random_uuid(), now(), 'sale', 'wedge', 'x1234', 'x1234', 'guess');
  exception when check_violation then ok := true;
  end;
  assert ok, 'result must be a known value';
  ok := false;
  begin
    insert into public.pos_scan_events (client_event_id, scanned_at, screen, source, raw_code, code, result)
      values (gen_random_uuid(), now(), 'sale', 'wedge', repeat('9', 201), 'x1234', 'added');
  exception when check_violation then ok := true;
  end;
  assert ok, 'raw code is capped at 200 characters';

  -- retention: old rows go, recent rows stay, never fewer than 90 days kept
  insert into public.pos_scan_events (client_event_id, scanned_at, screen, source, raw_code, code, result)
    values (gen_random_uuid(), now() - interval '200 days', 'sale', 'wedge', 'old1234', 'old1234', 'added'),
           (gen_random_uuid(), now() - interval '60 days', 'sale', 'wedge', 'mid1234', 'mid1234', 'added');
  n := public.pos_scan_events_prune(30);
  assert n = 1, 'keep_days below 90 is raised to 90: only the 200-day row goes (got ' || n || ')';
  assert (select count(*) from public.pos_scan_events where code = 'mid1234') = 1, 'the 60-day row stays (30 was raised to 90)';
  n := public.pos_scan_events_prune();
  assert n = 0, 'default 180 days: nothing else to prune';
  raise notice 'POS SCAN EVENTS 0387 CHECK PASSED';
end
$$;

select 'POS SCAN EVENTS 0387 CHECK PASSED';

rollback;
