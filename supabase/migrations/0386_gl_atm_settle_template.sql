-- 0386 · ATM-AP — ATM settled days post themselves (owner request 2026-12-13).
-- Owner, verbatim: "I want to build a template like the ones we use for sales and
-- cogs, so atm activity can be auto posted. ATM revenue and activities are fine to
-- be auto posted I think."
--
-- Found in production (2026-12-13): 87 PAI settled days, 0 ATM journals. Each day
-- had to be filed by hand and then approved one by one.
--
-- A settled day is card-network money landing in the ATM bank account (10300); on
-- the Timberland feed it is the 'DLY SETTLE MVNT - HG26499' line. That is a bank
-- event, so it posts as source_kind 'bank' (like DEPOSIT-CLEAR in 0384) against
-- one owner-approved template on the ATM books:
--   Dr 10300 surcharge / Cr 51000 surcharge   (fee income, CHAMP, not 280E)
--   Dr 10300 dispensed / Cr 10300 dispensed   (cash handed out, reimbursed)
-- Zero tolerance: the app sends surcharge + dispensed as PAI reported them as the
-- expected figure, so any entry that differs waits as a draft. Ceiling $25,000 per
-- day (largest day so far: $8,090). Larger days wait as drafts.
-- Cash loads, sweeps to the store and owner distributions are NOT covered: they
-- stay drafts for a person. Nothing in gl_submit_journal is widened.
-- No new table, view or function, so no grants change. Idempotent.

insert into public.gl_posting_templates
  (code, entity_id, source_kind, description, is_active, approved_by, approved_at,
   effective_from, tol_abs_cents, tol_milli_pct, max_autopost_cents, change_reason, created_by)
select 'ATM-SETTLE', e.id, 'bank',
       'ATM settled day from PAI: surcharge to fee income (51000), dispensed cash in and out of the ATM account (10300)',
       true, o.id, now(), date '2026-01-01', 0, 0, 2500000,
       'ATM-AP: owner asked that ATM revenue and activity be booked automatically (2026-12-13). Ceiling $25,000 per day; anything larger or not matching PAI waits as a draft.',
       o.id
from public.gl_entities e
cross join lateral (
  select sp.id from public.staff_profiles sp join auth.users u on u.id = sp.id
  where sp.role = 'owner' and sp.active order by sp.created_at limit 1
) o
where e.code = 'atm'
on conflict (code) do nothing;
