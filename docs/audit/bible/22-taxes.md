# Audit chapter 22: Excise, sales tax, B&O and other taxes

> **Read live:** 12/24 and 12/25/2026 (UTC), code at `d618d52` (same product code as main `89e3eb5`).
> **Evidence names** such as `s3_tie1` are queries in [`evidence/queries.md`](evidence/queries.md).
> **Fix cards are generated.** Edit `findings.json`, then run `node scripts/audit-bible/findings.cjs`.

## 1. What this chapter covers

The monthly LIQ-1295, the monthly state combined return, B&O, tax rates, due dates, and paying each tax. 280E and cost of goods are in chapter 19. Payroll taxes are in chapter 21.

## 2. How it works, with anchors

```
completed orders ─┬─► compliance/excise-return.ts ──► LIQ-1295 figures ──► owner pays the LCB
                  │                                          └► excise-remit-service.ts#fileExciseRemittance ─► Dr 32000 / Cr 10200
                  ├─► reports/wa-tax.ts ──► sales tax and B&O figures ──► owner files with DOR
                  │                                          ├► wa-dor-service.ts#accrueBo
                  │                                          └► wa-dor-service.ts#fileDorPayment
                  └─► sale journals ──► 32000 excise owed, 32100 sales tax owed   (chapter 17)
```

| What | Anchor | Ledger key |
|---|---|---|
| LIQ-1295 figures | `src/lib/compliance/excise-return.ts` | none |
| Book the LIQ-1295 payment | `src/lib/accounting/excise-remit-service.ts#fileExciseRemittance` | `excise-remit:YYYY-MM` |
| Sales tax and B&O figures | `src/lib/reports/wa-tax.ts`, `src/lib/reports/bo-tax-report.ts` | none |
| Preview the state month | `src/lib/accounting/wa-dor-service.ts#previewMonth` | none |
| Accrue B&O | `src/lib/accounting/wa-dor-service.ts#accrueBo` | `bo-accrual:<period>:<entity>` |
| Book the state payment | `src/lib/accounting/wa-dor-service.ts#fileDorPayment` | `dor-remit:<period>:greenway` or `:atm`; with no ATM B&O in the month, `dor-remit:<period>` alone |
| Rate for a date | `src/lib/accounting/tax-rate-verification-core.ts#rateForPeriod` | none |

**Two sources of the sales tax rate.** The register and books use a constant (9.3%). The reports read `tax_settings`. This is GW-067, and it must be fixed before the first sale of 1/1/2027.

## 3. What was checked

| Check | Result | Evidence | Verdict |
|---|---|---|---|
| October LIQ-1295 | Box 1 $167,819.79, paid $62,093.32; bank shows check 7218 for the same amount on 11/27 | `s8_checks` | Pass |
| November LIQ-1295 | $165,628.51 of sales, $61,282.55 of tax. 37% of the sales is $61,282.55 | `s8_excisedrafts` | Pass |
| November LIQ-1295 filed in the system | Still 'generated' | `s8_excisedrafts` | **Finding** GW-040 |
| November return against the ledger | Ledger excise $61,371.44, so $88.89 higher; refunds not in the ledger | `s8_taxbal` | **Finding** GW-108, GW-074 |
| Taxes owed in the ledger | Excise: Nov $61,371.44, Dec to 12/24 $50,230.95. Sales tax: Nov $15,461.74, Dec to 12/24 $12,766.12. Nothing paid down | `s8_taxbal` | **Finding** GW-108 |
| Refunds treated the same on both returns | Yes on LIQ-1295, no on DOR | code, `s8_novret` | **Finding** GW-107 |
| Excise rate 37% | 3,700 basis points | RCW 69.50.535, `s8_settings` | Pass |
| Retailing B&O | 0.471% now, 0.5% from 1/1/2027, chosen by date | DOR, `s8_settings`, code | Pass |
| Sales tax 9.4% from 1/1/2027 | The code still says 9.3% | DOR notice | **Finding** GW-067 |
| Due dates on weekends and holidays | Correct for the cases tested | code | Pass |
| Failed reads stop the return | Yes, on both | gw106-tax-form-reads.test.ts | Fixed GW-106 |
| Records kept 5 years | The rule was read; the system keeps the rows. Producing one full day for an inspector was not rehearsed | WAC 314-55-087 | Partly |

## 4. What is right (do not break it)

- Box 1 of the November LIQ-1295 times 37% equals the tax, to the cent, and leaves out accessories.
- `wa-tax.ts` throws when a read fails. `excise-return.ts` makes no form when a read fails (GW-106).
- The tax payment doors use the liability accounts, never an expense, for excise and sales tax. Those taxes are the state's money, not the store's cost.
- B&O already changes by date. Copy that pattern for the sales tax rate instead of inventing a new one.

### LIQ-1295 against the ledger, November

| | Amount |
|---|---|
| Excise in the ledger | $61,371.44 |
| Less excise on refunds, not yet in the ledger (GW-074) | −$95.62 |
| Plus rounding and the unposted sales, not itemised | +$6.73 |
| **LIQ-1295 as filed** | **$61,282.55** |

The last line is a remainder, not an explanation. Prove it after the refunds are posted.

## 5. Findings and fix cards

<!-- FINDINGS:START (generated from findings.json by scripts/audit-bible/findings.cjs) -->

### 🔴 GW-040: The November LIQ-1295 is not marked as filed

**Status:** OPEN (owner)

**Anchors**

- `src/lib/compliance/excise-return.ts`

**What happens.** The owner mailed it by certified mail on 12/21/2026.

**Why it matters.** The record here still looks open.

**Proof.** Owner's message. Amount $61,282.55 on sales of $165,628.51.

**Fix**

1. Nothing in code.

**Owner does.** Mark it filed, enter the check number, and keep the certified mail receipt.

---

### 🔴 GW-067: Sales tax goes to 9.4% on 1/1/2027 and the rate is written into the code as 9.3%

**Status:** FIXED (PR #2044, 85714ed)

**Anchors**

- `src/lib/orders/order-pricing-core.ts`
- `src/lib/accounting/sale-journal-core.ts`
- `src/lib/pos/receipt-tax-core.ts`
- `src/lib/reports/tax-base-core.ts`
- `src/lib/reports/tax.ts:278` · `getTaxSettings`
- `src/lib/checkout/estimator-core.ts`
- `src/lib/medical/medical-sale-core.ts`
- `src/lib/leafly/order-cart-core.ts`
- `src/lib/inventory/price-correction-core.ts`
- `src/lib/accounting/refund-journal-core.ts`

**What happens.** Kitsap County adds 0.1% on 1/1/2027, so the combined Port Orchard rate becomes 9.4%. The register, receipts, ledger, refunds, estimator, Leafly and medical code all use the constant 930 (650 + 280). The tax reports instead read the `tax_settings` row. Changing the setting alone would make the reports use 9.4% while the register and the books still use 9.3%. Neither side knows which rate applied on which date.

**Why it matters.** From the first sale of 2027 every receipt would show the wrong sales tax, the sales tax liability would be short, and the DOR return would not match the ledger. The amount is small (about 0.1% of pre-tax sales, roughly $170 a month at current volume) but it is wrong on every receipt.

**Proof.** Rate notice: dor.wa.gov/sites/default/files/2026-11/Q127_Kitsap_County_LLEP.pdf. Constants re-read in code 12/25. Live `tax_settings` 12/24: state 650, local 280. Example, one $100.00 cannabis item: at 9.3% pre-tax $68.35, sales tax $6.36, excise $25.29; at 9.4% pre-tax $68.31, sales tax $6.42, excise $25.27.

**What a fix touches.** Shelf prices are tax-included, so customers pay the same; the store keeps slightly less.

**Fix**

1. Add ONE dated rate schedule (rate, effective date, source) in a pure core. Reuse the pattern of `TAX_RATE_REGISTRY` and `rateForPeriod` in tax-rate-verification-core.ts; do not invent a second one.
2. Pick the rate by the sale's Pacific completion date. A refund uses the ORIGINAL sale's date. An offline sale uses the time it was rung up, not the time it synced.
3. Make every consumer above ask that function. Remove 930, 280, 1.463, 1.093, 14630 and 10930 as literals outside it.
4. The iPad bundle must carry both rates and their dates, because a register can be open and offline across midnight.
5. Make `tax_settings` read the same schedule, or show a warning when the row disagrees with it.
6. Ship before 1/1/2027. If it cannot ship in time, the owner must not change the setting alone.

**Tests that must fail before the fix**

- 12/31/2026 23:59 Pacific uses 930; 1/1/2027 00:00 Pacific uses 940, on the register, receipt, ledger and tax report.
- A 1/3/2027 refund of a 12/30/2026 sale reverses exactly the original tax.
- A sale rung offline 12/31 and synced 1/1 keeps 930.
- A repo test fails if `930` or `1.463` appears outside the schedule file.

**Owner does.** Nothing until the code ships. Then confirm one receipt on 1/1 shows 9.4%.

---

### 🟠 GW-042: There were no 1099 vendor totals

**Status:** FIXED (PR #2041)

**Anchors**

- `src/lib/accounting/reports/report-catalog.ts`

**What happens.** Built in PR #2041.

**Why it matters.** 1099-NEC forms are due 2/1/2027.

**Proof.** 2026 totals still come from Sage.

**Fix**

1. Nothing for 2026. The 2027 report depends on GW-099.

**Owner does.** Collect a W-9 from every contractor now.

---

### 🟠 GW-052: S corporation papers are missing from the system

**Status:** OPEN (owner)

**Anchors**

- `src/lib/accounting/s-corporation-year-core.ts`

**What happens.** Election letter, retained earnings detail and Form 7203 for each shareholder.

**Why it matters.** Basis decides whether draws are taxed.

**Proof.** Carried from the strategy report.

**Fix**

1. Nothing in code.

**Owner does.** Ask the CPA for the 2553 acceptance letter, the last 1120-S and each 7203.

---

### 🟠 GW-106: An LIQ-1295 can be produced from sales that failed to load

**Status:** FIXED 12/25

**Anchors**

- `src/lib/compliance/excise-return.ts:129` · `computeExciseReturnForMonth`
- `src/lib/compliance/excise-return.ts:441` · `logExciseReturnBatch`
- `src/lib/reports/tax.ts:343` · `readCannabisCategorySet`

**What happens.** If the orders query fails, the function adds a warning and carries on, so Box 1 is $0.00 and the return still builds and exports. The medical-exemption read ignores its error. `getTaxSettings` falls back to defaults without saying so. `logExciseReturnBatch` ignores a failed insert, so there may be no record that a return was exported.

**Why it matters.** A zero or short return looks finished. The warning is text the owner can miss.

**Proof.** Read in code 12/25: the `.catch` pushes `Could not load orders` and returns null, then the code continues. `wa-tax.ts` does it correctly: it throws.

**Fix**

1. Done 12/25: when any read behind a box fails, no form is made, the download and send buttons are off, and the page says why. It no longer says 'no sales' then.
2. Done 12/25: the medical lines, license details, saved draft and cannabis category list now report a failed read. The state sales tax report and the CCRS sales file stop on a failed category list too.
3. Done 12/25: a download with no saved record stops. A sent email whose record failed says it was sent and not to send it again.
4. No change needed in getTaxSettings: its rates come from code, and a failed medical read already means 'not endorsed'.

**Tests that must fail before the fix**

- Orders read fails: no XLSX is produced.
- Batch insert fails: the owner sees it.

---

### 🟠 GW-107: The DOR figures do not subtract refunds, but the LIQ-1295 does

**Status:** FIXED (PR #2052, merged in #2054)

**Anchors**

- `src/lib/reports/wa-tax.ts`
- `src/lib/compliance/excise-return.ts:129` · `computeExciseReturnForMonth`
- `src/lib/compliance/taxes-owed-core.ts:100` · `buildTaxMonths`

**What happens.** The LIQ-1295 calculation subtracts returns (by the date of the return). The DOR sales tax and B&O figures do not, so the two returns for the same month start from different sales.

**Why it matters.** The store overpays sales tax and B&O by a little each month, and the two returns do not agree with each other or with a ledger that books refunds.

**Proof.** Refunds since 11/1: 21 for $622.59, containing $39.55 of sales tax. WAC 458-20-278 (opened 12/25) allows the deduction when the full selling price is refunded, and for sales tax only when the tax was refunded to the buyer. This was UNVERIFIED before; it is now settled.

**Fix**

1. Subtract refunds in wa-tax.ts using the same reader the excise return uses. Do not write a second one.
2. Date basis must match GW-074 (refund day).
3. Show returns as their own deduction line, because the DOR return asks for deductions separately.
4. A partial refund is NOT automatically deductible under WAC 458-20-278. Flag it for review.

**Tests that must fail before the fix**

- A month with one full refund gives equal net sales on both returns.
- A partial refund is flagged, not deducted silently.

---

### 🟠 GW-108: No tax payment has ever been booked, so the tax liability only grows

**Status:** FIXED (PR #2078): Books Health names every excise and DOR payment due more than 5 days ago with no entry

**Anchors**

- `src/lib/accounting/excise-remit-service.ts`
- `src/lib/accounting/wa-dor-service.ts:82` · `fileDorPayment`
- `src/lib/accounting/wa-dor-service.ts:60` · `accrueBo`

**What happens.** The doors to book the LIQ-1295 payment, the DOR payment and the B&O accrual exist and are correct, but none has been used. The November LIQ-1295 has no payment confirmation number, and the door waits for one.

**Why it matters.** The balance sheet shows every dollar of excise and sales tax since 11/1 as still owed, even after it is paid.

**Proof.** Live 12/24: account 32000 credit $111,602.39 and 32100 credit $28,227.86; no `excise-remit:`, `bo-accrual:` or `dor-remit:` journals. November LIQ-1295 paid $61,282.55 against ledger excise $61,371.44, an $88.89 difference (refunds of $95.62 are not in the ledger, GW-074).

**Fix**

1. No code change needed to use the doors. Enter the confirmation numbers and book them.
2. Add a Books Health line: 'a filed return has no payment entry' after 5 days.

**Owner does.** Enter the check number on the November LIQ-1295. Record the October and November DOR payments on WA taxes.

---

### 🟡 GW-062: The merchandise company has no books here

**Status:** OPEN (planned after the audit)

**Anchors**

- `merch-site`

**What happens.** Greenway Merchandising LLC takes card payments on its own website.

**Why it matters.** Its sales tax and B&O are separate from the store's.

**Proof.** Low priority by owner decision; next after this audit.

**Fix**

1. Separate set of books using the same engine, with its own company id.

**Owner does.** Has it made any sales? Who files for it?

<!-- FINDINGS:END -->

## 6. Not checked, or only partly

- **UNVERIFIED: the November DOR return line by line.** The owner filed it, and no copy is in the system.
- **UNVERIFIED: ATM income on the B&O return.** Service B&O at 1.5% is in settings and $4,245 of ATM income was booked in November. Whether the filed return included it is not known.
- **UNVERIFIED: penalty and interest estimates** against the official formulas.
- **UNVERIFIED: 280E and Notice 2027-6** as positions. They are the CPA's call.
- Medical exemption: the store is not endorsed (`medical_endorsement` is false), so no exemption may be used today.

## 7. What SHOULD never happen

- A return is produced from sales that failed to load.
- Excise or sales tax is counted as income, or its payment as an expense.
- A new rate is used for an old date, or an old rate for a new date.
- A medical exemption appears while the store is not endorsed.
- A return is marked filed without a confirmation, check number or mail receipt.
