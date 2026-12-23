-- BA-5 · Decision B (owner, 2026-12-23): "B: TILL-CLOSE tolerance $25".
-- Raises the TILL-CLOSE auto-post tolerance from $5.00 (500 cents, set by 0384/BK3)
-- to $25.00 (2500 cents). A drawer whose over/short is $25.00 or less now posts
-- automatically; anything larger still waits on Books -> Drafts for the owner.
--
-- WHY THE TOLERANCE IS THE OVER/SHORT: drawer-posting-service passes
-- expected = entry size - |over/short|, so gl_submit_journal's diff is exactly the
-- drawer's over/short (0174 L548-553). No app code changes; the number lives here.
--
-- WHAT THIS DOES NOT DO: it does not touch the 73 existing TILL-CLOSE drafts.
-- A template change only governs NEW submissions. Existing drafts are approved by
-- the owner on /admin/books/drafts (chip "Bank, drawer & cash", tick them, then
-- "Approve & post N", up to 200 per press); gl_approve_journal requires a
-- signed-in person (GL_NO_APPROVER_IDENTITY), so they must not be
-- posted from the SQL editor. The written reason (change_reason) is required by
-- trg_gl_templates_reason, and the before/after rows are logged automatically in
-- gl_template_changes (append-only).
--
-- Run STEP 1 (read-only) first. Then run STEP 2. Then STEP 3 to confirm.

-- ── STEP 1 · DRY RUN (read-only) ────────────────────────────────────────────
select code, tol_abs_cents, tol_milli_pct, max_autopost_cents, change_reason
from public.gl_posting_templates where code = 'TILL-CLOSE';
-- expect: tol_abs_cents 500, max_autopost_cents 2500000

-- How the existing drafts split at the new line (measured 2026-12-23: 42 at or
-- under $25 totalling -$230.76; 21 at $25-$100, -$414.86; 10 over $100, +$4,478.15).
select case when abs(os) <= 2500 then '1: <= $25 (would post under B)'
            when abs(os) <= 10000 then '2: $25-$100 (owner review)'
            else '3: > $100 (owner review)' end as bucket,
       count(*) as drafts, sum(os) / 100.0 as over_short_dollars
from (
  select j.id, coalesce(sum(l.amount_cents) filter (where a.code = '50920'), 0) as os
  from public.gl_journals j
  join public.gl_journal_lines l on l.journal_id = j.id
  join public.gl_accounts a on a.id = l.account_id
  where j.status = 'draft' and j.source_ref like 'till-close:%'
  group by j.id
) x group by 1 order by 1;

-- ── STEP 2 · APPLY (one row, guarded) ───────────────────────────────────────
update public.gl_posting_templates
set tol_abs_cents = 2500,
    change_reason = 'BA-5 decision B (owner 2026-12-23): "TILL-CLOSE tolerance $25". '
                 || 'Ceiling $25,000; a drawer over/short of $25.00 or less auto-posts; beyond $25.00 waits as a draft.'
where code = 'TILL-CLOSE' and tol_abs_cents = 500;
-- expect: UPDATE 1 (UPDATE 0 means it was already applied or changed by someone else; stop and check)

-- ── STEP 3 · VERIFY ─────────────────────────────────────────────────────────
select code, tol_abs_cents, change_reason from public.gl_posting_templates where code = 'TILL-CLOSE';
select template_code, change_kind, reason,
       before_row->>'tol_abs_cents' as before_tol, after_row->>'tol_abs_cents' as after_tol, created_at
from public.gl_template_changes where template_code = 'TILL-CLOSE' order by created_at desc limit 1;
-- expect: 2500, and one 'updated' change row 500 -> 2500
