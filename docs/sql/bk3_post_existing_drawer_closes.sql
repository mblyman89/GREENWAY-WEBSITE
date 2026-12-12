-- BK3 one-time backfill: book every reconciled drawer that never reached the ledger.
-- Mirrors drawer-posting-service.ts + buildTillCloseJournal exactly (float stays in
-- the drawer): DR 10100 safe = counted - float + drops; CR 10110 till; over/short 50920.
-- Posts under TILL-CLOSE; any drawer more than $5.00 over/short (or refused for any
-- other ledger reason) is saved as a DRAFT for the owner. Same source_ref
-- (till-close:<session id>) and same lines as the app, so it is safe to re-run and
-- the app's own retry later returns "duplicate". Run once after 0384.
do $$
declare
  s record; v_lines jsonb; v_os bigint; v_safe bigint; v_till bigint; v_size bigint;
  v_memo text; v_res jsonb; n_post int := 0; n_draft int := 0; n_skip int := 0; n_dup int := 0;
begin
  for s in
    select d.id, d.business_day, coalesce(r.name, 'Register') as reg,
           d.opening_count_minor as opening, d.expected_close_minor as expected,
           coalesce(d.reconciled_count_minor, d.closing_count_minor) as counted,
           coalesce((select sum(x.amount_minor) from public.drawer_drops x where x.session_id = d.id), 0) as drops
    from public.drawer_sessions d
    left join public.registers r on r.id = d.register_id
    where d.status = 'reconciled'
    order by d.business_day, d.id
  loop
    if s.opening is null or s.expected is null or s.counted is null or s.counted < s.opening then
      n_skip := n_skip + 1; continue;            -- the app refuses these too
    end if;
    v_os   := s.counted - s.expected;              -- + over, - short
    v_safe := (s.counted - s.opening) + s.drops;
    v_till := v_safe - v_os;
    v_lines := '[]'::jsonb;
    if v_safe > 0 then v_lines := v_lines || jsonb_build_object('account_code','10100','amount_cents',v_safe,'cost_class','none','description','Cash from '||s.reg||' to safe'); end if;
    if v_till <> 0 then v_lines := v_lines || jsonb_build_object('account_code','10110','amount_cents',-v_till,'cost_class','none','description','Relieve '||s.reg); end if;
    if v_os <> 0 then v_lines := v_lines || jsonb_build_object('account_code','50920','amount_cents',-v_os,'cost_class','none','description',s.reg||case when v_os>0 then ' over' else ' short' end); end if;
    if jsonb_array_length(v_lines) < 2 then n_skip := n_skip + 1; continue; end if;
    v_size := (abs(v_safe) + abs(v_till) + abs(v_os)) / 2;
    v_memo := 'Close '||s.reg||' — '||case when v_os = 0 then 'the drawer counted exactly right'
              when v_os > 0 then 'the drawer was OVER by $'||to_char(v_os/100.0,'FM999990.00')
              else 'the drawer was SHORT by $'||to_char(abs(v_os)/100.0,'FM999990.00') end;
    begin
      v_res := public.gl_submit_journal('greenway', s.business_day, 'bank', 'till-close:'||s.id, v_memo, v_lines,
                                        'TILL-CLOSE', v_size - abs(v_os), true);
    exception when others then
      v_res := public.gl_submit_journal('greenway', s.business_day, 'bank', 'till-close:'||s.id, v_memo, v_lines);
    end;
    if v_res->>'outcome' = 'duplicate' then n_dup := n_dup + 1;
    elsif v_res->>'status' = 'posted' then n_post := n_post + 1;
    else n_draft := n_draft + 1; end if;
  end loop;
  raise notice 'drawer closes: posted %, drafts (over/short > $5 — review on Books -> Drafts) %, already booked %, skipped %',
    n_post, n_draft, n_dup, n_skip;
end $$;
