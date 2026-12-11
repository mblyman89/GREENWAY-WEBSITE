-- scripts/recon/wa-compare-0379-pg-check.sql  (WA1 - migration 0379)
-- ONE transaction, rolled back. Applies 0379 twice (idempotent), then proves the shape.
begin;

\i supabase/migrations/0379_wa_quarter_compare.sql
\i supabase/migrations/0379_wa_quarter_compare.sql

do $$
declare ok boolean := false;
begin
  insert into public.wa_quarter_comparisons (tax_year, quarter, source, figures) values (2026, 2, 'sage', '{"gross": 100}');
  begin
    insert into public.wa_quarter_comparisons (tax_year, quarter, source) values (2026, 5, 'sage');
  exception when check_violation then ok := true;
  end;
  assert ok, 'quarter 1-4 only';
  ok := false;
  begin
    insert into public.wa_quarter_comparisons (tax_year, quarter, source) values (2026, 2, 'guess');
  exception when check_violation then ok := true;
  end;
  assert ok, 'source sage/filed only';
  ok := false;
  begin
    insert into public.wa_quarter_comparisons (tax_year, quarter, source) values (2026, 2, 'sage');
  exception when unique_violation then ok := true;
  end;
  assert ok, 'one row per quarter per source';
  raise notice 'WA COMPARE 0379 CHECK PASSED';
end
$$;

select 'WA COMPARE 0379 CHECK PASSED';

rollback;
