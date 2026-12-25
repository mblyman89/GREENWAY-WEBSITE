-- GW-110 / GW-069. Correct the on-time mark and the record counts on past CCRS weeks.
--
-- "On time" was worked out from the day the week was RECORDED here. It must be the day
-- the files were UPLOADED (Pacific). The first emission of a week whose files were all
-- uploaded is the report; later ones are corrections. total_records becomes the rows in
-- the files that were sent (it was a rebuild made after filing, so it left rows out).
-- Nothing is deleted. Weeks with no upload on record are left alone.
-- Run it in the Supabase SQL editor, one step at a time.

-- -- STEP 1 . DRY RUN (read-only) ----------------------------------------------
with emit as (
  select a.id, a.created_at, (a.after_json->'range'->>0)::date as week_start,
         bool_and(f.uploaded_at is not null) as all_up, bool_or(f.file_type = 'Sale') as has_sale,
         max(f.uploaded_at) as last_up
  from public.audit_logs a
  cross join lateral jsonb_array_elements(a.after_json->'files') x
  join public.ccrs_files f on f.id = (x->>'id')::uuid and f.state <> 'abandoned'
  where a.action = 'ccrs.batch.emit' and a.after_json->>'env' = 'prod'
  group by a.id
), first_up as (
  select distinct on (week_start) week_start, (last_up at time zone 'America/Los_Angeles')::date as up_day
  from emit where all_up and has_sale order by week_start, created_at
), sent as (
  select week_start, sum(number_records) as recs from (
    select distinct (a.after_json->'range'->>0)::date as week_start, f.id, f.number_records
    from public.audit_logs a
    cross join lateral jsonb_array_elements(a.after_json->'files') x
    join public.ccrs_files f on f.id = (x->>'id')::uuid and f.state <> 'abandoned' and f.uploaded_at is not null
    where a.action = 'ccrs.batch.emit' and a.after_json->>'env' = 'prod') d group by week_start
)
select w.week_start, w.due_date, u.up_day as uploaded, w.on_time as was, (u.up_day <= w.due_date) as becomes,
       w.total_records as records_were, s.recs as records_become
from public.ccrs_week_submissions w
join first_up u on u.week_start = w.week_start join sent s on s.week_start = w.week_start
where w.resolution = 'submitted' order by w.week_start;
-- expected on 12/25/2026: 7 rows. becomes = true for 11/15, 11/22 and 11/29; false for 11/01, 11/08, 12/06, 12/13.

-- -- STEP 2 . APPLY (safe to run twice) ----------------------------------------
with emit as (
  select a.id, a.created_at, (a.after_json->'range'->>0)::date as week_start,
         bool_and(f.uploaded_at is not null) as all_up, bool_or(f.file_type = 'Sale') as has_sale,
         max(f.uploaded_at) as last_up
  from public.audit_logs a
  cross join lateral jsonb_array_elements(a.after_json->'files') x
  join public.ccrs_files f on f.id = (x->>'id')::uuid and f.state <> 'abandoned'
  where a.action = 'ccrs.batch.emit' and a.after_json->>'env' = 'prod'
  group by a.id
), first_up as (
  select distinct on (week_start) week_start, (last_up at time zone 'America/Los_Angeles')::date as up_day
  from emit where all_up and has_sale order by week_start, created_at
), sent as (
  select week_start, sum(number_records) as recs from (
    select distinct (a.after_json->'range'->>0)::date as week_start, f.id, f.number_records
    from public.audit_logs a
    cross join lateral jsonb_array_elements(a.after_json->'files') x
    join public.ccrs_files f on f.id = (x->>'id')::uuid and f.state <> 'abandoned' and f.uploaded_at is not null
    where a.action = 'ccrs.batch.emit' and a.after_json->>'env' = 'prod') d group by week_start
)
update public.ccrs_week_submissions w
set on_time = (u.up_day <= w.due_date), total_records = s.recs
from first_up u join sent s on s.week_start = u.week_start
where w.week_start = u.week_start and w.resolution = 'submitted'
  and (w.on_time is distinct from (u.up_day <= w.due_date) or w.total_records is distinct from s.recs);
-- expected: UPDATE 7 the first time, UPDATE 0 after that.

-- -- STEP 3 . VERIFY -----------------------------------------------------------
select week_start, due_date, on_time, total_records from public.ccrs_week_submissions order by week_start;
