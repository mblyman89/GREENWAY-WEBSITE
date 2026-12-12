-- 0385 · BK5 — lock the factory reset for live trading.
-- Owner (2026-12-12, verbatim): "the factory reset is something I want to lock and hide
-- at some point. we built it so I could test the system and database before we launched.
-- now that we have a proven system, I no longer want that feature available to be
-- accidentally used and wipe me out."
-- Found: gl_factory_reset, reset_operational_data and the preview/audit helpers were
-- executable by anon, authenticated and service_role. This revokes the two functions that
-- erase data from every API role. Only the database owner (postgres, in the SQL editor) can
-- still call them. The app is locked separately (FACTORY_RESET_UNLOCK must be "on").
-- Nothing is deleted or dropped. Idempotent.
revoke execute on function public.gl_factory_reset(text, boolean) from public, anon, authenticated, service_role;
revoke execute on function public.reset_operational_data(boolean) from public, anon, authenticated, service_role;
-- Read-only helpers: keep for the owner/app, but never for anonymous callers.
revoke execute on function public.gl_factory_reset_preview() from public, anon;
revoke execute on function public.gl_audit_factory_reset() from public, anon;
notify pgrst, 'reload schema';
