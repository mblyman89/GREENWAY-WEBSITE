# Evidence queries

Every live check in chapters 15 to 25 names one of these. They are SELECT only: none of them changes anything. Run them in the Supabase SQL editor, or through whatever read path the session has.

**Results are not stored here** because some contain names or bank lines. The numbers that matter are in the chapters, with the date they were read (12/24 and 12/25/2026).

**How to use after a fix:** run the same query again. The number the fix was meant to change should change, and nothing else should.

**Dates inside the queries** start at 11/1/2026, the rehearsal start. Change to 1/1/2027 for the live books.

## Database access (chapter 16)

### s2_adminpol

Returned 52 rows.

```sql
select p.tablename, p.policyname, p.cmd from pg_policies p join pg_class c on c.relname=p.tablename and c.relnamespace='public'::regnamespace where p.schemaname='public' and (p.qual like '%is_admin()%' or p.with_check like '%is_admin()%') and p.cmd<>'SELECT' and has_table_privilege('authenticated',c.oid,'UPDATE') order by 1
```

### s2_auditpriv

Returned 18 rows.

```sql
select t.n tbl, r.rolname, has_table_privilege(r.rolname,('public.'||t.n)::regclass,'INSERT') i, has_table_privilege(r.rolname,('public.'||t.n)::regclass,'UPDATE') u, has_table_privilege(r.rolname,('public.'||t.n)::regclass,'DELETE') d, has_table_privilege(r.rolname,('public.'||t.n)::regclass,'TRUNCATE') tr
from unnest(array['audit_logs','gl_journals','gl_journal_lines','gl_accounts','destruction_events','pos_sale_events']) t(n) cross join pg_roles r where r.rolname in ('anon','authenticated','service_role') and to_regclass('public.'||t.n) is not null
```

### s2_counter

Returned 4 rows.

```sql
select proname, prosrc from pg_proc where proname in ('inventory_audit_counter_check','inventory_audit_claim','is_staff','is_owner','can_read_books')
```

### s2_funcs

Returned 284 rows.

```sql
select p.proname fn, p.prosecdef definer, p.proconfig::text cfg, has_function_privilege('anon',p.oid,'execute') anon, has_function_privilege('authenticated',p.oid,'execute') auth, p.provolatile vol, (pg_get_functiondef(p.oid) ~* '(is_owner|is_admin|is_staff|is_manager|auth\.uid|auth\.role|ach_actor_is_owner|session_user|current_user)') chk, t.typname ret from pg_proc p join pg_type t on t.oid=p.prorettype where p.pronamespace='public'::regnamespace and p.prokind='f' and not exists(select 1 from pg_depend d where d.objid=p.oid and d.deptype='e')
```

### s2_hist

Returned 7 rows.

```sql
select 'orders_total' k, count(*)::text v from orders union all select 'web orders 30d', count(*)::text from orders where placed_at>now()-interval '30 days' and public_token is not null
union all select 'loyalty_signups new', count(*)::text from loyalty_signups where status='new'
union all select 'audit_logs', count(*)::text||' '||min(created_at)::date||'..'||max(created_at)::date from audit_logs
union all select 'null actor', count(*)::text from audit_logs where actor_id is null
union all select 'inbound mail', count(*)::text from inbound_email_log
union all select 'sick req', count(*)::text from sick_leave_requests
```

### s2_policies

Returned 382 rows.

```sql
select t.relname tbl, t.relrowsecurity rls, coalesce(string_agg(p.polname||' ['||case p.polcmd when 'r' then 'S' when 'a' then 'I' when 'w' then 'U' when 'd' then 'D' else '*' end||'] to '||(select coalesce(string_agg(rolname,','),'public') from pg_roles where oid=any(p.polroles))||' using '||coalesce(left(pg_get_expr(p.polqual,p.polrelid),120),'-')||' check '||coalesce(left(pg_get_expr(p.polwithcheck,p.polrelid),80),'-'),' ;; '),'(none)') pol
from pg_class t left join pg_policy p on p.polrelid=t.oid where t.relnamespace='public'::regnamespace and t.relkind in('r','p') group by 1,2 order by 1
```

### s2_staff

Returned 5 rows.

```sql
select role::text, active, count(*) n, count(*) filter (where exists(select 1 from auth.users u where u.id=s.id and u.last_sign_in_at>now()-interval '60 days')) recent, (select count(*) from auth.users) users,(select count(*) from auth.users u where not exists(select 1 from staff_profiles p where p.id=u.id)) no_profile, (select count(*) from pg_stat_activity) conns from staff_profiles s group by 1,2
```

### s2_staffprof

Returned 9 rows.

```sql
select 'trg' k, tgname a, pg_get_triggerdef(oid) b from pg_trigger where tgrelid='public.staff_profiles'::regclass and not tgisinternal
union all select 'priv', privilege_type, grantee from information_schema.role_table_grants where table_schema='public' and table_name='staff_profiles' and grantee in ('anon','authenticated')
```

### s2_trg

Returned 8 rows.

```sql
select t.relname tbl, string_agg(g.tgname||':'||case when g.tgtype&8>0 then 'D' else '' end||case when g.tgtype&16>0 then 'U' else '' end||case when g.tgtype&4>0 then 'I' else '' end,' ') tr from pg_trigger g join pg_class t on t.oid=g.tgrelid where not tgisinternal and t.relname in('orders','order_lines','drawer_counts','drawer_sessions','drawer_drops','inventory_lots','inventory_adjustments','customers','loyalty_ledger','pos_sale_events','destruction_events','customer_returns','order_events','audit_logs','staff_profiles','ccrs_adjustment_batches') and t.relnamespace='public'::regnamespace group by 1
```

### s2_userwrites

Returned 14 rows.

```sql
select tablename, policyname, cmd, roles::text r, left(qual,80) q, left(with_check,80) wc from pg_policies where schemaname='public' and (tablename in ('gl_accounts','gl_opening_balances','inventory_audit_lines','inventory_audit_sessions','staff_profiles','sick_leave_requests','inbound_email_log','loyalty_signups') )
```

### s2_views

Returned 7 rows.

```sql
select c.relname v, c.relkind::text k, coalesce(array_to_string(c.reloptions,','),'') opt, has_table_privilege('anon',c.oid,'select') anon, has_table_privilege('authenticated',c.oid,'select') auth from pg_class c where relnamespace='public'::regnamespace and relkind in('v','m')
```

## Sales to ledger (chapter 17)

### s3_acct

Returned 84 rows.

```sql
select a.code, a.name, e.code ent, j.source_kind, sum(l.amount_cents) amt, count(*) n from gl_journal_lines l join gl_journals j on j.id=l.journal_id and j.status='posted' join gl_accounts a on a.id=l.account_id join gl_entities e on e.id=l.entity_id group by 1,2,3,4 order by 1,4
```

### s3_byday

Returned 7 rows.

```sql
select (o.placed_at at time zone 'America/Los_Angeles')::date is null as nulls, o.status::text, o.origin::text, count(*) n, sum(o.total_minor_units) tot, min((o.placed_at at time zone 'America/Los_Angeles')::date) mn, max((o.placed_at at time zone 'America/Los_Angeles')::date) mx from orders o where o.placed_at >= '2026-11-01T07:00:00Z' group by 1,2,3 order by n desc
```

### s3_dup

Returned 9 rows.

```sql
select 'dup source_ref' k, count(*)::text v from (select entity_id, source_kind, source_ref from gl_journals where status='posted' and reversed_by_journal_id is null group by 1,2,3 having count(*)>1) z
union all select 'revenue without cogs', count(*)::text from gl_journals r where r.source_kind='pos_sale' and r.source_ref like '%#revenue' and not exists (select 1 from gl_journals c where c.source_ref=replace(r.source_ref,'#revenue','#cogs'))
union all select 'cogs without revenue', count(*)::text from gl_journals r where r.source_kind='pos_sale' and r.source_ref like '%#cogs' and not exists (select 1 from gl_journals c where c.source_ref=replace(r.source_ref,'#cogs','#revenue'))
union all select 'journals for non-completed orders', count(*)::text from gl_journals j left join orders o on o.id::text=split_part(split_part(j.source_ref,':',2),'#',1) where j.source_kind='pos_sale' and (o.id is null or o.status<>'completed')
union all select 'NOT recorded markers', count(*)::text from order_events where event_type='ledger_sale_posted' and note like 'NOT recorded%'
union all select 'left out lines', count(*)::text from order_events where event_type='ledger_sale_posted' and note like '%FLAG left out%'
union all select 'FLAG stock', count(*)::text from order_events where event_type='ledger_sale_posted' and note like '%FLAG stock%'
union all select 'stuck claims', count(*)::text from order_events where event_type='ledger_sale_posted' and note like 'Recording this sale%'
union all select 'customer_returns', count(*)::text||' '||coalesce(min(created_at)::text,'') from customer_returns
```

### s3_ev

Returned 8 rows.

```sql
select event_type, status, count(*) n, min(occurred_at)::date mn, max(occurred_at)::date mx, count(*) filter (where order_id is null) noorder from pos_sale_events group by 1,2 order by 1,2
```

### s3_exc

Returned 9 rows.

```sql
select e.id, e.event_type, e.occurred_at, left(e.exception_reason,220) r, o.order_number, o.status::text, o.total_minor_units, e.recovery_attempts from pos_sale_events e left join orders o on o.id=e.order_id where e.status='exception' and e.event_type='sale' order by 3
```

### s3_med

Returned 6 rows.

```sql
select 'medical_exempt_sales' k, count(*)::text v from medical_exempt_sales union all select 'completed null completed_at', count(*)::text from orders where status='completed' and completed_at is null union all select 'orders w loyalty disc', count(*)::text||' '||coalesce(sum(loyalty_discount_minor_units),0) from orders where status='completed' and loyalty_discount_minor_units>0 union all select 'lines unknown cat', string_agg(distinct coalesce(category,'(null)'),',') from order_lines union all select 'zero price lines', count(*)::text from order_lines where price_minor_units<=0 union all select 'lines after hours', count(*)::text from orders where status='completed' and (extract(hour from completed_at at time zone 'America/Los_Angeles')<8)
```

### s3_rates

Returned 22 rows.

```sql
select 'tax_settings' t, to_jsonb(x)::text j from tax_settings x union all select 'rule', to_jsonb(r)::text from tax_category_rules r
```

### s3_ready

Returned 8 rows.

```sql
select o.order_number, e.payload->>'tenderedCents' tend, (select string_agg(k,',') from jsonb_object_keys(e.payload) k) keys, e.device_id is not null dev, e.resolved_at, (select count(*) from inventory_adjustments a where a.note ilike '%'||o.order_number||'%') adj, (select string_agg(event_type,',') from order_events v where v.order_id=o.id) evs, (select o2.order_number from orders o2 where o2.status='completed' and o2.total_minor_units=o.total_minor_units and o2.id<>o.id and o2.placed_at between o.placed_at - interval '20 min' and o.placed_at+interval '45 min' limit 1) twin from pos_sale_events e join orders o on o.id=e.order_id where e.status='exception' and e.event_type='sale'
```

### s3_readylines

Returned 26 rows.

```sql
select o.order_number, l.product_name, l.quantity, l.price_minor_units, i.lot_code, i.expires_on::text exp, i.created_at::date lot_created, i.on_hand_qty from orders o join order_lines l on l.order_id=o.id left join inventory_lots i on i.pos_product_key=l.product_id where o.status='ready' and o.origin='register' order by 1
```

### s3_ref

Returned 4 rows.

```sql
select source_ref, left(memo,100) memo, idempotency_key from gl_journals where source_kind='pos_sale' order by created_at desc limit 4
```

### s3_refj

Returned 0 rows.

```sql
select j.source_kind, j.source_ref, j.memo, j.status, j.journal_date from gl_journals j where j.source_ref ilike '%return%' or j.source_ref ilike '%refund%' or j.memo ilike '%refund%' or j.memo ilike '%return%' limit 30
```

### s3_retsum

Returned 2 rows.

```sql
select to_char(created_at at time zone 'America/Los_Angeles','YYYY-MM') m, count(*) n, sum(refund_minor_units) refund, sum(excise_minor) excise, sum(sales_tax_minor) tax, count(*) filter (where disposition='restock') restock, count(*) filter (where correction_status='exported') exported from customer_returns group by 1 order by 1
```

### s3_returns

Returned 21 rows.

```sql
select r.*  from (select to_jsonb(x) - 'customer_name' as j from customer_returns x order by created_at) r
```

### s3_sample

Returned 0 rows.

```sql
select j.source_kind, j.source_ref, j.memo, a.code, a.name, l.amount_cents, l.description from gl_journals j join gl_journal_lines l on l.journal_id=j.id join gl_accounts a on a.id=l.account_id where j.id in (select id from gl_journals where source_kind like '%order%' and status='posted' order by journal_date desc limit 2) order by j.id, l.line_no
```

### s3_src

Returned 5 rows.

```sql
select j.source_kind, j.status, count(*) n, min(j.journal_date) mn, max(j.journal_date) mx, sum(z.dr) debits, count(*) filter (where z.net<>0) unbal, count(*) filter (where j.reversed_by_journal_id is not null or j.reverses_journal_id is not null) rev from gl_journals j left join lateral (select sum(amount_cents) filter (where amount_cents>0) dr, sum(amount_cents) net from gl_journal_lines l where l.journal_id=j.id) z on true group by 1,2 order by 1,2
```

### s3_tie1

Returned 1 row.

```sql
with o as (select id, total_minor_units t, estimated_tax_minor_units tax, subtotal_minor_units sub, savings_minor_units sav, loyalty_discount_minor_units loy, (coalesce(completed_at,placed_at) at time zone 'America/Los_Angeles')::date d from orders where status='completed' and placed_at>='2026-11-01T07:00:00Z'),
l as (select order_id, sum(price_minor_units*quantity) lt from order_lines group by 1),
g as (select split_part(split_part(source_ref,':',2),'#',1)::uuid oid, j.journal_date, sum(case when a.code='10110' then amount_cents end) till, -sum(case when a.code='32000' then amount_cents end) exc, -sum(case when a.code='32100' then amount_cents end) st, -sum(case when a.code like '50%' then amount_cents end) rev from gl_journals j join gl_journal_lines x on x.journal_id=j.id join gl_accounts a on a.id=x.account_id where j.source_kind='pos_sale' and j.source_ref like '%#revenue' and j.status='posted' group by 1,2)
select count(*) orders, sum(o.t) order_total, sum(l.lt) line_total, count(*) filter (where o.t<>l.lt) order_ne_lines, sum(o.tax) order_tax, sum(o.sub) order_sub, count(*) filter (where o.sub+o.tax<>o.t) sub_tax_ne_total, sum(g.till) till, sum(g.exc) exc, sum(g.st) st, sum(g.rev) rev, count(*) filter (where g.oid is null) unposted, count(*) filter (where g.till<>o.t) till_ne, count(*) filter (where g.journal_date<>o.d) date_ne, count(*) filter (where abs(coalesce(g.exc,0)+g.st-o.tax)>0) tax_ne, sum(abs(coalesce(g.exc,0)+g.st-o.tax)) tax_absdiff, max(abs(coalesce(g.exc,0)+g.st-o.tax)) tax_max from o left join l on l.order_id=o.id left join g on g.oid=o.id
```

### s3_x24

Returned 1 row.

```sql
select e.occurred_at, left(e.exception_reason,900) r, e.payload->'totals' tot, e.payload->'tender' ten from pos_sale_events e where e.status='exception' and e.event_type='sale' and e.order_id is null
```

## Drawers and cash (chapter 18)

### s4_accts

Returned 11 rows.

```sql
select a.mask,left(a.name,30) nm,a.role,a.owner_code,a.books_entity,a.sage_cash_account sc,a.active,a.balances_updated_at::date bu,count(t.*) n,count(t.gl_journal_id) booked,min(t.date) d0,max(t.date) d1 from plaid_accounts a left join plaid_transactions t on t.account_id=a.account_id group by 1,2,3,4,5,6,7,8 order by 1
```

### s4_atm

Returned 1 row.

```sql
select terminal_id, count(*) n, min(settlement_date) a, max(settlement_date) b, sum(terminal_transaction_cents) tx, sum(surcharge_cents) sur, sum(settlement_total_cents) tot from atm_settlements where settlement_date>='2026-11-01' group by 1
```

### s4_atmsample

Returned 2 rows.

```sql
select j.entity_id=(select id from gl_entities where code='atm') atm, a.code,l.amount_cents,l.description from gl_journals j join gl_journal_lines l on l.journal_id=j.id join gl_accounts a on a.id=l.account_id where j.source_ref like 'atm-settle%' limit 2
```

### s4_audit

Returned 2 rows.

```sql
select action,count(*) n,max(created_at)::date d from audit_logs where action like 'books.%' and created_at>='2026-11-01' group by 1 order by 2 desc
```

### s4_bagcols

Returned 38 rows.

```sql
select column_name, data_type from information_schema.columns where table_schema='public' and table_name='deposit_bags'
```

### s4_bags

Returned 25 rows.

```sql
select b.bag_no, b.business_day d, b.status st, b.amount_minor amt, b.night_count_minor nc, b.morning_count_minor mc, b.banked_on bk, b.seal_journal_id is not null sj, b.created_at::date cr from deposit_bags b order by b.business_day, b.created_at
```

### s4_bagsall

Returned 1 row.

```sql
select count(*) n,min(created_at),max(created_at) from deposit_bags
```

### s4_bank

Returned 8 rows.

```sql
select split_part(j.source_ref,':',1) ref, j.status, count(*) n, min(j.journal_date) mn, max(j.journal_date) mx, a.code, sum(l.amount_cents) amt from gl_journals j join gl_journal_lines l on l.journal_id=j.id join gl_accounts a on a.id=l.account_id where j.source_kind='bank' group by 1,2,6 order by 1,2,6
```

### s4_bankdep

Returned 84 rows.

```sql
select a.mask,t.date,left(t.name,45) nm,t.amount_cents c,t.gl_journal_id is not null b from plaid_transactions t join plaid_accounts a on a.account_id=t.account_id where a.role is not null and t.amount_cents<0 and t.date>='2026-10-28' and coalesce(t.removed,false)=false and a.mask not in ('7977','1268') and t.amount_cents<-50000 order by t.date
```

### s4_drop_month

Returned 4 rows.

```sql
select destination, date_trunc('month',dropped_at at time zone 'America/Los_Angeles')::date m, count(*) n, sum(amount_minor) a from drawer_drops group by 1,2 order by 1,2
```

### s4_drops

Returned 2 rows.

```sql
select destination, count(*) n, sum(amount_minor) amt, count(*) filter (where witnessed_by is null) nowit from drawer_drops group by 1
```

### s4_gltill

Returned 86 rows.

```sql
select a.code,a.name,j.source_kind,split_part(j.source_ref,':',1) k,j.status,count(distinct j.id) n,sum(l.amount_cents) amt from gl_journal_lines l join gl_journals j on j.id=l.journal_id join gl_accounts a on a.id=l.account_id where a.code in ('10100','10110','10120','10130','10200','10400','10410') or a.name ilike '%over%short%' or a.name ilike '%vault%' or a.name ilike '%atm%' or a.name ilike '%till%' or a.name ilike '%transit%' group by 1,2,3,4,5 order by 1,3,5
```

### s4_jkinds

Returned 7 rows.

```sql
select j.source_kind, regexp_replace(split_part(j.source_ref,':',1),'[0-9]{6,}.*|^GF.*|^WA.*|^M0.*|^DEL.*|^01M.*','X') k, j.status, count(*) n, min(j.journal_date) d0,max(j.journal_date) d1 from gl_journals j group by 1,2,3 order by 1,2
```

### s4_loadcols

Returned 6 rows.

```sql
select table_name,string_agg(column_name,',') c from information_schema.columns where table_schema='public' and table_name in ('atm_cash_loads','atm_reconciliation','safe_counts','gl_posting_templates','gl_bank_matches','gl_account_rules') group by 1
```

### s4_loads

Returned 4 rows.

```sql
select 'loads '||coalesce(source,'?') t, count(*) n, sum(cash_load_cents) a, min(load_date)::text d0, max(load_date)::text d1 from atm_cash_loads where load_date>='2026-11-01' group by source union all select 'loans_'||status,count(*),sum(amount_minor),min(taken_at)::text,max(taken_at)::text from employee_product_loans group by status union all select 'atmpull bags',count(*),sum(atm_pull_minor),min(business_day)::text,max(business_day)::text from deposit_bags where atm_pull_minor>0
```

### s4_plaidcols

Returned 5 rows.

```sql
select table_name, string_agg(column_name,',' order by ordinal_position) c from information_schema.columns where table_schema='public' and table_name in ('plaid_transactions','plaid_accounts','drawer_drops','employee_product_loans','atm_drops','atm_settlements','atm_terminal_days') group by 1
```

### s4_refs

Returned 8 rows.

```sql
select source_ref, status, memo from gl_journals where source_kind='bank' order by random() limit 8
```

### s4_rounding

Returned 3 rows.

```sql
select status, payload->>'paymentMethod' pm, count(*) n, sum((payload->>'totalMinor')::bigint) tot, sum(coalesce((payload->'rounding'->>'adjustmentMinor')::bigint,0)) rnd, count(*) filter (where payload->>'drawerSessionId' is null) nodrawer, sum(case when payload->>'drawerSessionId' is null then (payload->>'totalMinor')::bigint else 0 end) nodrawertot from pos_sale_events where event_type='sale' group by 1,2
```

### s4_safe

Returned 3 rows.

```sql
select business_day,count_window,total_minor,expected_minor,variance_minor from safe_counts order by counted_at desc limit 8
```

### s4_sess

Returned 211 rows.

```sql
with ev as (select payload->>'drawerSessionId' sid,
 sum(case when status='processed' and payload->>'paymentMethod'='cash' then (payload->>'totalMinor')::bigint+coalesce((payload->'rounding'->>'adjustmentMinor')::bigint,0) else 0 end) cash,
 sum(case when status='processed' then coalesce((payload->'rounding'->>'adjustmentMinor')::bigint,0) else 0 end) rnd,
 sum(case when status='exception' then (payload->>'totalMinor')::bigint else 0 end) exc,
 sum(case when payload->>'paymentMethod'<>'cash' then 1 else 0 end) noncash,
 count(*) filter (where status='pending') pend, count(*) n
 from pos_sale_events where event_type='sale' group by 1),
dr as (select session_id, sum(amount_minor) d from drawer_drops group by 1),
rf as (select refund_drawer_session_id sid, sum(refund_minor_units) r from customer_returns where refund_paid_from='drawer' group by 1)
select left(s.id::text,8) id, s.business_day d, s.status st, s.opening_count_minor op, coalesce(s.reconciled_count_minor,s.closing_count_minor) cnt, s.expected_close_minor ex, s.over_short_minor os, s.cash_sales_minor cs, s.refunds_paid_minor rp, ev.cash evc, ev.rnd, ev.exc, coalesce(dr.d,0) dr, coalesce(rf.r,0) rf, ev.n, ev.pend, ev.noncash nc, j.status js
from drawer_sessions s left join ev on ev.sid=s.id::text left join dr on dr.session_id=s.id left join rf on rf.sid=s.id left join gl_journals j on j.source_ref='till-close:'||s.id::text
order by s.business_day, s.opened_at
```

### s4_tabs

Returned 9 rows.

```sql
select j.status, a.code,a.name,sum(l.amount_cents) amt,count(distinct j.id) n from pos_sale_events e join gl_journals j on j.source_ref='order:'||e.order_id::text||'#revenue' join gl_journal_lines l on l.journal_id=j.id join gl_accounts a on a.id=l.account_id where e.payload->>'paymentMethod'='employee_tab' group by 1,2,3
```

### s4_tpl

Returned 7 rows.

```sql
select t.code,e.code ent,t.is_active,t.approved_by is not null appr,t.tol_abs_cents tol,t.tol_milli_pct pct,t.max_autopost_cents mx,t.effective_from ef from gl_posting_templates t join gl_entities e on e.id=t.entity_id order by 1
```

## Inventory and COGS (chapter 19)

### s5_adj

Returned 7 rows.

```sql
select reason, count(*) n, sum(qty_delta)::numeric(12,1) q, sum(a.qty_delta*coalesce(l.unit_cost_minor_units,0))::bigint v, min(a.created_at)::date d0,max(a.created_at)::date d1 from inventory_adjustments a join inventory_lots l on l.id=a.lot_id where a.created_at>='2026-11-01T07:00Z' group by 1 order by 2 desc
```

### s5_adj2

Returned 9 rows.

```sql
select a.reason, coalesce((m.received_at>='2026-11-02'),false) post,count(*) n, sum(a.qty_delta*coalesce(l.unit_cost_minor_units,0))::bigint v, sum(case when a.qty_delta>0 then a.qty_delta*coalesce(l.unit_cost_minor_units,0) else 0 end)::bigint up from inventory_adjustments a join inventory_lots l on l.id=a.lot_id left join inbound_manifests m on m.id=l.manifest_id where a.created_at>='2026-11-01T07:00Z' group by 1,2 order by 1
```

### s5_adjnotes

Returned 40 rows.

```sql
select a.reason, left(a.note,60) nt, count(*) n, sum(a.qty_delta)::numeric(12,1) q, sum(a.qty_delta*coalesce(l.unit_cost_minor_units,0))::bigint v, min(a.created_at)::date d0 from inventory_adjustments a join inventory_lots l on l.id=a.lot_id where a.reason in ('count','shrink','damage','other') and a.created_at>='2026-11-01T07:00Z' group by 1,2 order by 3 desc limit 40
```

### s5_cogs

Returned 1 row.

```sql
select sum(l.amount_cents) filter (where a.code like '60%' and a.code<>'60900') cogs, sum(l.amount_cents) filter (where a.code like '20%' and a.code<>'20800') inv, count(distinct j.id) from gl_journal_lines l join gl_journals j on j.id=l.journal_id join gl_accounts a on a.id=l.account_id where j.source_ref like '%#cogs'
```

### s5_dest

Returned 45 rows.

```sql
select a.code,a.name,sum(l.amount_cents) amt, count(distinct j.id) n from gl_journal_lines l join gl_journals j on j.id=l.journal_id join gl_accounts a on a.id=l.account_id where j.status='posted' group by 1,2 having a.code>='30000' or a.code like '1%' order by 1
```

### s5_destr

Returned 36 rows.

```sql
select column_name from information_schema.columns where table_name='destruction_events' and table_schema='public'
```

### s5_dev

Returned 1 row.

```sql
select status, count(*) n, sum(quantity) q, sum(held_qty_reserved) held, min(created_at)::date a, max(created_at)::date b, count(adjustment_id) adj from destruction_events group by 1
```

### s5_glinv

Returned 53 rows.

```sql
select a.code,a.name,j.source_kind,case when j.source_ref like '%#cogs' then 'cogs' when j.source_ref like '%#receipt' then 'receipt' else 'bill' end k,j.status,sum(l.amount_cents) amt from gl_journal_lines l join gl_journals j on j.id=l.journal_id join gl_accounts a on a.id=l.account_id where a.code like '20%' group by 1,2,3,4,5 order by 1,4
```

### s5_invgap

Returned 15 rows.

```sql
select m.manifest_number,m.vendor_label,m.accepted_at::date d,m.invoice_total_minor inv,m.invoice_adjustments_minor adj,(select sum(coalesce(l.received_qty,0)*coalesce(l.unit_cost_minor_units,0))::bigint from inventory_lots l where l.manifest_id=m.id and l.status<>'rejected') lc, (select -sum(gl.amount_cents) from gl_journals j join gl_journal_lines gl on gl.journal_id=j.id join gl_accounts a on a.id=gl.account_id where j.source_ref='manifest:'||m.manifest_number and a.code='30000') ap from inbound_manifests m where m.received_at>='2026-11-02' and m.status='accepted' and m.invoice_total_minor is distinct from (select sum(coalesce(l.received_qty,0)*coalesce(l.unit_cost_minor_units,0))::bigint from inventory_lots l where l.manifest_id=m.id and l.status<>'rejected') order by 3
```

### s5_lots

Returned 3 rows.

```sql
select status,count(*) n, sum(on_hand_qty)::numeric(12,1) q, sum(on_hand_qty*coalesce(unit_cost_minor_units,0))::bigint val, count(*) filter (where on_hand_qty<0) neg, count(*) filter (where unit_cost_minor_units is null and on_hand_qty>0) nocost, count(*) filter (where unit_cost_minor_units=0 and on_hand_qty>0) zc from inventory_lots group by 1 order by 1
```

### s5_man

Returned 5 rows.

```sql
select status,count(*) n, count(*) filter (where received_at is null) nr, min(created_at)::date a,max(created_at)::date b from inbound_manifests group by 1
```

### s5_man2

Returned 3 rows.

```sql
select m.status, m.gl_journal_id is not null posted, m.received_at>='2026-11-02' post_cut, count(*) n, sum(m.invoice_total_minor) inv, sum((select sum(coalesce(l.received_qty,0)*coalesce(l.unit_cost_minor_units,0)) from inventory_lots l where l.manifest_id=m.id and l.status<>'rejected'))::bigint lotcost from inbound_manifests m where m.received_at is not null group by 1,2,3 order by 3,1,2
```

### s5_ret2

Returned 2 rows.

```sql
select r.disposition, count(*) n, count(r.adjustment_id) adj, count(r.destruction_event_id) de, count(*) filter (where d.status='completed') de_done, count(*) filter (where d.adjustment_id is not null) de_adj, sum(r.quantity) q from customer_returns r left join destruction_events d on d.id=r.destruction_event_id group by 1
```

### s5_roll

Returned 3 rows.

```sql
with lots as (select l.id,l.received_qty,l.on_hand_qty,l.held_qty,l.unit_cost_minor_units c,l.created_at,(m.received_at>='2026-11-02') post from inventory_lots l left join inbound_manifests m on m.id=l.manifest_id)
select post,count(*) n,sum(received_qty*c)::bigint rec,sum(on_hand_qty*c)::bigint oh,sum(coalesce(held_qty,0)*c)::bigint held from lots group by 1
```

### s5_topup

Returned 11 rows.

```sql
select case when a.note like 'Auto top-up%' then 'topup' when a.note like 'R50 Oct-30%' then 'oct30' else 'other: '||coalesce(left(a.note,40),'(none)') end k, coalesce((m.received_at>='2026-11-02'),false) post, count(*) n, count(distinct substring(a.note from 'sale ([0-9a-f-]{36})')) sales, sum(a.qty_delta)::numeric(12,1) q, sum(a.qty_delta*coalesce(l.unit_cost_minor_units,0))::bigint v from inventory_adjustments a join inventory_lots l on l.id=a.lot_id left join inbound_manifests m on m.id=l.manifest_id where a.reason='count' and a.created_at>='2026-11-01T07:00Z' group by 1,2 order by 3 desc limit 30
```

### s5_unposted

Returned 5 rows.

```sql
select m.manifest_number,m.vendor_label,m.accepted_at::date d,m.invoice_total_minor inv,(select string_agg(j.source_ref||' '||j.status||' '||j.journal_date,'; ') from gl_journals j where j.source_ref like '%'||m.manifest_number||'%') js,(select sum(coalesce(l.received_qty,0)*coalesce(l.unit_cost_minor_units,0))::bigint from inventory_lots l where l.manifest_id=m.id and l.status<>'rejected') lc from inbound_manifests m where m.received_at>='2026-11-02' and m.status='accepted' and (select count(*) from gl_journals j where j.source_ref in ('manifest:'||m.manifest_number, m.manifest_number||'#receipt'))<>2
```

## Bank and cards (chapter 20)

### s6_1268

Returned 25 rows.

```sql
select left(coalesce(t.merchant_name,t.name),34) nm,count(*) n,sum(t.amount_cents) c from plaid_transactions t join plaid_accounts a on a.account_id=t.account_id where a.mask='1268' and t.date>='2026-11-01' and t.amount_cents>0 and coalesce(t.removed,false)=false group by 1 order by 3 desc limit 25
```

### s6_alloc

Returned 1 row.

```sql
select r.category, r.match_value, r.entity, r.n from (select 'x' category,'x' match_value,'x' entity,1 n) r
```

### s6_chk

Returned 2 rows.

```sql
select case when date<'2026-12-01' then 'nov' else 'dec' end m,count(*) n,sum(t.amount_cents) c from plaid_transactions t join plaid_accounts a on a.account_id=t.account_id where a.mask='6048' and t.date>='2026-11-01' and t.name ilike 'check %' group by 1
```

### s6_citi

Returned 21 rows.

```sql
select left(coalesce(t.merchant_name,t.name),40) nm,count(*) n,sum(t.amount_cents) c,max(t.date) d from plaid_transactions t join plaid_accounts a on a.account_id=t.account_id where a.mask='7977' and t.date>='2026-11-01' and coalesce(t.removed,false)=false group by 1 order by 3 desc limit 60
```

### s6_citipay

Returned 40 rows.

```sql
select a.mask,t.date,left(t.name,50) nm,t.amount_cents c from plaid_transactions t join plaid_accounts a on a.account_id=t.account_id where ((a.mask in ('1268','7977') and t.amount_cents<0) or (a.mask='6048' and t.name ilike '%citi card%')) and t.date>='2026-06-01' and coalesce(t.removed,false)=false order by t.date
```

### s6_cols

Returned 11 rows.

```sql
select table_name, column_name from information_schema.columns where table_schema='public' and ((table_name='gl_journal_lines') or (table_name='vendor_manifest_payments' and column_name like '%date%')) order by 1,2
```

### s6_cols2

Returned 2 rows.

```sql
select table_name, string_agg(column_name, ',') cols from information_schema.columns where table_schema='public' and table_name in ('crypto_balances','audit_logs') group by 1
```

### s6_ents

Returned 4 rows.

```sql
select code,name,tax_form from gl_entities
```

### s6_lines

Returned 507 rows.

```sql
select t.transaction_id id, a.mask, a.role, a.books_entity books, t.date, t.amount_cents cents, t.name, t.merchant_name m, t.pending, t.personal_finance_category_detailed cat from plaid_transactions t join plaid_accounts a on a.account_id=t.account_id where t.date>='2026-11-01' and not t.removed and a.mask in ('6048','6228','7977','1268') order by t.date
```

### s6_misc

Returned 9 rows.

```sql
select 'manual_loans' k, count(*)::text v from manual_loans union all select 'match', count(*)::text from gl_bank_matches union all select 'events', (select string_agg(event_type||' '||status||' '||n, '; ') from (select event_type,status,count(*) n from pos_sale_events group by 1,2) z) union all select 'cutover', (select cutover_date::text from gl_conversion_config where id=1) union all select 'open bal', (select count(*)::text||' '||coalesce(sum(amount_cents),0)::text from gl_opening_balances) union all select 'recons', (select count(*)::text from gl_bank_reconciliations) union all select 'periods', (select string_agg(status||':'||n,' ') from (select status,count(*) n from gl_periods group by 1) z) union all select 'void audits', (select count(*)::text from audit_logs where action='register.sale_voided') union all select 'offline void audits', (select count(*)::text from audit_logs where action='register.sale_voided' and after_json->>'clientUuid' is not null)
```

### s6_nc

Returned 0 rows.

```sql
select i.status, count(*) n, min(i.invoice_date)::text a, max(i.invoice_date)::text b, sum(i.total_minor_units) cents, count(gl_journal_id) booked from noncannabis_invoices i group by 1
```

### s6_ncadj

Returned 1 row.

```sql
select reason, count(*) n, sum(qty_delta) q, sum(qty_delta*coalesce(unit_cost_minor_units,0)) cents, count(*) filter (where unit_cost_minor_units is null) nocost, min(created_at)::date::text a, max(created_at)::date::text b from noncannabis_adjustments group by 1
```

### s6_out

Returned 25 rows.

```sql
select case when t.amount_cents>0 then 'out' else 'in' end dir, left(regexp_replace(t.name,'[0-9#*]{3,}.*',''),34) nm, count(*) n, sum(t.amount_cents) a, min(t.date) d0,max(t.date) d1 from plaid_transactions t join plaid_accounts a on a.account_id=t.account_id where a.mask='6048' and t.date>='2026-11-01' and coalesce(t.removed,false)=false group by 1,2 order by 1,4 desc
```

### s6_rules

Returned 0 rows.

```sql
select r.match_kind,r.match_value,a.code,a.name,e.code ent,r.cost_class,r.active,r.times_applied from gl_account_rules r join gl_accounts a on a.id=r.account_id left join gl_entities e on e.id=r.entity_id order by 2
```

### s6_sage

Returned 1 row.

```sql
select count(*) n from gl_account_rules
```

### s6_vpay

Returned 0 rows.

```sql
select payment_method,count(*) n,sum(amount_minor_units) c,min(created_at)::date d0,max(created_at)::date d1 from vendor_manifest_payments group by 1
```

## Payroll (chapter 21)

### s7_alloc

Returned 1 row.

```sql
select count(*) n from gl_payroll_allocations
```

### s7_brk

Returned 1 row.

```sql
select count(*) shifts, count(*) filter (where h>5) over5 from (select extract(epoch from clock_out_at-clock_in_at)/3600 h from time_punches where punch_kind='work' and clock_in_at>='2026-11-01') x
```

### s7_counts

Returned 1 row.

```sql
select (select count(*) from payroll_runs) runs,(select count(*) from payroll_run_lines) lines,(select count(*) from payroll_ytd_accumulators) ytd,(select count(*) from wage_orders where status='active') orders,(select count(*) from time_punches where clock_in_at>='2026-11-01') punches,(select count(*) from time_punches where clock_out_at is null and clock_in_at < now()-interval '20 hours') open_old,(select count(*) from employee_w4 where is_current) w4s
```

### s7_emp

Returned 1 row.

```sql
select count(*) active, count(*) filter (where wa_cares_exempt) wacares_exempt, count(*) filter (where date_of_birth is null) no_dob, count(*) filter (where ssn_full is null) no_ssn, count(*) filter (where soc_code is null) no_soc, count(*) filter (where home_street is null) no_addr, count(*) filter (where gl_shareholder_id is not null) shareholders, count(*) filter (where flsa_status is null) no_flsa, count(*) filter (where not exists (select 1 from employee_w4 w where w.employee_id=e.id and w.is_current)) no_w4, count(*) filter (where bank_routing is null) no_bank, count(*) filter (where w2_last_name is null) no_w2name from employees e where active
```

### s7_kinds

Returned 10 rows.

```sql
select punch_kind,source,count(*) n,min(clock_in_at)::date f,max(clock_in_at)::date l from time_punches group by 1,2
```

### s7_long

Returned 7 rows.

```sql
select (clock_in_at at time zone 'America/Los_Angeles')::timestamp(0) i,(clock_out_at at time zone 'America/Los_Angeles')::timestamp(0) o,punch_kind,source,round(extract(epoch from clock_out_at-clock_in_at)/3600,2) h from time_punches where clock_in_at>='2026-11-01' and clock_out_at-clock_in_at>interval '11 hours' order by 1
```

### s7_ot

Returned 9 rows.

```sql
with w as (select employee_id, date_trunc('week',clock_in_at at time zone 'America/Los_Angeles')::date wk, sum(extract(epoch from clock_out_at-clock_in_at))/3600 h from time_punches where clock_in_at>='2026-11-01' and punch_kind='work' group by 1,2) select wk,count(*) emps,round(sum(h),2) hrs,count(*) filter (where h>40) over40,round(coalesce(sum(h-40) filter (where h>40),0),2) othrs from w group by 1 order by 1
```

### s7_pay

Returned 2 rows.

```sql
select count(*) n,basis,pay_frequency,count(*) filter (where hourly_rate_milli_cents<1773000) below_2027_min,count(*) filter (where hourly_rate_milli_cents<1713000) below_2026_min,count(*) filter (where cogs_split_basis_points is not null) splits,string_agg(distinct labor_role_code,',') roles from employee_pay p join employees e on e.id=p.employee_id and e.active where p.is_current group by 2,3
```

### s7_per

Returned 52 rows.

```sql
select p.id is not null ok,p.label,p.start_date,p.end_date,p.pay_date,p.pay_frequency,p.status,p.tax_year from pay_periods p order by start_date
```

### s7_punch

Returned 8 rows.

```sql
with x as (select p.start_date,p.label,t.* from time_punches t join pay_periods p on (t.clock_in_at at time zone 'America/Los_Angeles')::date between p.start_date and p.end_date where t.clock_in_at>='2026-11-01')
select label,punch_kind,count(*) n,count(distinct employee_id) emps,round(sum(extract(epoch from clock_out_at-clock_in_at))/3600,2) hrs,round(sum(minutes)/60.0,2) mins_hrs,count(*) filter (where clock_out_at is null) open,max(extract(epoch from clock_out_at-clock_in_at)/3600)::numeric(6,2) longest from x group by 1,2 order by 1,2
```

### s7_rates

Returned 0 rows.

```sql
select agency,rate_year,revision,total_rate,part_a,part_b,notice_date from payroll_rate_notices order by 1,2
```

### s7_roles

Returned 5 rows.

```sql
select job_role,flsa_status,employee_type,employment_status,count(*) n, count(*) filter (where active) act from employees group by 1,2,3,4
```

### s7_sick

Returned 0 rows.

```sql
select entry_kind,count(*) n,sum(minutes) mins,min(entry_date) f,max(entry_date) l,count(distinct employee_id) emps from sick_leave_ledger group by 1
```

### s7_split

Returned 9 rows.

```sql
select p.labor_role_code,p.cogs_split_basis_points,p.basis,p.effective_from,count(*) n from employee_pay p join employees e on e.id=p.employee_id and e.active where p.is_current group by 1,2,3,4 order by 1
```

## Taxes (chapter 22)

### s8_atm

Returned 4 rows.

```sql
select to_char(j.journal_date,'YYYY-MM') m, a.code, sum(l.amount_cents) from gl_journal_lines l join gl_journals j on j.id=l.journal_id join gl_accounts a on a.id=l.account_id join gl_entities e on e.id=j.entity_id where e.code='atm' and j.status='posted' group by 1,2 order by 1,2
```

### s8_bankgov

Returned 14 rows.

```sql
select a.mask, t.date, t.amount_cents, coalesce(t.merchant_name,t.name) nm from plaid_transactions t join plaid_accounts a on a.account_id=t.account_id where t.date>='2026-10-15' and not t.removed and (t.name ~* 'LIQUOR|WSLCB|DEPT REV|OF REV|WA DEPT|CANNABIS B|IRS|USATAX|EMPLOYMENT SEC|ESD|LABOR|L&I|LCB') order by t.date
```

### s8_calcols

Returned 3 rows.

```sql
select table_name, string_agg(column_name, ',' order by ordinal_position) cols from information_schema.columns where table_schema='public' and table_name in ('tax_settings','compliance_obligations','compliance_calendar_items','excise_returns','tax_filings','gl_assets','gl_fixed_assets','gl_shareholders','gl_tax_adjustments','gl_periods') group by 1
```

### s8_checks

Returned 2 rows.

```sql
select a.mask, t.date, t.amount_cents, t.name from plaid_transactions t join plaid_accounts a on a.account_id=t.account_id where t.date>='2026-10-15' and not t.removed and t.amount_cents in (6209332,6128255,1669369,3500000)  order by t.date
```

### s8_excisedrafts

Returned 3 rows.

```sql
select 'draft' k, report_year y, report_month m, to_jsonb(d)-'signature_data' j from excise_return_drafts d union all select 'batch', report_year, report_month, to_jsonb(b) from excise_return_batches b order by 1,2,3
```

### s8_large

Returned 7 rows.

```sql
select table_name, string_agg(column_name, ',' order by ordinal_position) cols from information_schema.columns where table_schema='public' and table_name in ('customer_returns','equipment_assets','gl_fixed_assets_summary','accounting_settings','gl_approval_policy','obligation_waivers','compliance_reminder_log') group by 1
```

### s8_ledgertax

Returned 115 rows.

```sql
select to_char(j.journal_date,'YYYY-MM') m, a.code, a.name, a.type, sum(l.amount_cents) amt from gl_journal_lines l join gl_journals j on j.id=l.journal_id join gl_accounts a on a.id=l.account_id where j.status='posted' and j.source_kind='pos_sale' group by 1,2,3,4 order by 1,2
```

### s8_monthly

Returned 36 rows.

```sql
select to_char(o.completed_at at time zone 'America/Los_Angeles','YYYY-MM') m, l.category, count(distinct o.id) n, sum(l.price_minor_units*l.quantity) gross from orders o join order_lines l on l.order_id=o.id where o.completed_at>='2026-11-01' and o.status='completed' group by 1,2 order by 1,2
```

### s8_novret

Returned 2 rows.

```sql
select to_char(created_at at time zone 'America/Los_Angeles','YYYY-MM') m, count(*) n, sum(refund_minor_units) refund, sum(excise_minor) ex, sum(sales_tax_minor) st, count(*) filter (where excise_minor is null) nullex from customer_returns group by 1 order by 1
```

### s8_paybasis

Returned 6 rows.

```sql
select ep.basis, ep.pay_frequency, ep.labor_role_code, ep.cogs_split_basis_points, count(*) n, count(*) filter (where ep.annual_salary_cents is not null) with_salary from employee_pay ep join employees e on e.id=ep.employee_id where ep.is_current and e.active group by 1,2,3,4
```

### s8_plaidcols

Returned 20 rows.

```sql
select column_name from information_schema.columns where table_name='plaid_transactions' order by ordinal_position
```

### s8_settings

Returned 1 row.

```sql
select excise_rate_bps, state_sales_rate_bps, local_sales_rate_bps, bo_retailing_rate_millionths, bo_service_rate_millionths, tax_base_mode, medical_endorsement, updated_at from tax_settings
```

### s8_status

Returned 6 rows.

```sql
select e.code ent, j.source_kind, j.status, count(*) n, min(j.journal_date) d0, max(j.journal_date) d1 from gl_journals j join gl_entities e on e.id=j.entity_id group by 1,2,3 order by 1,2,3
```

### s8_taxbal

Returned 4 rows.

```sql
select e.code, a.code acct, a.name, to_char(j.journal_date,'YYYY-MM') m, j.status, count(*) n, sum(l.amount_cents)::bigint net from gl_journal_lines l join gl_journals j on j.id=l.journal_id join gl_accounts a on a.id=l.account_id join gl_entities e on e.id=j.entity_id where a.code like '32%' or a.code like '31%' or a.code like '75%' group by 1,2,3,4,5 order by 1,2,4
```

## Ledger (chapter 23)

### s9_inv

Returned 9 rows.

```sql
select 'gap_or_dup_no' k, count(*)::text v from (select entity_id, count(*) c, max(journal_no) m, min(journal_no) mi, count(distinct journal_no) d from gl_journals where status='posted' group by 1 having count(*)<>max(journal_no)-min(journal_no)+1 or count(*)<>count(distinct journal_no)) x
union all select 'line_entity_mismatch', count(*)::text from gl_journal_lines l join gl_journals j on j.id=l.journal_id where l.entity_id<>j.entity_id
union all select 'posted_future', count(*)::text from gl_journals where status='posted' and journal_date>current_date
union all select 'dup_source_ref', count(*)::text from (select source_ref from gl_journals where status in('draft','posted') and source_ref is not null group by source_ref, entity_id having count(*)>1) y
union all select 'null_lines', count(*)::text from gl_journals j where not exists(select 1 from gl_journal_lines l where l.journal_id=j.id)
union all select 'periods', string_agg(fy||':'||n||':'||s, ' ') from (select fiscal_year fy, status s, count(*) n from gl_periods group by 1,2 order by 1) p
union all select 'acct_wrong_books', count(*)::text from gl_journal_lines l join gl_accounts a on a.id=l.account_id join gl_entities e on e.id=l.entity_id where a.allowed_entity_codes is not null and not (e.code = any(a.allowed_entity_codes))
union all select 'cost_class_missing', count(*)::text from gl_journal_lines l join gl_accounts a on a.id=l.account_id where a.requires_cost_class and l.cost_class is null
union all select 'before_cutover', count(*)::text from gl_journals where journal_date<'2026-11-01'
```

### s9_state

Returned 9 rows.

```sql
select j.status, j.source_kind, to_char(j.journal_date,'YYYY-MM') m, count(distinct j.id) n, sum(l.amount_cents) net, sum(greatest(l.amount_cents,0)) dr from gl_journals j join gl_journal_lines l on l.journal_id=j.id group by 1,2,3 order by 1,2,3
```

### s9_unbal

Returned 1 row.

```sql
select count(*) n from (select journal_id from gl_journal_lines group by 1 having sum(amount_cents)<>0) x
```

## CCRS (chapter 24)

### s10_ent

Returned 138 rows.

```sql
select env, file_type, state, source, count(*) n from ccrs_filed_entities group by 1,2,3,4 order by 1,2,3,4
```

### s10_files

Returned 39 rows.

```sql
select env, file_type, state, count(*) n, sum(number_records) recs, min(emitted_at)::date a, max(emitted_at)::date b from ccrs_files group by 1,2,3 order by 1,2,3
```

### s10_files2

Returned 9 rows.

```sql
select file_name, state, number_records, (emitted_at at time zone 'America/Los_Angeles')::timestamp(0) pt from ccrs_files where env='prod' and file_type='Sale' order by emitted_at
```

### s10_h1

Returned 11 rows.

```sql
select record_type, code, count(distinct record_id) ids, count(*) n, min(first_held_at)::date a, max(last_seen_at)::date b from ccrs_held_sync where env='prod' and resolved_at is null group by 1,2 order by 4 desc
```

### s10_h2

Returned 70 rows.

```sql
select record_type, code, left(regexp_replace(reason,'[0-9]{3,}','#','g'),170) r, count(distinct record_id) ids, min(label) ex from ccrs_held_sync where env='prod' and resolved_at is null and week_start='2026-12-13' group by 1,2,3 order by 4 desc
```

### s10_held

Returned 86 rows.

```sql
select env, record_type, code, week_start, count(*) filter (where resolved_at is null) open, count(*) tot from ccrs_held_sync group by 1,2,3,4 order by 1,2,3,4
```

### s10_heldhist

Returned 7 rows.

```sql
select week_start, count(*) filter (where resolved_at is null) open, count(distinct reason) reasons, count(*) filter (where reason like '%published menu%') menu from ccrs_held_sync where env='prod' and record_type='Inventory' group by 1 order by 1
```

### s10_heldlots

Returned 1 row.

```sql
select count(*) lots, count(*) filter (where i.id is null) nomatch, sum(i.on_hand_qty) onhand, count(*) filter (where i.on_hand_qty>0) with_stock, sum(i.on_hand_qty*i.unit_cost_minor_units) cost, count(*) filter (where i.manifest_id is not null) with_manifest from (select distinct record_id from ccrs_held_sync where env='prod' and record_type='Inventory' and code='E41_LEDGER_WITHHELD' and resolved_at is null and week_start='2026-12-13') h left join inventory_lots i on i.id::text=h.record_id or i.ccrs_inventory_external_id=h.record_id
```

### s10_mail

Returned 9 rows.

```sql
select env, kind, state, count(*) n, max(received_at)::date last from ccrs_mail_messages group by 1,2,3 order by 1,2,3
```

### s10_menukeys

Returned 1 row.

```sql
with h as (select distinct record_id from ccrs_held_sync where env='prod' and record_type='Inventory' and code='E41_LEDGER_WITHHELD' and resolved_at is null and week_start='2026-12-13'), i as (select i.* from h join inventory_lots i on i.id::text=h.record_id) select count(*) n, count(*) filter (where exists(select 1 from menu_items m join menu_versions v on v.id=m.menu_version_id and v.status='published' where m.source_item_id=i.pos_product_key)) item_match, count(*) filter (where exists(select 1 from menu_variants m where m.source_variant_id=i.pos_product_key)) var_any, count(*) filter (where i.menu_source_variant_id is not null) has_msv, count(*) filter (where i.menu_source_variant_id is null and i.pos_product_key=i.lot_code) key_is_lot, count(*) filter (where on_hand_qty<=0) zero, min(received_on) a, max(received_on) b from i
```

### s10_nolot

Returned 11 rows.

```sql
select l.category, count(*) n, sum(l.price_minor_units*l.quantity) c, min(l.product_name) ex, max(l.product_name) ex2 from order_lines l join orders o on o.id=l.order_id where o.status='completed' and o.completed_at>='2026-11-01 07:00+00' and l.ccrs_inventory_external_id is null group by 1 order by 2 desc
```

### s10_nolotfiled

Returned 3 rows.

```sql
select f.last_payload from ccrs_filed_entities f join order_lines l on f.external_id like '%-'||left(l.id::text,8) join orders o on o.id=l.order_id and f.external_id=o.order_number||'-'||left(l.id::text,8) where f.env='prod' and f.file_type='Sale' and l.ccrs_inventory_external_id is null and l.category<>'accessories' limit 3
```

### s10_nolotwk

Returned 4 rows.

```sql
with l as (select date_trunc('week',(o.completed_at at time zone 'America/Los_Angeles')+interval '1 day')::date-1 wk, o.order_number||'-'||left(l.id::text,8) ext, l.category, l.ccrs_inventory_external_id inv, l.price_minor_units*l.quantity c from order_lines l join orders o on o.id=l.order_id where o.status='completed' and o.completed_at>='2026-11-01 07:00+00' and l.category<>'accessories') select l.wk, count(*) nolot, count(f.id) filed_anyway, count(*) filter (where f.id is null and h.record_id is null) silent, sum(c) filter (where f.id is null and h.record_id is null) silent_cents from l left join ccrs_filed_entities f on f.env='prod' and f.file_type='Sale' and f.external_id=l.ext and f.state='filed' left join (select distinct record_id from ccrs_held_sync where env='prod' and record_type='Sale' and resolved_at is null) h on h.record_id=l.ext where l.inv is null group by 1 order by 1
```

### s10_root

Returned 14 rows.

```sql
with h as (select distinct record_id from ccrs_held_sync where env='prod' and record_type='Inventory' and code='E41_LEDGER_WITHHELD' and resolved_at is null and week_start='2026-12-13' and reason like '%no menu item has POS%'), i as (select i.* from h join inventory_lots i on i.id::text=h.record_id) select i.lot_code, i.pos_product_key k, i.menu_source_variant_id msv, i.menu_source_variant_source mss, i.received_on r, i.on_hand_qty q, (select string_agg(distinct v.source_variant_id||' | '||ver.status||' | '||m.source_item_id,' ;; ') from menu_variants v join menu_items m on m.id=v.menu_item_id join menu_versions ver on ver.id=m.menu_version_id and ver.status='published' where v.source_variant_id like i.pos_product_key||'%' or v.source_variant_id=i.menu_source_variant_id) vv, (select string_agg(distinct coalesce(l.product_id,'')||' / '||coalesce(l.variant_id,''),' ;; ') from order_lines l where l.ccrs_inventory_external_id=i.ccrs_inventory_external_id) sold from i order by i.received_on desc limit 14
```

### s10_root2

Returned 1 row.

```sql
with h as (select distinct record_id from ccrs_held_sync where env='prod' and record_type='Inventory' and code='E41_LEDGER_WITHHELD' and resolved_at is null and week_start='2026-12-13' and reason like '%no menu item has POS%'), i as (select i.* from h join inventory_lots i on i.id::text=h.record_id), p as (select v.source_variant_id sv from menu_variants v join menu_items m on m.id=v.menu_item_id join menu_versions ver on ver.id=m.menu_version_id and ver.status='published') select count(*) n, count(*) filter (where i.pos_product_key||'-onboarded' in (select sv from p)) onboarded, count(*) filter (where i.menu_source_variant_id in (select sv from p)) msv_live, count(*) filter (where exists (select 1 from order_lines l where l.ccrs_inventory_external_id=i.ccrs_inventory_external_id)) sold, count(*) filter (where i.pos_product_key in (select source_item_id from menu_items m join menu_versions ver on ver.id=m.menu_version_id and ver.status='published')) item_now, count(*) filter (where exists (select 1 from order_lines l where l.ccrs_inventory_external_id=i.ccrs_inventory_external_id and l.product_id=i.pos_product_key)) sold_same_key from i
```

### s10_root3

Returned 30 rows.

```sql
with h as (select distinct record_id from ccrs_held_sync where env='prod' and record_type='Inventory' and code='E41_LEDGER_WITHHELD' and resolved_at is null and week_start='2026-12-13' and reason like '%no menu item has POS%'), i as (select i.* from h join inventory_lots i on i.id::text=h.record_id) select i.pos_product_key k, left(i.product_name,40) nm, i.on_hand_qty q, i.received_on r, i.status, (select string_agg(ver.status||':'||m.hidden||':'||ver.created_at::date,' ;; ' order by ver.created_at desc) from menu_items m join menu_versions ver on ver.id=m.menu_version_id where m.source_item_id=i.pos_product_key) inmenu, (select max(l.variant_id||' @ '||(o.completed_at at time zone 'America/Los_Angeles')::date) from order_lines l join orders o on o.id=l.order_id where l.ccrs_inventory_external_id=i.ccrs_inventory_external_id) sold, (select string_agg(distinct ver.status||':'||m.source_item_id,' ;; ') from order_lines l join menu_variants v on v.source_variant_id=l.variant_id join menu_items m on m.id=v.menu_item_id join menu_versions ver on ver.id=m.menu_version_id where l.ccrs_inventory_external_id=i.ccrs_inventory_external_id) varhome from i where i.received_on < '2026-12-15' order by i.received_on desc limit 30
```

### s10_saleent

Returned 85 rows.

```sql
select file_type, state, source, count(*) n, min(external_id) ex, min(first_filed_at)::date a, max(first_filed_at)::date b from ccrs_filed_entities where env='prod' group by 1,2,3 order by 1
```

### s10_sold

Returned 2 rows.

```sql
select to_char(o.completed_at at time zone 'America/Los_Angeles','YYYY-MM') mo, count(*) order_lines, count(*) filter (where l.ccrs_inventory_external_id is null) nolot, count(*) filter (where f.id is not null) filed from order_lines l join orders o on o.id=l.order_id left join ccrs_filed_entities f on f.env='prod' and f.file_type='Sale' and f.external_id=l.id::text where o.status='completed' and o.completed_at>='2026-11-01 07:00+00' group by 1
```

### s10_t4

Returned 8 rows.

```sql
select l.product_id, l.variant_id, l.product_name, (o.completed_at at time zone 'America/Los_Angeles')::timestamp(0) t from order_lines l join orders o on o.id=l.order_id where l.variant_id in ('65382001026105528-onboarded','12075410233709171-onboarded','65382001026094755-onboarded') order by t desc limit 8
```

### s10_t5

Returned 12 rows.

```sql
select v.id, v.status, v.created_at::timestamp(0) at, (select count(*) from menu_items m where m.menu_version_id=v.id) items, (select count(*) from menu_items m where m.menu_version_id=v.id and m.hidden) hid, (select count(*) from menu_items m join menu_variants x on x.menu_item_id=m.id where m.menu_version_id=v.id) vars, (select count(*) from menu_items m join menu_variants x on x.menu_item_id=m.id where m.menu_version_id=v.id and x.source_variant_id like '%-onboarded') onb from menu_versions v order by v.created_at desc limit 12
```

### s10_t6

Returned 0 rows.

```sql
select x.menu_item_id, m.source_item_id, m.name, m.hidden, v.status, v.created_at::timestamp(0) at from menu_variants x join menu_items m on m.id=x.menu_item_id join menu_versions v on v.id=m.menu_version_id where x.source_variant_id in ('65382001026105528-onboarded','12075410233709171-onboarded','65382001026094755-onboarded')
```

### s10_tie

Returned 8 rows.

```sql
with l as (select date_trunc('week',(o.completed_at at time zone 'America/Los_Angeles')+interval '1 day')::date-1 wk, o.order_number||'-'||left(l.id::text,8) ext, l.category, l.ccrs_inventory_external_id inv, l.price_minor_units*l.quantity c from order_lines l join orders o on o.id=l.order_id where o.status='completed' and o.completed_at>='2026-11-01 07:00+00') select l.wk, count(*) lines, count(f.id) filed, count(*) filter (where f.id is null) notfiled, count(*) filter (where f.id is null and l.inv is null) nf_nolot, count(*) filter (where f.id is null and l.inv is null and coalesce(l.category,'')='') nf_nolot_nocat, count(distinct h.record_id) held, sum(c) filter (where f.id is null and h.record_id is not null) held_cents, count(*) filter (where f.id is null and l.inv is not null and h.record_id is null) unexplained from l left join ccrs_filed_entities f on f.env='prod' and f.file_type='Sale' and f.external_id=l.ext and f.state='filed' left join (select distinct record_id from ccrs_held_sync where env='prod' and record_type='Sale' and resolved_at is null) h on h.record_id=l.ext group by 1 order by 1
```

### s10_trace

Returned 8 rows.

```sql
select m.source_item_id, m.name, m.hidden, m.hidden_reason, ver.status, ver.created_at::timestamp(0) at, (select string_agg(v.source_variant_id||'/'||v.label,' , ') from menu_variants v where v.menu_item_id=m.id) vs from menu_items m join menu_versions ver on ver.id=m.menu_version_id where (m.name ilike '%Tiger%Blood%' or m.source_item_id like '6538200102%' or m.name ilike '%Mary Jones%') and ver.status='published' limit 25
```

### s10_trace3

Returned 1 row.

```sql
select count(*) lots, count(*) filter (where on_hand_qty>0) stocked from inventory_lots i where i.status='active' and i.on_hand_qty>0 and i.pos_product_key is not null and not exists (select 1 from menu_items m join menu_versions v on v.id=m.menu_version_id and v.status='published' where m.source_item_id=i.pos_product_key) and not exists (select 1 from menu_variants mv join menu_items m on m.id=mv.menu_item_id join menu_versions v on v.id=m.menu_version_id and v.status='published' where mv.source_variant_id=i.pos_product_key||'-onboarded')
```

### s10_unexp

Returned 18 rows.

```sql
with l as (select (o.completed_at at time zone 'America/Los_Angeles')::timestamp(0) t, o.order_number||'-'||left(l.id::text,8) ext, l.category, l.product_name, l.ccrs_inventory_external_id inv, l.price_minor_units*l.quantity c from order_lines l join orders o on o.id=l.order_id where o.status='completed' and o.completed_at>='2026-11-01 07:00+00' and o.completed_at<'2026-12-20 08:00+00' and l.category<>'accessories') select l.*, f.state, (select string_agg(h.code||' '||(h.resolved_at is not null)::text,'; ') from ccrs_held_sync h where h.env='prod' and h.record_id=l.ext) h from l left join ccrs_filed_entities f on f.env='prod' and f.file_type='Sale' and f.external_id=l.ext where (f.id is null or f.state<>'filed') and l.inv is not null and not exists (select 1 from ccrs_held_sync h where h.env='prod' and h.record_type='Sale' and h.resolved_at is null and h.record_id=l.ext) order by 1
```

### s10_up

Returned 17 rows.

```sql
select file_type, file_name, (emitted_at at time zone 'America/Los_Angeles')::timestamp(0) e, (uploaded_at at time zone 'America/Los_Angeles')::timestamp(0) u, (success_email_at at time zone 'America/Los_Angeles')::timestamp(0) s, (error_email_at at time zone 'America/Los_Angeles')::timestamp(0) er from ccrs_files where env='prod' and state='closed' and emitted_at>='2026-11-17' and file_type in ('Sale','InventoryTransfer','Inventory') order by emitted_at
```

### s10_vers

Returned 2 rows.

```sql
select v.status, count(*) n, min(v.created_at)::date a, max(v.created_at)::date b, (select count(*) from menu_items m join menu_versions x on x.id=m.menu_version_id where x.status=v.status) items from menu_versions v group by v.status
```

### s10_weeks

Returned 7 rows.

```sql
select week_key, week_start, week_end, due_date, resolution, resolved_at::date r, on_time, total_records, error_status, left(notes,80) n from ccrs_week_submissions order by week_start
```

### s10_wk

Returned 7 rows.

```sql
select week_start, due_date, resolution, (resolved_at at time zone 'America/Los_Angeles')::timestamp(0) pt, on_time, total_records, error_status, left(notes,120) n from ccrs_week_submissions order by 1
```

## Late checks: lab results and voids (chapter 17)

### s12_cancelj

Returned 1 row.

```sql
select o.status::text st, count(*) n, sum(o.total_minor_units) c, string_agg(distinct j.status,',') js from orders o join gl_journals j on j.source_ref='order:'||o.id||'#revenue' group by 1
```

### s12_lab

Returned 1 row.

```sql
select count(*) filter (where r.passed is false) failed_lots, count(*) filter (where r.passed is false and l.on_hand_qty>0) failed_with_stock, count(*) filter (where r.passed is false and l.on_hand_qty>0 and l.status::text='active') failed_active,
 count(*) filter (where l.lab_result_id is null and l.on_hand_qty>0 and l.status::text='active') no_lab_active, count(*) filter (where r.passed is null and l.lab_result_id is not null and l.on_hand_qty>0 and l.status::text='active') unknown_active, count(*) filter (where l.on_hand_qty>0 and l.status::text='active') active
from inventory_lots l left join lab_results r on r.id=l.lab_result_id
```

### s12_void

Returned 0 rows.

```sql
select o.status::text st, count(*) n, sum(o.total_minor_units) c, count(j.id) journals, string_agg(distinct j.status,',') js from orders o left join gl_journals j on j.source_ref='order:'||o.id||'#revenue' where exists(select 1 from order_events e where e.order_id=o.id and (e.note ilike '%VOID%')) and o.placed_at>='2026-11-01' group by 1
```

## Second look at database access, files and checklist inputs (chapters 15, 16 and coverage.csv)

### cov_tables

```sql
select c.relname t, c.relkind::text k, c.relrowsecurity rls,
 (select string_agg(p.polname||'~'||p.polcmd::text||'~'||coalesce(pg_get_expr(p.polqual,p.polrelid),'')||'~'||coalesce(pg_get_expr(p.polwithcheck,p.polrelid),'')||'~'||(select coalesce(string_agg(case when r=0 then 'public' else r::regrole::text end,','),'') from unnest(p.polroles) r),' ;; ') from pg_policy p where p.polrelid=c.oid) pol,
 has_table_privilege('anon',c.oid,'select') a_sel, has_table_privilege('anon',c.oid,'insert,update,delete') a_w,
 has_table_privilege('authenticated',c.oid,'select') u_sel, has_table_privilege('authenticated',c.oid,'insert,update,delete') u_w,
 coalesce(array_to_string(c.reloptions,','),'') opt
from pg_class c where c.relnamespace='public'::regnamespace and c.relkind in ('r','v','m','p') order by 1
```

### cov_funcs

```sql
select p.proname f, p.prosecdef d, coalesce(array_to_string(p.proconfig,','),'') cfg, bool_or(has_function_privilege('anon',p.oid,'execute')) over(partition by p.proname) a, bool_or(has_function_privilege('authenticated',p.oid,'execute')) over(partition by p.proname) u from pg_proc p where p.pronamespace='public'::regnamespace
```

### cov_trg

```sql
select t.tgname g, c.relname t, t.tgenabled::text e, p.proname f from pg_trigger t join pg_class c on c.oid=t.tgrelid join pg_proc p on p.oid=t.tgfoid where not t.tgisinternal and c.relnamespace='public'::regnamespace
```

### cov_fp

```sql
select 'fn:'||p.proname||'('||pg_get_function_identity_arguments(p.oid)||')' k, md5(replace(p.prosrc,chr(13),'')) h from pg_proc p where p.pronamespace='public'::regnamespace union all select 'trg:'||c.relname||'.'||t.tgname, md5(pg_get_triggerdef(t.oid)) from pg_trigger t join pg_class c on c.oid=t.tgrelid where c.relnamespace='public'::regnamespace and not t.tgisinternal union all select 'pol:'||tablename||'.'||policyname, md5(cmd||coalesce(qual,'')||coalesce(with_check,'')) from pg_policies where schemaname='public'
```

### cov_secdef

```sql
select p.proname f, bool_or(has_function_privilege('anon',p.oid,'execute')) a, bool_or(has_function_privilege('authenticated',p.oid,'execute')) u, bool_or(pg_get_functiondef(p.oid) ~* '(gl_assert|gl_require_owner|is_owner|is_staff|auth\.uid|auth\.role|current_staff_role|service_role|has_staff_role|is_admin|assert_owner|actor_is)') chk, max(p.prorettype::regtype::text) ret from pg_proc p where p.pronamespace='public'::regnamespace and p.prosecdef and p.prokind='f' and (has_function_privilege('anon',p.oid,'execute') or has_function_privilege('authenticated',p.oid,'execute')) group by 1 order by 1
```

### cov_cols

```sql
select table_name t, string_agg(column_name,',') c from information_schema.columns where table_schema='public' and column_name ~* '(ssn|tin|salary|pay_rate|hourly|wage|routing|account_number|bank|dob|birth|secret|token|api_key|pin_hash|license_no|patient|balance_cents|net_pay|gross)' group by 1
```

### cov_buckets

```sql
select b.id, b.public, b.file_size_limit fl, (select count(*) from storage.objects o where o.bucket_id=b.id) n from storage.buckets b order by 1
```

### cov_storpol

```sql
select policyname p, cmd, roles::text r, left(coalesce(qual,''),160) q, left(coalesce(with_check,''),160) w from pg_policies where schemaname='storage' order by 1
```

### cov_acct

```sql
select e.code ent, a.code, a.name, a.type::text t, coalesce(sum(l.amount_cents) filter (where j.status='posted'),0) bal from gl_accounts a left join gl_journal_lines l on l.account_id=a.id left join gl_journals j on j.id=l.journal_id left join gl_entities e on e.id=j.entity_id group by 1,2,3,4 having count(l.id)>0 order by 1,2
```

### cov_plug

```sql
select a.code,a.name,count(*) n from gl_journal_lines l join gl_accounts a on a.id=l.account_id where a.code like '404%' or a.code like '89%' or a.name ~* 'suspense|plug|rounding' group by 1,2
```

## Payroll, second read, and the 12/25 data fixes (chapters 18 and 21)

### s9_payroll_state

Read 12/25: 0 exempt, 0 runs, 0 lines.

```sql
select (select count(*) from employees where wa_cares_exempt) cares_exempt,(select count(*) from payroll_runs) runs,(select count(*) from payroll_run_lines) lines;
```

### s9_cash_entries

Read 12/25 after ba5b: 0 ATM loads, 16 sealed bags.

```sql
select (select count(*) from gl_journals where source_ref like 'atm-load:%') loads,(select count(*) from gl_journals where source_ref like 'seal-bag:%') seals;
```
