-- scripts/recon/sales-competitions-0374-pg-check.sql  (COMP C1 - migration 0374)
-- ONE transaction, rolled back. "COMP 0374 CHECK PASSED" then ROLLBACK = all clear.
begin;

create or replace function pg_temp.must_fail(sql text, expect text) returns void
language plpgsql as $$
begin
  begin
    execute sql;
  exception when others then
    if position(expect in sqlerrm) = 0 and sqlstate <> expect then
      raise exception 'probe raised the WRONG error. expected %, got [%] %  -- %', expect, sqlstate, sqlerrm, sql;
    end if;
    return;
  end;
  raise exception 'probe was ACCEPTED but must be refused (expected %): %', expect, sql;
end $$;

do $$
declare n int;
begin
  select count(*) into n from pg_class where relname = 'sales_competitions' and relkind = 'r' and relrowsecurity;
  assert n = 1, 'sales_competitions with RLS on';
  assert not has_table_privilege('anon', 'public.sales_competitions', 'select'), 'anon cannot read';
  assert not has_table_privilege('authenticated', 'public.sales_competitions', 'select'), 'authenticated cannot read';
  assert has_table_privilege('service_role', 'public.sales_competitions', 'select'), 'service_role reads';
  assert has_table_privilege('service_role', 'public.sales_competitions', 'insert'), 'service_role adds';
  assert has_table_privilege('service_role', 'public.sales_competitions', 'update'), 'service_role edits';
  assert not has_table_privilege('service_role', 'public.sales_competitions', 'delete'), 'archive, never delete';

  insert into public.sales_competitions (name, starts_on, ends_on) values ('ok', '2026-12-01', '2026-12-14');
  perform pg_temp.must_fail($q$insert into public.sales_competitions (name, starts_on, ends_on) values ('  ', '2026-12-01', '2026-12-02')$q$, 'sales_competitions_name_chk');
  perform pg_temp.must_fail($q$insert into public.sales_competitions (name, starts_on, ends_on) values ('x', '2026-12-05', '2026-12-01')$q$, 'sales_competitions_dates_chk');
  perform pg_temp.must_fail($q$insert into public.sales_competitions (name, starts_on, ends_on, metric) values ('x', '2026-12-01', '2026-12-02', 'margin')$q$, 'sales_competitions_metric_chk');
  perform pg_temp.must_fail($q$insert into public.sales_competitions (name, starts_on, ends_on, format) values ('x', '2026-12-01', '2026-12-02', 'goal')$q$, 'sales_competitions_goal_chk');
  perform pg_temp.must_fail($q$insert into public.sales_competitions (name, starts_on, ends_on, status) values ('x', '2026-12-01', '2026-12-02', 'finalized')$q$, 'sales_competitions_final_chk');
  perform pg_temp.must_fail($q$insert into public.sales_competitions (name, starts_on, ends_on, rules) values ('x', '2026-12-01', '2026-12-02', '[]')$q$, 'sales_competitions_rules_chk');
end $$;

select 'COMP 0374 CHECK PASSED';
rollback;
