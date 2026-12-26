-- Rollback for 0402_job_last_runs.sql (GW-116). The table holds only run times, so it can be removed.
drop table if exists public.job_last_runs;
