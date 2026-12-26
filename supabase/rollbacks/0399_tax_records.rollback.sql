-- Rollback for 0399_tax_records.sql (TAX-1).
--
-- Only takes the server's access away, so the screen says it cannot read them.
-- The files and figures are records and are kept. Running 0399 again turns it
-- back on.
revoke all on table public.tax_record_files, public.tax_record_figures from service_role;
