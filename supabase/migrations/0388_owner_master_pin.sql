-- ============================================================================
-- 0388 - OWNER MASTER PIN
--
-- WHY. Owner (verbatim): "I am the owner and I need my pin to be used in any
-- place that needs a pin. I need to be able to do anything and everything I
-- want to do, using my one master pin that I set. if something needs dual
-- approval, my pin will work, and ideally, I should only have to enter my pin
-- the one time if the system is asking for dual approval."
--
-- WHAT. Three CHECK constraints refused a row where the same employee filled
-- both seats of a two-person step:
--   drawer_sessions_second_not_closer          (0314)
--   supply_runs_two_people                     (0318)
--   deposit_bags_atm_pull_witness_other_person (0347)
-- A CHECK cannot look up who the owner is, so each is replaced by a BEFORE
-- trigger that keeps the exact same rule for everyone EXCEPT the employee row
-- linked (employees.staff_id) to a staff_profiles row whose role = 'owner'.
-- The error code stays 23514 (check_violation) so callers behave as before.
--
-- GRANTS (rule 15). The helper and trigger functions are not callable by any
-- API role: execute revoked from public, anon, authenticated. Pinned
-- search_path. Nothing is deleted; no data changes. KEEP (rule 19).
--
-- Idempotent: safe to run twice.
-- ============================================================================

create or replace function public.employee_is_owner(p_employee_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
      from public.employees e
      join public.staff_profiles s on s.id = e.staff_id
     where e.id = p_employee_id
       and s.role = 'owner'
  );
$$;
revoke all on function public.employee_is_owner(uuid) from public, anon, authenticated;
grant execute on function public.employee_is_owner(uuid) to service_role;

-- 1. Drawer second count: second counter <> closer, unless the owner.
create or replace function public.drawer_sessions_second_not_closer_fn()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_a text;
  v_b text;
begin
  -- Read through jsonb so a later rollback that drops a column never breaks this trigger.
  v_a := to_jsonb(new) ->> 'second_counted_by';
  v_b := to_jsonb(new) ->> 'closed_by';
  if v_a is not null and v_b is not null and v_a = v_b
     and not public.employee_is_owner(v_b::uuid) then
    raise exception 'The second count must be done by a different employee from the closer.'
      using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function public.drawer_sessions_second_not_closer_fn() from public, anon, authenticated;
alter table public.drawer_sessions drop constraint if exists drawer_sessions_second_not_closer;
drop trigger if exists drawer_sessions_second_not_closer_trg on public.drawer_sessions;
create trigger drawer_sessions_second_not_closer_trg
  before insert or update on public.drawer_sessions
  for each row execute function public.drawer_sessions_second_not_closer_fn();

-- 2. Supply runs: taker <> approver, unless the owner.
create or replace function public.supply_runs_two_people_fn()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_a text;
  v_b text;
begin
  -- Read through jsonb so a later rollback that drops a column never breaks this trigger.
  v_a := to_jsonb(new) ->> 'taken_by';
  v_b := to_jsonb(new) ->> 'approved_by';
  if v_a is not null and v_b is not null and v_a = v_b
     and not public.employee_is_owner(v_b::uuid) then
    raise exception 'The person taking the cash cannot approve their own supply run.'
      using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function public.supply_runs_two_people_fn() from public, anon, authenticated;
alter table public.supply_runs drop constraint if exists supply_runs_two_people;
drop trigger if exists supply_runs_two_people_trg on public.supply_runs;
create trigger supply_runs_two_people_trg
  before insert or update on public.supply_runs
  for each row execute function public.supply_runs_two_people_fn();

-- 3. Deposit bag ATM pull: witness <> puller, unless the owner.
create or replace function public.deposit_bags_atm_pull_witness_fn()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_a text;
  v_b text;
begin
  -- Read through jsonb so a later rollback that drops a column never breaks this trigger.
  v_a := to_jsonb(new) ->> 'atm_pull_witnessed_by';
  v_b := to_jsonb(new) ->> 'atm_pulled_by';
  if v_a is not null and v_b is not null and v_a = v_b
     and not public.employee_is_owner(v_b::uuid) then
    raise exception 'The witness must be a different employee from the person building the bag.'
      using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function public.deposit_bags_atm_pull_witness_fn() from public, anon, authenticated;
alter table public.deposit_bags drop constraint if exists deposit_bags_atm_pull_witness_other_person;
drop trigger if exists deposit_bags_atm_pull_witness_trg on public.deposit_bags;
create trigger deposit_bags_atm_pull_witness_trg
  before insert or update on public.deposit_bags
  for each row execute function public.deposit_bags_atm_pull_witness_fn();
