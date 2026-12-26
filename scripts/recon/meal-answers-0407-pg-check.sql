-- scripts/recon/meal-answers-0407-pg-check.sql  (GW-105). One transaction, rolled back.
begin;
\i supabase/migrations/0407_meal_answers.sql
\i supabase/migrations/0407_meal_answers.sql
insert into public.employees (id, full_name) values ('00000000-0000-4000-8000-000000000407', 'Test Person');
insert into public.time_punches (employee_id, punch_kind, clock_in_at, clock_out_at, meal_answer)
  values ('00000000-0000-4000-8000-000000000407', 'work', '2027-01-04T17:00:00Z', '2027-01-04T23:00:00Z', 'no');
do $c$ begin
  begin
    update public.time_punches set meal_answer = 'maybe' where employee_id = '00000000-0000-4000-8000-000000000407';
    raise exception 'an unknown answer was allowed';
  exception when check_violation then null;
  end;
end $c$;
select 'MEAL ANSWERS 0407 CHECK PASSED' as result;
rollback;
