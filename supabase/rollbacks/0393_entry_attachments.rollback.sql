-- Rollback for 0393_entry_attachments.sql (GAPS-1 C).
--
-- Nothing to undo in the books. This only takes the server's access away, so
-- the screen says it cannot read attachments. The rows and files are kept:
-- they are records. Running 0393 again turns it back on.
revoke all on table public.gl_entry_attachments from service_role;
