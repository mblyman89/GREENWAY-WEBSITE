-- Rollback for 0397_pay_extra_lines.sql (GW-102).
-- DESTROYS every bonus and holiday pay line. Only run it where none was paid.
drop table if exists public.pay_extra_lines;
