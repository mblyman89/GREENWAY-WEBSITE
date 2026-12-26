-- scripts/recon/reconcile-0405-pg-check.sql  (GW-039/GW-113)
-- ONE transaction, rolled back.
begin;
\i supabase/migrations/0405_reconcile_by_month_end.sql
\i supabase/migrations/0405_reconcile_by_month_end.sql
create function pg_temp.refused(p_sql text) returns text language plpgsql as $f$
begin execute p_sql; return 'allowed'; exception when others then return sqlerrm; end $f$;
create function pg_temp.entry(p_books text, p_day date, p_kind text, p_ref text, p_lines text) returns uuid language plpgsql as $f$
declare v uuid;
begin
  v := (public.gl_submit_journal(p_books, p_day, p_kind, p_ref, 'test ' || p_ref,
    (select jsonb_agg(jsonb_build_object('account_code', split_part(x, '=', 1), 'amount_cents', split_part(x, '=', 2)::bigint, 'cost_class', 'none')) from unnest(string_to_array(p_lines, ',')) x))->>'journal_id')::uuid;
  if (select status from public.gl_journals where id = v) = 'draft' then perform public.gl_post_journal(v); end if;
  return v;
end $f$;

do $$
declare v_owner uuid := gen_random_uuid(); r jsonb; msg text; a uuid; b uuid; d uuid; s uuid; rec uuid;
begin
  insert into auth.users (id, email) values (v_owner, 'rc@test.invalid');
  update public.staff_profiles set role = 'owner', active = true where id = v_owner;
  perform set_config('request.jwt.claim.sub', v_owner::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_owner, 'role', 'authenticated')::text, true);
  insert into public.plaid_items (item_id, access_token) values ('item_test', 'x') on conflict do nothing;
  insert into public.plaid_accounts (account_id, item_id, name, role, mask, books_entity) values
    ('rc_main', 'item_test', 'm', 'main', '0', 'greenway'), ('rc_atm', 'item_test', 'a', 'atm', '0', 'atm');
  insert into public.plaid_transactions (transaction_id, account_id, amount_cents, date, name, pending, removed) values
    ('rc_dep', 'rc_main', -500000, '2026-11-06', 'DEPOSIT', false, false),
    ('rc_chk', 'rc_main', 40000, '2027-01-05', 'CHECK 1', false, false),
    ('rc_late', 'rc_main', 1000, '2026-11-30', 'PAID', false, false),
    ('rc_pend', 'rc_main', 40000, '2026-11-29', 'INCOMING CHECK 1', true, true),
    ('rc_sur', 'rc_atm', -30000, '2026-11-03', 'SETTLE', false, false),
    ('rc_dis', 'rc_atm', -1082000, '2026-11-03', 'SETTLE', false, false);

  -- A cash deposit moves 10400 to 10200. It matches on the 10200 line.
  a := pg_temp.entry('greenway', '2026-11-06', 'bank', 'deposit-clear:rc_dep', '10200=500000,10400=-500000');
  r := public.gl_post_bank_match('rc_dep', a, 'deposit_of_sales');
  assert r->>'journal_line_id' is null, 'one line on the account is a whole-entry match';

  -- A check written in November and cashed in January is waiting in both months, then clears.
  b := pg_temp.entry('greenway', '2026-11-20', 'bank', 'rc-check', '36000=40000,10200=-40000');
  perform public.gl_post_bank_match('rc_chk', b, 'vendor_payment');
  -- The bank took 10.00 on the last day and the entry is dated the day after.
  d := pg_temp.entry('greenway', '2026-12-01', 'bank', 'rc_late', '36000=1000,10200=-1000');
  perform public.gl_post_bank_match('rc_late', d, 'vendor_payment');
  r := public.gl_bank_reconcile('greenway', 'rc_main', '10200', '2026-11-01', '2026-11-30', 499000);
  assert (r->>'complete')::boolean and (r->>'in_books_not_bank_cents')::bigint = -40000 and (r->>'in_bank_not_books_cents')::bigint = -1000, 'November: ' || r::text;
  r := public.gl_bank_reconcile('greenway', 'rc_main', '10200', '2026-12-01', '2026-12-31', 499000);
  assert (r->>'complete')::boolean and (r->>'in_books_not_bank_cents')::bigint = -40000 and (r->>'in_bank_not_books_cents')::bigint = 0, 'December still ties with the old check waiting: ' || r::text;
  r := public.gl_bank_reconcile('greenway', 'rc_main', '10200', '2027-01-01', '2027-01-31', 459000);
  assert (r->>'complete')::boolean and (r->>'in_books_not_bank_cents')::bigint = 0, 'January, cashed: ' || r::text;
  rec := (r->>'reconciliation_id')::uuid;

  -- A bank line with no entry blocks this month and every later one until it is entered.
  insert into public.plaid_transactions (transaction_id, account_id, amount_cents, date, name, pending, removed) values ('rc_fee', 'rc_main', 700, '2026-12-15', 'FEE', false, false);
  msg := pg_temp.refused(format('select public.gl_sign_off_bank_reconciliation(%L)', rec));
  assert msg like 'GL_BANK_CHANGED%', 'an old result cannot be signed: ' || msg;
  r := public.gl_bank_reconcile('greenway', 'rc_main', '10200', '2027-01-01', '2027-01-31', 458300);
  assert (r->>'ties')::boolean and not (r->>'complete')::boolean, 'it agrees but is not finished: ' || r::text;
  assert (select count(*) = 1 and min(item_id) = 'rc_fee' from public.gl_bank_rec_items('greenway', 'rc_main', '10200', '2027-01-31') where why = 'no_entry'), 'the list names it';
  msg := pg_temp.refused(format('select public.gl_sign_off_bank_reconciliation(%L)', rec));
  assert msg like 'GL_BANK_UNRECORDED_ITEMS%', msg;
  perform public.gl_post_bank_match('rc_fee', pg_temp.entry('greenway', '2026-12-15', 'bank', 'rc_fee', '36000=700,10200=-700'), 'bank_fee');
  r := public.gl_bank_reconcile('greenway', 'rc_main', '10200', '2027-01-01', '2027-01-31', 458300);
  perform public.gl_sign_off_bank_reconciliation(rec, 'ok');
  assert (select signed_off_by = v_owner from public.gl_bank_reconciliations where id = rec), 'signed';

  -- An entry and its reversal cancel out.
  perform public.gl_post_journal(public.gl_reverse_journal(pg_temp.entry('greenway', '2027-01-10', 'bank', 'rc-oops', '36000=5000,10200=-5000'), 'mistake', '2027-01-11'));
  r := public.gl_bank_reconcile('greenway', 'rc_main', '10200', '2027-01-01', '2027-01-31', 458300);
  assert (r->>'complete')::boolean and (select count(*) = 2 from public.gl_bank_rec_items('greenway', 'rc_main', '10200', '2027-01-31') where why = 'cancelled'), 'a reversed entry: ' || r::text;

  -- The ATM: 2,000.00 + 10,000.00 put in the machine, 10,820.00 paid out and settled, 300.00 of fees.
  perform pg_temp.entry('atm', '2026-11-01', 'bank', 'atm-load:2026-11-01:1200000#1:atm', '10300=1200000,36000=-1200000');
  s := pg_temp.entry('atm', '2026-11-02', 'bank', 'atm-settle:T1:2026-11-02', '10300=30000,36000=-30000,10300=1082000,10300=-1082000');
  perform public.gl_post_bank_match('rc_sur', s, 'atm_vault');
  perform public.gl_post_bank_match('rc_dis', s, 'atm_vault');
  assert (select count(*) = 2 and count(distinct journal_line_id) = 2 from public.gl_bank_matches where journal_id = s and superseded_at is null), 'two bank lines, two lines of one entry';
  r := public.gl_bank_reconcile('atm', 'rc_atm', '10300', '2026-11-01', '2026-11-30', 1112000);
  assert (r->>'complete')::boolean and (r->>'in_books_not_bank_cents')::bigint = 118000, 'the machine holds 1,180.00: ' || r::text;
  assert not exists (select 1 from public.gl_audit_bank_wiring() w where w::text like '%live matches%'), 'the self check accepts it';

  -- Opening day: the statement said 1,000.00 and check 7 for 250.00 had not been cashed.
  insert into public.plaid_accounts (account_id, item_id, name, role, mask, books_entity) values ('rc_land', 'item_test', 'l', 'main', '0', 'landholding');
  insert into public.plaid_transactions (transaction_id, account_id, amount_cents, date, name, pending, removed) values ('rc_seven', 'rc_land', 25000, public.gl_cutover_date() + 4, 'CHECK 7', false, false);
  a := (public.gl_submit_journal('landholding', public.gl_opening_balance_date(), 'opening_balance', 'opening-balance:landholding', 'open',
    '[{"account_code":"10200","amount_cents":100000,"cost_class":"none","description":"bank_statement: October"},{"account_code":"10200","amount_cents":-25000,"cost_class":"none","description":"other: Check 7"},{"account_code":"40400","amount_cents":-75000,"cost_class":"none"}]')->>'journal_id')::uuid;
  perform public.gl_post_journal(a);
  r := public.gl_bank_reconcile('landholding', 'rc_land', '10200', public.gl_opening_balance_date(), public.gl_opening_balance_date(), 100000);
  assert (r->>'complete')::boolean and (r->>'in_books_not_bank_cents')::bigint = -25000, 'opening day: ' || r::text;
  assert (select label = 'Opening: Check 7' and journal_id = a from public.gl_bank_rec_items('landholding', 'rc_land', '10200', public.gl_opening_balance_date())), 'it is named';
  perform public.gl_post_bank_match('rc_seven', a, 'vendor_payment');
  r := public.gl_bank_reconcile('landholding', 'rc_land', '10200', public.gl_cutover_date(), public.gl_cutover_date() + 29, 75000);
  assert (r->>'complete')::boolean and (r->>'in_books_not_bank_cents')::bigint = 0, 'and it clears: ' || r::text;

  -- Refusals.
  insert into public.plaid_transactions (transaction_id, account_id, amount_cents, date, name, pending, removed) values ('rc_dis2', 'rc_atm', -1082000, '2026-11-04', 'SETTLE', false, false), ('rc_x', 'rc_main', -9900, '2026-11-08', 'X', false, false);
  msg := pg_temp.refused(format('select public.gl_post_bank_match(%L, %L, %L)', 'rc_dis2', s, 'atm_vault'));
  assert msg like 'GL_BANK_JOURNAL_ALREADY_MATCHED%', 'a line is used once: ' || msg;
  a := pg_temp.entry('atm', '2026-11-08', 'bank', 'rc-atm-x', '10200=9900,36000=-9900');
  msg := pg_temp.refused(format('select public.gl_post_bank_match(%L, %L, %L)', 'rc_x', a, 'own_transfer'));
  assert msg like 'GL_BANK_ENTITY_MISMATCH%', 'another company''s entry: ' || msg;
  a := (public.gl_submit_journal('greenway', '2026-11-08', 'bank', 'rc-draft', 'draft', '[{"account_code":"10200","amount_cents":9900,"cost_class":"none"},{"account_code":"36000","amount_cents":-9900,"cost_class":"none"}]')->>'journal_id')::uuid;
  msg := pg_temp.refused(format('select public.gl_post_bank_match(%L, %L, %L)', 'rc_x', a, 'own_transfer'));
  assert msg like 'GL_BANK_NOT_POSTED%', 'a draft: ' || msg;
  msg := pg_temp.refused($q$select public.gl_bank_reconcile('greenway','rc_atm','10200','2026-11-01','2026-11-30',0)$q$);
  assert msg like 'GL_BANK_ENTITY_MISMATCH%', 'the ATM statement cannot prove the store''s account: ' || msg;
  msg := pg_temp.refused($q$select public.gl_bank_reconcile('greenway','rc_main','10200','2026-10-01','2026-10-30',0)$q$);
  assert msg like 'GL_BANK_PRE_CUTOVER%', msg;

  perform set_config('request.jwt.claim.sub', '', true); perform set_config('request.jwt.claims', '{}', true);
  msg := pg_temp.refused($q$select * from public.gl_bank_rec_items('greenway','rc_main','10200','2026-11-30')$q$);
  assert msg like 'GL_NOT_OWNER%', 'nobody else reads it: ' || msg;
end $$;
select 'RECONCILE 0405 CHECK PASSED' as result;
rollback;
