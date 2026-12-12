-- BK2 one-time backfill: post the existing purchase DRAFTS. Run AFTER 0383.
-- Receipts (#receipt) first, then bills (manifest:...), so 20800 in-transit nets to zero.
-- A bill posts only if its delivery's goods receipt is in the ledger and the bill total
-- equals the receipt total (the same three-way rule new bills use). Mismatches are skipped
-- and listed, never forced. Safe to re-run.
do $$
declare r record; v_ok int := 0; v_bad int := 0; v_rc bigint; v_bc bigint;
begin
  for r in select id from public.gl_journals
           where status='draft' and source_kind='purchase' and source_ref like '%#receipt'
           order by journal_date, created_at loop
    begin perform public.gl_post_journal(r.id); v_ok := v_ok + 1;
    exception when others then v_bad := v_bad + 1; raise notice 'receipt skipped %: %', r.id, sqlerrm; end;
  end loop;
  for r in select id, substr(source_ref, 10) num from public.gl_journals
           where status='draft' and source_kind='purchase' and source_ref like 'manifest:%'
           order by journal_date, created_at loop
    select sum(greatest(l.amount_cents,0)) into v_rc from public.gl_journals j join public.gl_journal_lines l on l.journal_id=j.id
      where j.source_ref = r.num || '#receipt' and j.status='posted';
    select sum(greatest(l.amount_cents,0)) into v_bc from public.gl_journal_lines l where l.journal_id=r.id;
    if v_rc is null or v_rc <> v_bc then
      v_bad := v_bad + 1; raise notice 'bill % not matched: receipt % vs bill %', r.num, v_rc, v_bc; continue;
    end if;
    begin perform public.gl_post_journal(r.id); v_ok := v_ok + 1;
    exception when others then v_bad := v_bad + 1; raise notice 'bill skipped %: %', r.num, sqlerrm; end;
  end loop;
  raise notice 'posted %, skipped %, purchase drafts left %', v_ok, v_bad,
    (select count(*) from public.gl_journals where status='draft' and source_kind='purchase');
end $$;
