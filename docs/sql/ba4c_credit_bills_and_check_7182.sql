-- docs/sql/ba4c_credit_bills_and_check_7182.sql   (BA-4c)
--
-- Owner: "the total invoice is 2974.70, however, there is one line item that is
-- a credit, for 299.70, reducing the invoice total to 2675. we paid 2675 for
-- the invoice."
--
-- TREATMENT (enterprise / tax): the -$299.70 line is a TRADE DISCOUNT on the
-- same invoice. Under Treas. Reg. 1.471-3(b) inventory cost is the invoice
-- price LESS trade discounts. The bill therefore books:
--   Dr inventory (27 lots, gross)      $2,974.70
--   Cr 60900 Purchase Discounts Rcvd     -$299.70   (contra-COGS, cogs_direct)
--   Cr 30000 Accounts Payable          -$2,675.00   (= what the vendor is owed)
-- and the $2,675.00 check 7182 (cleared 11/03) pays A/P to zero.
--
-- WHY IT WAS STUCK: the three-way match compared the GROSS lines ($2,974.70)
-- to the NET invoice ($2,675.00) and called the credit a mismatch. Fixed in
-- code (PR BA-4c): documented credits now match. The same defect held Alki
-- (-$0.05) and Two Heads (-$0.41) as drafts. This script only tidies the
-- existing drafts; nothing is posted by SQL.
--
-- Run each step in the Supabase SQL editor, in order. Read-only steps are
-- marked. Every write is guarded and idempotent.

-- ---------------------------------------------------------------------------
-- STEP 1 (read-only): the three draft bills, balanced, with their credit line.
-- Expect 3 rows: Bellevue 297470 / credit -29970 / AP -267500 / draft,
--                Alki 164205 / -5 / -164200, Two Heads 170530 / -41 / -170489.
-- ---------------------------------------------------------------------------
select j.source_ref, j.status, j.journal_date,
       sum(l.amount_cents) filter (where l.amount_cents > 0)               as debits,
       sum(l.amount_cents) filter (where a.code = '60900')                 as credit_line,
       sum(l.amount_cents) filter (where a.code = '30000')                 as ap,
       sum(l.amount_cents)                                                 as must_be_zero
from gl_journals j
join gl_journal_lines l on l.journal_id = j.id
join gl_accounts a on a.id = l.account_id
where j.source_ref in ('manifest:01M624SC4JCCB917', 'manifest:GF41237100009564', 'manifest:21285776450149995')
group by 1, 2, 3
order by 1;

-- ---------------------------------------------------------------------------
-- STEP 2 (write): date the Bellevue bill on the day the delivery was accepted
-- (11/03), not the day Retry was pressed (12/14). Drafts only; a posted
-- journal is immutable and this update would be refused.
-- (The code now dates every Retry on the accept day, so this does not recur.)
-- ---------------------------------------------------------------------------
update gl_journals
   set journal_date = date '2026-11-03'
 where source_ref = 'manifest:01M624SC4JCCB917'
   and status = 'draft'
   and journal_date <> date '2026-11-03';

-- ---------------------------------------------------------------------------
-- STEP 3 (UI): Admin -> Books -> Drafts. Approve the three "manifest:" bills
-- (Bellevue, Alki Herbal, Two Heads). Purchases skip the $5,000 approval
-- threshold, so one click each.
-- ---------------------------------------------------------------------------

-- ---------------------------------------------------------------------------
-- STEP 4 (write): record check 7182 as the vendor payment for Bellevue.
-- Dated 11/03 (the day it cleared). Guarded: only when no payment exists yet.
-- Same columns the Vendor payments "Record payment" form writes.
-- ---------------------------------------------------------------------------
insert into vendor_manifest_payments
  (manifest_id, vendor_id, vendor_name, manifest_number, amount_minor_units, owed_minor_units,
   is_partial, payment_method, reference, note, created_at)
select m.id, m.vendor_id, m.vendor_label, m.manifest_number, 267500, 267500,
       false, 'check', '7182',
       'BA-4c: check 7182 cleared 11/03 for the invoice total after the $299.70 credit (bank line aexJ7A0EJqf774YEJX3MhbXaOAjoe0IKoZEBn).',
       timestamptz '2026-11-03 20:00:00+00'
from inbound_manifests m
where m.manifest_number = '01M624SC4JCCB917'
  and not exists (select 1 from vendor_manifest_payments p where p.manifest_id = m.id);

-- STEP 4b (read-only): expect 1 row, 267500, check 7182.
select manifest_number, amount_minor_units, payment_method, reference, created_at
from vendor_manifest_payments
where manifest_number = '01M624SC4JCCB917';

-- ---------------------------------------------------------------------------
-- STEP 5 (UI):
--   a. Admin -> Books -> Vendor payments: press "Draft" on the Bellevue
--      $2,675.00 check row (Dr 30000 A/P / Cr 10200 Bank), then approve it on
--      Drafts.
--   b. Admin -> Books -> Bank: find "CHECK 7182" 11/03 -$2,675.00, enter the
--      journal number of that payment, kind "vendor payment", press Match.
--      (Ignore the "INCOMING CHECK 7182" row: it was a pending duplicate the
--      bank removed.)
-- ---------------------------------------------------------------------------

-- STEP 6 (read-only verify): Bellevue A/P nets to zero once both are posted.
select sum(l.amount_cents) as bellevue_ap_balance_expect_0
from gl_journals j
join gl_journal_lines l on l.journal_id = j.id
join gl_accounts a on a.id = l.account_id
where a.code = '30000' and j.status = 'posted'
  and (j.source_ref = 'manifest:01M624SC4JCCB917'
       or j.source_ref in (select 'vendor-pay:' || p.id from vendor_manifest_payments p where p.manifest_number = '01M624SC4JCCB917'));
