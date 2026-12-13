-- docs/sql/expiry-false-coa-dates.sql  (register-scan-fixes C, one-time data fix, rule 19)
--
-- WHY: intake copied the WCIA coa_expire_date into inventory_lots.expires_on
-- (source 'manifest') for every lot (774 of 774). For some lots that date is
-- on or before the day the lot arrived, or not after the COA's own release
-- date (16 Evergreen lots: expire == release). The nightly expired-quarantine
-- cron then moved good Active edibles to Quarantine (audit action
-- inventory_lot.expired_quarantined), and the register blocked them.
-- The code fix (intake + cron guard) stops new ones. This file cleans the
-- A 'release' date AFTER the lot arrived is not trusted (GoodGood files carry
-- the 2027 expiry in both fields; those expiries are real and are kept).
-- existing rows. It is the SAME rule as coaExpiryForIntake /
-- isSuspiciousDocumentExpiry in src/lib/inventory/expiry-rules-core.ts.
--
-- HOW TO RUN (owner, Supabase SQL editor):
--   1. Run PART 1 (DRY RUN, read-only). Check the counts and the list.
--   2. Run PART 2 (the fix) once. It is one transaction and idempotent:
--      a second run finds nothing to change.
--   3. Back office -> Inventory -> Expiration rules -> "Apply rules" so the
--      cleared lots get a rule date (or type a date on the lot page).
-- ---------------------------------------------------------------------------

-- ===========================================================================
-- PART 1: DRY RUN (read-only)
-- ===========================================================================
with bad as (
  select l.id, l.lot_code, l.product_name, l.status, l.on_hand_qty, l.received_on, l.expires_on,
         lr.coa_release_date,
         case when lr.coa_release_date is not null and l.expires_on <= lr.coa_release_date and (l.received_on is null or lr.coa_release_date <= l.received_on) then 'expire not after COA release'
              else 'expire on/before received' end as why
  from public.inventory_lots l
  left join public.lab_results lr on lr.id = l.lab_result_id
  where l.expires_on_source = 'manifest'
    and l.expires_on is not null
    and ((l.received_on is not null and l.expires_on <= l.received_on)
         or (lr.coa_release_date is not null and l.expires_on <= lr.coa_release_date and (l.received_on is null or lr.coa_release_date <= l.received_on)))
),
q as (
  select b.id from bad b
  where b.status = 'quarantine'
    and exists (select 1 from public.audit_logs a
                where a.entity_type = 'inventory_lot' and a.entity_id = b.id::text
                  and a.action = 'inventory_lot.expired_quarantined')
    and not exists (select 1 from public.audit_logs a2
                    where a2.entity_type = 'inventory_lot' and a2.entity_id = b.id::text
                      and a2.action <> 'inventory_lot.expired_quarantined'
                      and a2.after_json ? 'status'
                      and a2.created_at > (select max(a3.created_at) from public.audit_logs a3
                                           where a3.entity_type = 'inventory_lot' and a3.entity_id = b.id::text
                                             and a3.action = 'inventory_lot.expired_quarantined'))
)
select 'lots whose expiry will be cleared' as what, count(*) as n from bad
union all select '  of which on hand', count(*) from bad where on_hand_qty > 0
union all select 'quarantined by the cron, back to active', count(*) from q;

-- The list (same rule), one row per lot.
select l.lot_code, left(l.product_name, 45) as product, l.status, l.on_hand_qty, l.received_on, l.expires_on, lr.coa_release_date
from public.inventory_lots l
left join public.lab_results lr on lr.id = l.lab_result_id
where l.expires_on_source = 'manifest'
  and l.expires_on is not null
  and ((l.received_on is not null and l.expires_on <= l.received_on)
       or (lr.coa_release_date is not null and l.expires_on <= lr.coa_release_date and (l.received_on is null or lr.coa_release_date <= l.received_on)))
order by l.status, l.expires_on, l.lot_code;

-- ===========================================================================
-- PART 2: THE FIX (run once, after reading PART 1)
-- ===========================================================================
begin;

-- 2a. Un-quarantine the lots the cron moved ONLY because of the false date,
--     and nothing changed their status since (compare-and-set on quarantine).
with bad as (
  select l.id
  from public.inventory_lots l
  left join public.lab_results lr on lr.id = l.lab_result_id
  where l.expires_on_source = 'manifest'
    and l.expires_on is not null
    and ((l.received_on is not null and l.expires_on <= l.received_on)
         or (lr.coa_release_date is not null and l.expires_on <= lr.coa_release_date and (l.received_on is null or lr.coa_release_date <= l.received_on)))
),
q as (
  select b.id from bad b
  join public.inventory_lots l on l.id = b.id and l.status = 'quarantine'
  where exists (select 1 from public.audit_logs a
                where a.entity_type = 'inventory_lot' and a.entity_id = b.id::text
                  and a.action = 'inventory_lot.expired_quarantined')
    and not exists (select 1 from public.audit_logs a2
                    where a2.entity_type = 'inventory_lot' and a2.entity_id = b.id::text
                      and a2.action <> 'inventory_lot.expired_quarantined'
                      and a2.after_json ? 'status'
                      and a2.created_at > (select max(a3.created_at) from public.audit_logs a3
                                           where a3.entity_type = 'inventory_lot' and a3.entity_id = b.id::text
                                             and a3.action = 'inventory_lot.expired_quarantined'))
),
moved as (
  update public.inventory_lots l
     set status = 'active'
    from q
   where l.id = q.id and l.status = 'quarantine'
  returning l.id, l.expires_on
)
insert into public.audit_logs (actor_id, actor_email, action, entity_type, entity_id, before_json, after_json)
select null, 'sql:expiry-false-coa-dates', 'inventory_lot.false_expiry_unquarantined', 'inventory_lot', m.id::text,
       jsonb_build_object('status', 'quarantine', 'expires_on', m.expires_on),
       jsonb_build_object('status', 'active', 'reason', 'The expiry was a false WCIA COA date (on/before arrival or not after COA release); the expired-quarantine cron moved it by mistake (register-scan-fixes C).')
from moved m;

-- 2b. Clear the false expiry so the owner's expiration rules can set it.
with bad as (
  select l.id, l.expires_on
  from public.inventory_lots l
  left join public.lab_results lr on lr.id = l.lab_result_id
  where l.expires_on_source = 'manifest'
    and l.expires_on is not null
    and ((l.received_on is not null and l.expires_on <= l.received_on)
         or (lr.coa_release_date is not null and l.expires_on <= lr.coa_release_date and (l.received_on is null or lr.coa_release_date <= l.received_on)))
),
cleared as (
  update public.inventory_lots l
     set expires_on = null,
         expires_on_source = null,
         expires_on_set_by = null,
         expires_on_set_at = now()
    from bad
   where l.id = bad.id and l.expires_on_source = 'manifest'
  returning l.id, bad.expires_on as old_expires_on
)
insert into public.audit_logs (actor_id, actor_email, action, entity_type, entity_id, before_json, after_json)
select null, 'sql:expiry-false-coa-dates', 'inventory_lot.false_expiry_cleared', 'inventory_lot', c.id::text,
       jsonb_build_object('expires_on', c.old_expires_on, 'expires_on_source', 'manifest'),
       jsonb_build_object('expires_on', null, 'reason', 'WCIA COA expire date is not a product expiry here (on/before arrival or not after COA release). Apply the expiration rules (register-scan-fixes C).')
from cleared c;

-- 2c. Check: nothing left that matches the rule.
select count(*) as still_false_after_fix
from public.inventory_lots l
left join public.lab_results lr on lr.id = l.lab_result_id
where l.expires_on_source = 'manifest'
  and l.expires_on is not null
  and ((l.received_on is not null and l.expires_on <= l.received_on)
       or (lr.coa_release_date is not null and l.expires_on <= lr.coa_release_date and (l.received_on is null or lr.coa_release_date <= l.received_on)));

commit;
