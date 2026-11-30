-- Rollback for 0373_label_direct_print.sql (D289). Drops the direct label-print queue.
-- Label Studio falls back to the browser print dialog. Receipt printing is not affected.
drop table if exists public.label_print_jobs;
drop table if exists public.label_printer_settings;
drop type if exists public.label_job_status;
