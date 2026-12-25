# Audit chapter 24: CCRS and LCB reporting

> **Read live:** 12/24 and 12/25/2026 (UTC), code at `d618d52` (same product code as main `89e3eb5`).
> **Evidence names** such as `s3_tie1` are queries in [`evidence/queries.md`](evidence/queries.md).
> **Fix cards are generated.** Edit `findings.json`, then run `node scripts/audit-bible/findings.cjs`.

## 1. What this chapter covers

Whether every sale and stock change since 11/1/2026 reached the state. The rules are in [`docs/ccrs-bible/`](../../ccrs-bible/00-INDEX.md). **Read that before changing any CCRS code** (AGENTS.md). Chapter 11 describes the older flow.

## 2. How it works, with anchors

```
week (Sunday to Saturday) ─► ccrs-week-store.ts#resolveWeek ─► ccrs-batch.ts#buildCcrsBatch
                                                                   ├─► files (Strain, Area, Product, Inventory, Adjustment, Transfer, Sale)
                                                                   └─► rows it could not send ─► ccrs-held-store.ts#recordHeldBack
upload (owner presses it) ─► ccrs-auto-upload-store.ts#startRun ─► state mail ─► cron ccrs-mail (every 5 min)
                                                                   ├─► ccrs-mail-apply.ts#applySuccessMail
                                                                   └─► ccrs-mail-apply.ts#applyErrorMail
```

All under `src/lib/compliance/`. What is still owed: `ccrs-held-store.ts#readOwed`. Why a lot has no product: `ccrs-lot-product-core.ts#explainMissingProduct`. Rows already sent: `ccrs-ledger-store.ts`. Weekly summary: `ccrs-week-store.ts#getWeeklyOverview`.

## 3. What was checked

| Check | Result | Evidence | Verdict |
|---|---|---|---|
| Every completed sale line is in a filed Sale file | 895 cannabis lines, $17,292.86, are not | `s10_tie`, `s10_wk`, `s10_held` | **Finding** GW-068 |
| No line is missing without a record | 1 line, $40.00 | `s10_unexp` | **Finding** GW-118 |
| Unfiled lines that are fine | Accessories, and 18 lines correctly removed after returns | `s10_nolot`, `s10_trace` | Pass |
| Filed on time | 4 of the first 7 weeks late | `s10_up`, `s10_weeks` | **Finding** GW-110 |
| The status screen tells the truth | Weeks show 'clean' with rows held back | `s10_weeks`, `s10_mail` | **Finding** GW-069 |
| Transfers | 8 held because two share one ID, 3 refused with E60 | `s10_held`, `s10_h1` | Partly |

## 4. What is right (do not break it)

- Every held row is written down with a reason. Only one line escaped, so the gap could be measured exactly.
- Accessories stay out of CCRS and out of the excise base. Both are correct.
- Success and error mail are read by the same job, so a rejected file cannot look accepted.
- The upload needs a person. It does not send by itself.

### Weekly tie-out, 11/1 to 12/24

| Week starting | Order lines | Filed | Held, cannabis | Held value | Uploaded |
|---|---|---|---|---|---|
| 11/01 | 2,201 | 2,190 | 10 | $212.61 | Late |
| 11/08 | 2,113 | 2,102 | 9 | $197.07 | Late |
| 11/15 | 2,335 | 2,253 | 79 | $1,606.74 | On time |
| 11/22 | 2,349 | 2,132 | 176 | $3,487.11 | On time (recorded late) |
| 11/29 | 2,252 | 2,061 | 161 | $3,074.27 | On time (recorded late) |
| 12/06 | 2,272 | 2,010 | 217 | $4,349.11 | Late |
| 12/13 | 2,424 | 2,145 | 243 | $4,365.95 | Late |
| 12/20 | 1,914 so far | 0 | not known yet | | Due 12/27 |
| **Total held** | | | **895** | **$17,292.86** | |

Order lines minus filed is larger than held, because accessories and returned lines are not reported.

### Why 234 lots were held

| Reason | Lots |
|---|---|
| No menu item (never approved in Product Onboarding) | 216 |
| Waiting on state test P-07 | 8 |
| Name already used under another product ID | 7 |
| Hidden menu item | 3 |

207 lots were still waiting when re-read.

## 5. Findings and fix cards

<!-- FINDINGS:START (generated from findings.json by scripts/audit-bible/findings.cjs) -->

### 🔴 GW-068: 895 cannabis sale lines ($17,292.86) were sold but never reported to the state

**Status:** FIXED (PR #2048, merged in #2054)

**Anchors**

- `src/lib/compliance/ccrs-batch.ts:531` · `readRestockItems`
- `src/lib/compliance/ccrs-lot-product-core.ts:28` · `LOT_PRODUCT_NOT_IN_MENU_REASON`
- `src/lib/compliance/ccrs-ledger-core.ts`
- `src/app/api/pos/menu/route.ts:591` · `LOTS WITH NO MENU PRODUCT`
- `src/lib/pos/register-fix-later-core.ts`
- `src/app/admin/inventory/fix-later/page.tsx`
- `src/lib/compliance/ccrs-held-back-fix-core.ts`

**What happens.** The register sells any stocked lot, even when it was never approved in Product Onboarding (the owner's rule: 'Everything must sell'). CCRS files only carry products that are on the published menu. So the lot is withheld, and every sale of it is withheld with it. The upload succeeds and the week is marked submitted. Held sales are only sent if that same week is rebuilt after the product is approved.

**Why it matters.** The state's sales total is lower than the register's total and lower than the LIQ-1295, every week, and the gap is growing. Deliveries are held for the same reason.

**Proof.** Live tie-out 12/24, completed order lines against filed Sale rows. Held by week: 11/01 10 ($212.61); 11/08 9 ($197.07); 11/15 79 ($1,606.74); 11/22 176 ($3,487.11); 11/29 161 ($3,074.27); 12/06 217 ($4,349.11); 12/13 243 ($4,365.95). Held lots: 234, 207 still in stock, 2,031 units, $11,326.47 at cost. 216 have the reason 'no menu item has POS product key'. 196 in-stock lots had no card and no size on the published menu on 12/24.

**What a fix touches.** CCRS naming rules (100 characters, no commas), the id ledger, and duplicate-name protection.

**Fix**

1. FIRST, no code: approve the unlisted lots in Product Onboarding, then rebuild the current week and every earlier week with held rows.
2. Then build the CCRS Product, Inventory and Sale rows from the lot's own received facts when there is no menu card. The manifest already gives name, category and weight. Read the CCRS bible before touching this.
3. Rebuild must resend late held sales automatically, the way held transfers already catch up.
4. At the register keep selling (owner rule). In the back office, show 'sold but not reportable' with dollars on the dashboard the same day.

**Tests that must fail before the fix**

- A lot with no menu card, received with full facts, appears in Product, Inventory and Sale files.
- Approving a product after its week was filed puts that week's held sales in the next upload.
- Weekly tie-out: register lines = filed + accessories + returned, with zero unexplained.

**Owner does.** Approve the in-stock lots in Product Onboarding (Inventory, Fix later). Then build and upload week 12/20 to 12/26, due Sunday 12/27, and rebuild earlier weeks.

---

### 🟠 GW-069: A CCRS week is marked clean while rows were held back

**Status:** FIXED (PR #2048, merged in #2054)

**Anchors**

- `src/lib/compliance/ccrs-week-store.ts:121` · `resolveWeek`
- `src/lib/compliance/ccrs-batch.ts:1180` · `E41_LEDGER_WITHHELD`

**What happens.** The week's status comes from the state's error file. Rows we never sent do not appear there, so the week shows 'clean'. `total_records` also does not match the rows filed.

**Why it matters.** This is why GW-068 went unnoticed for seven weeks.

**Proof.** Live: weeks 11/08 to 12/13 are `clean`; the first two weeks show 75 and 100 total records against 2,190 and 2,102 filed sale lines.

**Fix**

1. Store rows built, filed, held (count and dollars) and excluded with reasons on the week row.
2. Show the week as 'Submitted, 243 rows held' until held is zero.
3. Add the weekly tie-out to the CCRS page and to Books Health.

**Tests that must fail before the fix**

- A week with one held sale is never shown as clean.

---

### 🟠 GW-110: Four of the first seven CCRS weeks were uploaded late, and the on-time flag uses the wrong date

**Status:** FIXED (PR #2048, merged in #2054)

**Anchors**

- `src/lib/compliance/ccrs-week-store.ts:35` · `on_time`
- `src/lib/compliance/ccrs-late-weeks-core.ts`

**What happens.** `on_time` is worked out from the day the owner pressed the button in our system, not the day the Sale file was uploaded. Two weeks that were on time are recorded as late.

**Why it matters.** The record you would show an inspector is wrong in both directions.

**Proof.** Sale upload times (Pacific): weeks 11/01 and 11/08 on 11/17 and 11/18 (late); 11/15 on 11/22 (on time); 11/22 on 11/29 14:22 (on time, recorded late 12/6); 11/29 on 12/06 23:37 (on time, recorded late 12/7 00:06); 12/06 on 12/15 (late, due 12/13); 12/13 on 12/21 (one day late).

**Fix**

1. Use the upload time of the last required file for that week.
2. Backfill the flag from stored upload times with a dry-run script in docs/sql.
3. Remind on Saturday night and Sunday noon while the week is not uploaded.

**Tests that must fail before the fix**

- Uploaded Sunday 23:37 and recorded Monday 00:06 counts as on time.

**Owner does.** Upload every Sunday. Set a phone reminder until the automatic one exists.

---

### 🟡 GW-118: One cannabis sale line is in no file and in no held list

**Status:** FIXED (PR #2048, merged in #2054)

**Anchors**

- `src/lib/compliance/ccrs-batch.ts`

**What happens.** One $40.00 line in the week of 11/08 has no lot on it, was not filed, and was not recorded as held.

**Why it matters.** A dropped row should always leave a reason.

**Proof.** Live tie-out 12/24. All other unfiled lines are accessories (not reportable) or 18 lines correctly removed after returns.

**Fix**

1. Every sale line that is not written to a file must create a held row with a reason, including 'no lot'.

**Tests that must fail before the fix**

- A cannabis line with no lot creates a held row.

<!-- FINDINGS:END -->

## 6. Not checked, or only partly

- **UNVERIFIED: what the state's database holds.** We compared our filed files, not the LCB's copy. A records request or an examiner's export is the only proof.
- **UNVERIFIED: every adjustment row** (14 held) against its physical event.
- **UNVERIFIED: old open items in `docs/ccrs-bible/04-current-state-and-gap-matrix.md`.** E15, E17, E18, W1, W2, W4, W5, W12, W13, W15, W16 and N-07 look out of date and were not re-tested.
- Week 12/20 to 12/26 had 1,914 lines when read and was not filed. It is due **Sunday 12/27**.

## 7. What SHOULD never happen

- A sale is held back without the owner seeing it that week.
- A week is called clean while anything is owed.
- A lot is given a made-up product, strain or ID to get past an error.
- CCRS code changes without opening the CCRS bible first.
