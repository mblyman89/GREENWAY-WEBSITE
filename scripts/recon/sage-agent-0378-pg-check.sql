-- scripts/recon/sage-agent-0378-pg-check.sql  (A2 - migration 0378)
-- ONE transaction, rolled back. Applies 0378 twice (idempotent), then proves the shape.
begin;

\i supabase/migrations/0378_sage_agent.sql
\i supabase/migrations/0378_sage_agent.sql

do $$
declare d uuid; ok boolean := false;
begin
  insert into public.sage_agent_devices (label, token_hash) values ('__0378__', repeat('a', 64)) returning id into d;
  begin
    insert into public.sage_agent_devices (label, token_hash) values ('__0378b__', 'not-a-hash');
  exception when check_violation then ok := true;
  end;
  assert ok, 'token_hash must be sha256 hex';
  insert into public.sage_agent_jobs (kind, source, csv, device_id) values ('journal', 'sales-journal', 'Date,Reference', d);
  ok := false;
  begin
    insert into public.sage_agent_jobs (kind, source, csv) values ('payments', 'x', '');
  exception when check_violation then ok := true;
  end;
  assert ok, 'only journal/receipts jobs';
  assert (select status from public.sage_agent_jobs where device_id = d) = 'queued', 'default queued';
  raise notice 'SAGE AGENT 0378 CHECK PASSED';
end
$$;

select 'SAGE AGENT 0378 CHECK PASSED';

rollback;
