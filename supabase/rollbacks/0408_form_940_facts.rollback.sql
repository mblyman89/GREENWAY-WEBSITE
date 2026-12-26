-- Rollback for 0408_form_940_facts.sql
-- This removes the typed Form 940 facts. Export them first: select * from form_940_facts;
begin;
drop table if exists public.form_940_facts;
commit;
