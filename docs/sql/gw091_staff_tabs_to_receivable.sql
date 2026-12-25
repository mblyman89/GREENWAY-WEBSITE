-- GW-091. Move open staff tabs out of till cash (owner, 0302: "keep track of these
--   unpaid for products and then deduct it from their pay").
--
-- Ten staff tabs were booked as till cash before this was fixed. No cash came in.
-- For each open tab whose sale entry debited 10110:
--   greenway  DR 12100 Employee Advances Receivable / CR 10110 tills, on the sale day
--   source_ref employee-tab:<tab id>:owed
-- The "Post to the books" button on Employee Tabs writes the SAME reference, so using
-- both never books a tab twice.
-- DRAFTS ONLY. A re-run answers "duplicate" and records nothing twice.
-- Run it in the Supabase SQL editor, one step at a time.

-- -- STEP 1 . DRY RUN (read-only) ----------------------------------------------
select l.id, (l.taken_at at time zone 'America/Los_Angeles')::date as sold,
       l.amount_minor/100.0 as dollars, j.journal_no as sale_entry
from public.employee_product_loans l
join public.gl_journals j on j.source_ref = l.order_id::text and j.status in ('draft','posted')
where l.status = 'open'
  and exists (select 1 from public.gl_journal_lines x join public.gl_accounts a on a.id = x.account_id
              where x.journal_id = j.id and a.code = '10110' and x.amount_cents > 0)
order by sold;
-- expected on 12/25/2026: 10 rows, $442.65 in all. Fewer rows = some were settled since; that is fine.

-- -- STEP 2 . APPLY ------------------------------------------------------------
do $$
declare r record; v_res jsonb; n_new int := 0; n_dup int := 0;
begin
  for r in
    select l.id, (l.taken_at at time zone 'America/Los_Angeles')::date as sold, l.amount_minor::bigint as c,
           coalesce(e.full_name, 'Employee') as who
    from public.employee_product_loans l
    join public.gl_journals j on j.source_ref = l.order_id::text and j.status in ('draft','posted')
    left join public.employees e on e.id = l.employee_id
    where l.status = 'open'
      and exists (select 1 from public.gl_journal_lines x join public.gl_accounts a on a.id = x.account_id
                  where x.journal_id = j.id and a.code = '10110' and x.amount_cents > 0)
    order by sold
  loop
    v_res := public.gl_submit_journal(
      'greenway', r.sold, 'bank', 'employee-tab:' || r.id || ':owed',
      'Staff tab moved out of till cash - ' || r.who,
      jsonb_build_array(
        jsonb_build_object('account_code','12100','amount_cents', r.c,'cost_class','none',
          'description','Owed by ' || r.who),
        jsonb_build_object('account_code','10110','amount_cents',-r.c,'cost_class','none',
          'description','No cash was received for this sale')));
    if v_res->>'outcome' = 'duplicate' then n_dup := n_dup + 1; else n_new := n_new + 1; end if;
  end loop;
  raise notice 'staff tabs drafted: % new, % already there', n_new, n_dup;
end $$;

-- -- STEP 3 . VERIFY -----------------------------------------------------------
select j.status, count(*), sum(l.amount_cents) filter (where l.amount_cents > 0)/100.0 as dollars
from public.gl_journals j join public.gl_journal_lines l on l.journal_id = j.id
where j.source_ref like 'employee-tab:%:owed' group by j.status;
-- expected: draft, 10, 442.65

-- -- STEP 4 . THEN, ON THE SCREEN ----------------------------------------------
-- 1. Accounting -> Waiting to Post -> "Bank, drawer & cash" -> tick the "Staff tab moved
--    out of till cash" rows -> Approve & post.
-- 2. Accounting -> Books Health -> "Staff tabs owed match the books (12100)" turns green.
