-- Takes away the year-end button and its guard. The archive and the run record
-- stay: if the step was already done they are the only copy of the practice entries.
drop trigger if exists trg_gl_before_opening on public.gl_journals;
drop function if exists public.gl_guard_before_opening();
drop function if exists public.gl_year_end_step(text);
drop function if exists public.gl_year_end_preview();
