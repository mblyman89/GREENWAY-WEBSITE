-- Rollback for 0407_meal_answers.sql
-- This removes the saved answers. Export them first if any exist: select id, employee_id, clock_in_at, meal_answer from time_punches where meal_answer is not null;
begin;
alter table public.time_punches drop constraint if exists time_punches_meal_answer_check;
alter table public.time_punches drop column if exists meal_answer;
commit;
