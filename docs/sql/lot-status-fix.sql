-- docs/sql/lot-status-fix.sql  (register-scan-fixes D, one-time data fix, rule 19)
--
-- WHY: inventory_lots.status did not follow on_hand_qty after writers that
-- set the quantity directly (inventory audit post, customer-return restock).
-- Lots marked Sold out with units on hand never came up at the register when
-- scanned; lots marked Active at 0 were offered and then refused. The recon
-- found 7. The code fix makes those writers flip the status (audited, action
-- inventory_lot.status_synced_to_quantity) and adds Back office -> Inventory ->
-- Register scans -> Lot check -> "Fix statuses", which does the SAME as this
-- file. Use either one; both are idempotent.
--
-- RULE (same as expectedLotStatus in src/lib/inventory/lot-count-check-core.ts):
--   active   and on_hand_qty <= 0  -> sold_out
--   sold_out and on_hand_qty  > 0  -> active
--   every other status (quarantine, recalled, destroyed, ...) is never touched.
-- Quantities are never changed.
--
-- HOW TO RUN (owner, Supabase SQL editor):
--   1. Run PART 1 (DRY RUN, read-only). Expect about 7 rows.
--   2. Run PART 2 once. One transaction; a second run changes nothing.
-- ---------------------------------------------------------------------------

-- PART 1: DRY RUN (read-only) ------------------------------------------------
select l.id, l.lot_code, l.product_name, l.status, l.on_hand_qty,
       case when l.status = 'active' then 'sold_out' else 'active' end as becomes
from public.inventory_lots l
where (l.status = 'active' and l.on_hand_qty <= 0)
   or (l.status = 'sold_out' and l.on_hand_qty > 0)
order by l.status, l.product_name;

-- PART 2: THE FIX (one transaction) ------------------------------------------
begin;

with flipped as (
  update public.inventory_lots l
     set status = case when l.status = 'active' then 'sold_out' else 'active' end
   where (l.status = 'active' and l.on_hand_qty <= 0)
      or (l.status = 'sold_out' and l.on_hand_qty > 0)
  returning l.id, l.on_hand_qty, l.status as new_status
)
insert into public.audit_logs (actor_id, actor_email, action, entity_type, entity_id, before_json, after_json)
select null, 'sql:lot-status-fix', 'inventory_lot.status_synced_to_quantity', 'inventory_lot', f.id::text,
       jsonb_build_object('status', case when f.new_status = 'active' then 'sold_out' else 'active' end, 'on_hand_qty', f.on_hand_qty),
       jsonb_build_object('status', f.new_status, 'reason', 'Status follows the quantity (one-time fix, register-scan-fixes D).')
from flipped f;

-- Check: must return 0.
select count(*) as still_mismatched
from public.inventory_lots l
where (l.status = 'active' and l.on_hand_qty <= 0)
   or (l.status = 'sold_out' and l.on_hand_qty > 0);

commit;
