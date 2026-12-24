-- BA-10 · Books Health finding (2026-12-24): bank accounts 10200 and 10300 are
-- marked CONTRA (credit-normal) in the live chart.
--
-- WHAT HAPPENED. Migration 0173 passed `true` as the 4th positional argument of
-- gl_upsert_account (is_contra) where is_control was meant. Migration 0178 fixed
-- both accounts on 2026-08-17. On 2026-08-24 22:36:40 UTC the 0173 chart seed was
-- run again (all 183 accounts carry that updated_at), which put the wrong flag
-- back. Measured 2026-12-24: 10200 and 10300 are is_contra = true,
-- normal_balance = credit; the 0178 description text is gone too.
--
-- WHY IT MATTERS. A credit-normal bank account inverts the "wrong side" test:
-- money in the ATM bank account ($7,387.50 today) shows as abnormal on the Trial
-- Balance, and a real overdraft would show as normal.
--
-- WHAT THIS CHANGES. Only the two accounts' flags and descriptions — the exact
-- 0178 call. No journal, line or balance changes (balances are sums of lines).
-- The trigger gl_guard_account_normal_balance re-derives normal_balance = debit.
--
-- Run STEP 1 (read-only), then STEP 2, then STEP 3 to confirm. Then reload
-- Books → Books Health: "Bank and cash accounts set up as normal assets" turns green.

-- ── STEP 1 · DRY RUN (read-only) ─────────────────────────────────────────────
select code, name, is_contra, is_control, normal_balance, updated_at
from public.gl_accounts where code in ('10200', '10300') order by code;
-- expect today: both is_contra = true, normal_balance = credit

-- ── STEP 2 · THE FIX (the 0178 correction, verbatim arguments) ───────────────
do $fix$
begin
  perform public.gl_upsert_account('10200','Bank — Operating','asset',
    false,true,'cash',false,'none',null,false,'10000',null,
    'CONTROL: reconciled to the Plaid feed. Which bank/account is a Plaid dimension. CORRECTED in 0178: 0173 passed true as the 4th positional argument (is_contra) when is_control was meant, which seeded this account CREDIT-normal. A credit-normal bank account inverts the abnormal-balance test, so healthy cash was flagged as a problem and a real overdraft would have been reported as normal. Re-applied BA-10 (2026-12-24) after a re-run of the 0173 seed reverted it.');

  perform public.gl_upsert_account('10300','Bank — ATM Vault Account','asset',
    false,true,'cash',false,'none',array['atm','greenway'],false,'10000',null,
    'CONTROL. The old 12000 ATM CASH BALANCE had drifted to -45,230.00 — negative cash, impossible. Re-derived from evidence at cut-over. CORRECTED in 0178: same is_contra/is_control argument slip as 10200. On THIS account the consequence was acute — negative ATM cash is on the owner''s permanent failure corpus, and a credit normal balance would have silently disarmed the alarm built to catch exactly that. Re-applied BA-10 (2026-12-24) after a re-run of the 0173 seed reverted it.');
end $fix$;

-- ── STEP 3 · CONFIRM ─────────────────────────────────────────────────────────
select code, is_contra, normal_balance from public.gl_accounts where code in ('10200', '10300') order by code;
-- expect: both is_contra = false, normal_balance = debit
select entity_code, account_code, balance_cents, is_abnormal
from public.gl_trial_balance where account_code in ('10200', '10300');
-- expect: is_abnormal = false while the balance is positive
