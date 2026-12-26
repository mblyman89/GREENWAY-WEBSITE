-- 0407: the answer to "Did you get your 30-minute meal?" is kept on the punch.
-- GW-105. Run after 0406. Safe to run twice. No existing punch is changed.
-- Paste ALL of this into Supabase > SQL Editor and press Run.

alter table public.time_punches add column if not exists meal_answer text;
alter table public.time_punches drop constraint if exists time_punches_meal_answer_check;
alter table public.time_punches add constraint time_punches_meal_answer_check
  check (meal_answer is null or (meal_answer in ('yes', 'no', 'not_asked') and punch_kind = 'work'));

comment on column public.time_punches.meal_answer is
  'GW-105 (0407): at clock-out after more than 5 hours in a row with no lunch on the clock (WAC 296-126-092), did they get a 30-minute meal? yes, no, or not_asked (saved offline). Null = the question was not needed, or the punch is older than this. Never changes pay by itself.';

-- PROOF. Both rows should say ok = true.
select n, what, ok from (
  select 1 n, 'a punch can keep the meal answer' what,
    exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'time_punches' and column_name = 'meal_answer') ok
  union all select 2, 'only yes, no or not asked can be saved',
    exists (select 1 from pg_constraint where conrelid = 'public.time_punches'::regclass and conname = 'time_punches_meal_answer_check')
) z order by n;
