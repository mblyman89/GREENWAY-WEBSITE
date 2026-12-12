-- 0382b · BK1 — one-time backfill: post the existing pos_sale DRAFTS (revenue + COGS).
-- Run AFTER 0382. Posts up to 4,000 per run, oldest first; re-run until it reports 0 left.
-- Each journal goes through gl_post_journal (balance, accounts, 280E class, period checks).
-- A journal that is refused is skipped and listed in the NOTICE, never forced.
do $$
declare r record; v_ok int := 0; v_bad int := 0;
begin
  for r in
    select id from public.gl_journals
    where status = 'draft' and source_kind = 'pos_sale'
    order by journal_date, created_at
    limit 4000
  loop
    begin
      perform public.gl_post_journal(r.id);
      v_ok := v_ok + 1;
    exception when others then
      v_bad := v_bad + 1;
      if v_bad <= 5 then raise notice 'skipped %: %', r.id, sqlerrm; end if;
    end;
  end loop;
  raise notice 'posted %, skipped %, drafts left %', v_ok, v_bad,
    (select count(*) from public.gl_journals where status = 'draft' and source_kind = 'pos_sale');
end $$;
