-- scripts/recon/pairs-and-card-matching-0396-pg-check.sql  (GW-114/GW-113)
-- ONE transaction, rolled back.
begin;
-- 0396 is already applied, and 0405 replaced two of its functions, so it is not run again here.
do $$
declare
  v_owner uuid := gen_random_uuid(); ref uuid := gen_random_uuid(); ref2 uuid := gen_random_uuid(); r jsonb; ok boolean; n integer; v_exp text;
  a uuid; b uuid; ra uuid; c1 uuid; c2 uuid; c3 uuid; c4 uuid; sent_a jsonb; sent_b jsonb;
begin
  insert into auth.users (id, email) values (v_owner,'pc@test.invalid');
  update public.staff_profiles set role='owner', active=true where id=v_owner;
  perform set_config('request.jwt.claim.sub', v_owner::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_owner, 'role', 'authenticated')::text, true);

  -- ── A transfer moves as one ──
  sent_a := '[{"account_code":"36000","amount_cents":900},{"account_code":"10200","amount_cents":-900}]';
  sent_b := '[{"account_code":"10300","amount_cents":900},{"account_code":"36000","amount_cents":-900}]';
  perform public.gl_submit_intercompany_pair(ref,'2026-11-05','pair','greenway',sent_a,'pc-1:g','atm',sent_b,'pc-1:a');
  select id into a from public.gl_journals where source_ref='pc-1:g'; select id into b from public.gl_journals where source_ref='pc-1:a';
  perform public.gl_approve_journal(a,'ok'); perform public.gl_post_journal(a);
  assert (select bool_and(status='posted' and approved_by = v_owner) from public.gl_journals where id in (a,b)), 'posting one half posts and approves both';
  ra := public.gl_reverse_journal(a,'wrong company');
  assert (select count(*) from public.gl_journals where reverses_journal_id in (a,b) and status='draft') = 2, 'reversing one half reverses both';
  assert ra = public.gl_reverse_journal(a,'wrong company') and (select count(*) from public.gl_journals where reverses_journal_id in (a,b)) = 2, 'a second press adds nothing';
  perform public.gl_discard_draft(ra,'changed my mind');
  assert (select count(*) from public.gl_journals where reverses_journal_id in (a,b)) = 0, 'discarding one reversal discards both';
  perform public.gl_post_journal(public.gl_reverse_journal(b,'wrong company'));
  assert (select bool_and(status='reversed') from public.gl_journals where id in (a,b)), 'posting one reversal finishes both';
  assert (select coalesce(sum(l.amount_cents),0) = 0 from public.gl_journal_lines l join public.gl_journals j on j.id=l.journal_id join public.gl_accounts x on x.id=l.account_id
           where j.intercompany_ref = ref and x.code='36000'), 'intercompany nets to zero';

  -- If the other half is refused, neither posts.
  perform public.gl_submit_intercompany_pair(ref2,'2026-11-06','pair','greenway',sent_a,'pc-2:g','atm',sent_b,'pc-2:a');
  select id into a from public.gl_journals where source_ref='pc-2:g';
  update public.gl_periods p set status='closed' from public.gl_entities e where e.id=p.entity_id and e.code='atm' and p.start_date='2026-11-01';
  ok := false; begin perform public.gl_approve_journal(a,'ok'); perform public.gl_post_journal(a); exception when others then ok := sqlerrm like 'GL_PERIOD_CLOSED%'; end;
  assert ok and (select status from public.gl_journals where id = a) = 'draft', 'one half never posts alone';

  -- ── A card month: charge 100.00, refund 20.00, interest 3.00, payment 50.00 = 33.00 owed ──
  select code into v_exp from public.gl_accounts where active and type='expense' and requires_cost_class and not is_control and allowed_entity_codes is null order by code limit 1;
  insert into public.plaid_items (item_id, access_token) values ('item_test','x') on conflict do nothing;
  insert into public.plaid_accounts (account_id,item_id,name,role,mask,books_entity) select x.i,'item_test',x.i,x.r,'0','greenway' from (values ('pc_card','credit'),('pc_main','main')) x(i,r);
  insert into public.plaid_transactions (transaction_id,account_id,amount_cents,date,name,pending,removed) values
    ('pc_chg','pc_card',10000,'2026-11-10','CHARGE',false,false),('pc_ref','pc_card',-2000,'2026-11-11','REFUND',false,false),
    ('pc_int','pc_card',300,'2026-11-28','INTEREST',false,false),('pc_pay_c','pc_card',-5000,'2026-11-20','PAYMENT',false,false),
    ('pc_pay_b','pc_main',5000,'2026-11-19','CITI PAYMENT',false,false),('pc_old','pc_card',100,'2026-10-31','OLD',false,false);
  create temp table ids on commit drop as
    select x.k, (public.gl_submit_journal('greenway',x.d::date,'bank',x.k,'test',jsonb_build_array(
      jsonb_build_object('account_code',x.dr,'amount_cents',x.c,'cost_class',case when x.dr=v_exp then 'nondeductible_280e' else 'none' end),
      jsonb_build_object('account_code',x.cr,'amount_cents',-x.c,'cost_class','none')))->>'journal_id')::uuid id
    from (values ('pc_chg','2026-11-10',v_exp,'33000',10000),('pc_ref','2026-11-11',v_exp,'33000',-2000),('pc_int','2026-11-28',v_exp,'33000',300),('pc_pay_b','2026-11-19','33000','10200',5000)) x(k,d,dr,cr,c);
  perform public.gl_post_journal(id) from ids where (select status from public.gl_journals j where j.id=ids.id)='draft';
  perform public.gl_post_bank_match(k, id, 'vendor_payment') from ids;
  perform public.gl_post_bank_match('pc_pay_c', (select id from ids where k='pc_pay_b'), 'vendor_payment');
  ok := false; begin perform public.gl_post_bank_match('pc_old',(select id from ids where k='pc_chg'),'vendor_payment'); exception when others then ok := sqlerrm like 'GL_BANK_PRE_CUTOVER%2026-11-01%'; end;
  assert ok, 'a line before the books began is refused, by the real start date';
  r := public.gl_bank_reconcile('greenway','pc_card','33000','2026-11-01','2026-11-30',3300);
  assert (r->>'complete')::boolean, 'the card month reconciles to $0.00: ' || r::text;
  assert not exists (select 1 from public.gl_audit_bank_wiring() w where w::text like '%live matches%'), 'the self check accepts one payment on two statements';

  -- A charge entered wrong, reversed and entered again still reconciles.
  perform public.gl_post_journal(public.gl_reverse_journal((select id from ids where k='pc_chg'),'wrong account'));
  assert (select gl_match_id is null from public.plaid_transactions where transaction_id='pc_chg'), 'its line is free again';
  c1 := (public.gl_submit_journal('greenway','2026-11-10','bank','pc_chg','test',(select jsonb_agg(jsonb_build_object('account_code',x.code,'amount_cents',l.amount_cents,'cost_class',l.cost_class)) from public.gl_journal_lines l join public.gl_accounts x on x.id=l.account_id where l.journal_id=(select id from ids where k='pc_chg')))->>'journal_id')::uuid;
  perform public.gl_post_journal(c1); perform public.gl_post_bank_match('pc_chg', c1, 'vendor_payment');
  r := public.gl_bank_reconcile('greenway','pc_card','33000','2026-11-01','2026-11-30',3300);
  assert (r->>'complete')::boolean, 'still $0.00 after a correction: ' || r::text;
end $$;
select 'PAIRS AND CARD MATCHING 0396 CHECK PASSED' as result;
rollback;
