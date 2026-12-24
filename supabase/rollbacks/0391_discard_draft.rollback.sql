-- Rollback for 0391_discard_draft.sql (BA-15).
--
-- Takes the discard door away. The Discard button then says the migration is
-- not applied. The audit rows of drafts already discarded are kept, so the
-- 'journal_discarded' kind stays allowed. The two append-only guards keep a
-- branch that can no longer be true, because nothing sets the flag.
drop function if exists public.gl_discard_draft(uuid, text);
