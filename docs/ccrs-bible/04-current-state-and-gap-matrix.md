# 04 — Current State and Gap Matrix

Every row: what the LCB says (pin into Part 02), what the code does (pin into Part 03 / the tree at the Part 03 commit), the gap, and the slice in Part 09 that closes it. Status values: `OPEN`, `PARTIAL`, `DONE`, `DEFERRED (owner)`, `UNVERIFIED → Part 12`.

## A. What exists today (the honest baseline)

**Nothing has ever been uploaded to CCRS from this system** (owner, Part 05 Q1/Q2). Cultivera is the assigned integrator and files weekly today. Therefore every "works" claim below means "produces a file the code's own verifier accepts", never "accepted by CCRS". `docs/BATTLE_TESTING_GUIDE.md` L25/L179 already records "The CCRS upload path end to end against the real portal" as untested.

### A.1 Generation pipeline (all present, all unit-tested, none portal-tested)

| Piece | Anchor | Notes |
|---|---|---|
| Column spec (7 files) | `ccrs-batch-core.ts` L37 `CCRS_COLUMNS` | Matches row 4 of each live template (Part 02 §8) and `docs/ccrs-templates/*.csv` (md5-identical to live, verified 2026-09-15). |
| File assembly | `ccrs-batch-core.ts` L632 `assembleCcrsFile`; header rows L641-L643 | Emits `SubmittedBy,<v>` / `SubmittedDate,<MM/DD/YYYY>` / `NumberRecords,<n>` with **no trailing-comma padding**; CRLF. Template header rows ARE padded to the column count (`[TPL Inventory R1]` = `SubmittedBy,,,,,,,,,,,,,`). Whether CCRS cares is **U-03**. |
| File naming | `ccrs-batch-core.ts` L602 `ccrsFileStamp` (UTC), L615 `ccrsFileName` | Guide names per file: `area_`, `strain_`, `product_`, `inventory_`, `inventoryAdjustment_`, `inventoryTransfer_`, `sale_` + `_LicenseNumber_YYYYMMDDHHMMSS` `[G L0267 L0337 L0397 L0538 L1066 L1173 L1276]`. FAQ: "the file name should be referenced in PST" `[FAQ L0075]`; code stamps **UTC** → **gap G-01**. Case-sensitivity of the prefix is unstated → **U-02**. |
| Upload groups | `ccrs-batch-core.ts` L560 `CCRS_UPLOAD_GROUPS`, L570 `uploadGroupOf` | Group 1 Strain/Area/Product → Group 2 Inventory → Group 3 Adjustment/Transfer/Sale; "at least 10 minutes" `[G L0530]`. Matches `[G]` p.4. |
| Strain builder | `ccrs-batch.ts` L160-L193 | Defaults unknown type to Hybrid (warning W7 L185). **No guard** for names Unknown/THC/Other `[G L0358]`, `[FAQ L0014]` → **E11**. |
| Area builder | `ccrs-area-core.ts` `planAreaFile`, called by `ccrs-batch.ts` `buildAreaFile` | **S-13:** ledger-driven per D-03. Production: Update the 4 kept ids while retired ids remain (Update-only until P-02/U-31). No ledger → nothing. PREprod: Insert `GWA-SALES-FLOOR` only if not held. IsQuarantine always `FALSE`. N-01 closed in code. |
| Product builder | `ccrs-batch.ts` L215-L349 | Name via `composeCcrsProductName`, disambiguation, clamps 75/250, classification via `deriveCcrsClassificationFromType` (L287); blocking E4 message L301 when mapping fails. `UnitWeightGrams` = lot weight or `""` (L249) → **E9**. Description not checked non-empty for Usable/Mix Packaged → **E10**. |
| Inventory builder | `ccrs-batch.ts` L351-L417 | Area = the planned `Sales Floor` name for every lot (S-13; held lots → advisory E45); TotalCost L384 `(unit_cost_minor_units ?? 0) * received_qty` → can be `0.00` → **E7** `[G L0614]`; no `QuantityOnHand ≤ InitialQuantity` check → **E8** `[G L0597]`; IsMedical hard `"FALSE"` L393 (owner decision, Part 05 Q4 — correct for now); Operation always `Insert` L411 → **N-03**. **R6-3 (2026-10-21):** with the ledger, an `Update` row whose every data cell equals what CCRS last ACCEPTED (0286 `ccrs_inventory_last_told`) is left out (advisory E51) `[G L0525-L0527]`; every sent Update carries UpdatedBy/UpdatedDate `[G L0234-L0242]` (`ccrs-inventory-delta-core.ts`). |
| InventoryTransfer | `ccrs-transfer-core.ts` `buildTransferRows`; wired in `ccrs-batch.ts` (`readTransferLots` + transfer block) | **R6-2 (2026-10-21): built from accepted real-delivery lots.** Guide: "InventoryTransfer.CSV is required weekly by any licensed facility that receives inventory." `[G L1162]`; "Only the receiving licensee should submit an inventory transfer report" `[G L0126-L0128]`; retailer step 9 `[G L0143-L0144]`. One Insert row per accepted lot received in the week (production: from the owner's start date, catch-up once the ledger is loaded); Cultivera migration lots excluded; ledger stops re-sends. **E14 DONE in code.** |
| Sale builder | `ccrs-sales.ts` L183-L497 | Orders by completed_at/placed_at in range; medical exemptions from `medical_exempt_sales`; per-line pre-tax UnitPrice (L366), base (L374), Discount (L386), sales tax / excise (L388-L390); ids L416-L417; row L420-L440; warnings W1–W6 L443-L489. Excise identity vs LCB's "CannabisExciseTax must equal 37% of unit price" `[G L1374]` — our computation is 37% of the *post-discount base* which matches the FAQ worked example (`QTY=3, $5, disc $3 → Other Tax $4.44` = 37% × $12) `[FAQ L0155-L0160]`. No per-row self-check → **E12**. |
| Adjustment builder | `ccrs-inventory-adjustment-core.ts` L58 `mapAdjustmentReason`, L127 `adjustmentDetail`, L173 `mapAdjustmentRow`; `ccrs-inventory-adjustment.ts` L51 | Internal `return` → CCRS `Other` (comment L53 says detail REQUIRED). `adjustmentDetail(null)` returns `""` → **E13** `[G L1111]` "Inventory AdjustmentDetail missing". |
| Sale correction builder | `ccrs-sale-correction-core.ts` L85 `mapSaleCorrectionRow`, L139 `buildSaleCorrectionFile` | Delete for full-line return / Update for partial. FAQ: "the sale identifier should be deleted from CCRS, and the inventory identifier reported on an Inventory Adjustment as a return" `[FAQ L0039]`. Partial-return **Update** vs FAQ's **delete** → **U-09**. **R5-1 (2026-10-20):** corrections now ride the weekly batch Sale file per env via `ccrs-return-corrections-core.ts` `planReturnCorrections` (cumulative per line, Sale-ledger checked through 0283 `ccrs_sale_slice`, E48/E49); the manual download uses the same planner in legacy mode. Partial = Update stays pending U-09. |
| Verifier | `ccrs-batch-core.ts` L776 `verifyCcrsFile`, L913 `verifyCcrsBatch`, L676 `verifySaleNumericColumns` | Checks header rows, NumberRecords, column row, enums, MMDDYYYY, numeric columns. Does not know about the template padding (U-03). |
| Submit gate | `ccrs-submit-gate-core.ts` L77 `assertCcrsBatchSubmittable`, L68 `defaultClassifyWarning` | Error iff message starts with "error" (case-insensitive). Zip refused on any error (`batch-export/route.ts` L58-L61). `__runCcrsSubmitGateTests` (L149) is **never imported by a test file** → **T-01 gap**. |
| Zip export | `batch-export/route.ts` L26-L145 | `CCRS_batch_<license>_<from>_<to>.zip` containing the 7 files. |
| Week model | `ccrs-week-core.ts` L80 `weekFromStart` (due = end + 1 day), L96, L117, L137, L170, L215, L234 | Sunday–Saturday, due Sunday — matches `[FAQ L0041]`. |
| Ledger | `0118` `ccrs_week_submissions`; `ccrs-week-store.ts` L81 `resolveWeek`, L125, L139 `setWeekErrorStatus`; `actions.ts` L27/L82/L104 | `resolution ∈ {submitted, nothing_to_report}`; `error_status ∈ {clean, errors_reported, resolved}`; `error_notes` free text. No place for the **pasted LCB email body**, per-file verdict, or the re-upload filename → **E15**. |
| Error triage | `ccrs-error-triage-core.ts` L54-L159 RULES (10 rules), L164 `triageCcrsErrorEmail`, L245 `buildExaminerDraft` | Needle-substring match; first wins. Rules cover 10 of the ~60 error strings in Part 02 §1 → **E16** (coverage table in §C below). Not wired to the ledger (E15). |
| Walkthrough | `UploadWalkthrough.tsx` L144-L256 (8 steps), `PORTAL_URL` L30, `WAIT_MINUTES` L31, localStorage L54-L64 | Human steps encoded correctly per `[G]` p.4-6. Progress in **localStorage** only → lost across devices → **E17**. |
| Reminders | `ccrs-week-core.ts` L215 `ReminderStage`, `PushRemindersPanel.tsx`, `compliance_reminder_log`, `push_subscriptions` (0118) | Present. |
| License settings | `0031` `license_settings` singleton; `LicenseSettingsForm.tsx` (Reports tab only) | Hub cannot edit license number / SubmittedBy → **E1-UI** (owner Q6). |
| Hub page | `compliance/ccrs/page.tsx` — Step 1 L282, Step 2 L313, Advisor L378, Walkthrough L382, Step 3 L397, DOH L532, LIQ-1295 L587, ledger L626 | Two pages exist (`/admin/compliance/ccrs` and `/admin/reports/compliance`, 477 L, 13 blocks). Owner: one hub → **E18**. |

### A.2 Identity lineage (why Part 07 exists)

- Cultivera CSV import: `import-lot-core.ts` L17-L19 "Barcode is ALWAYS populated … and is the [identifier]"; L47-L48 "Cultivera Barcode — the CCRS-filed inventory identifier"; L420 `ccrsExternalId = deriveInventoryExternalId({ lot_code: barcode }) ?? barcode`.
- `import-service.ts` L446-L455: imported lots are `active` (not quarantine) because they were "already received, tested, and reported to CCRS by the previous POS (Cultivera is a WSLCB integrator; the Barcode column is the identifier it filed)".
- Receiving intake: `intake-store.ts` L659 writes `ccrs_inventory_external_id = deriveInventoryExternalId({pos_product_key, lot_code})`; `intake-parser.ts` L371 `lot_code ← item.inventory_id` (WCIA JSON — this is the **vendor's** CCRS InventoryExternalIdentifier), L414 `pos_product_key ← sku ?? lot_code`; CCRS manifest.csv path `ccrs-manifest-csv-core.ts` L492-L498 `lot_code ← InventoryExternalIdentifier`.
- `deriveInventoryExternalId` (`ccrs-identifiers.ts` L221-L236): explicit → lot_code → pos_product_key → `LOT-<uuid>`. `sanitizeExternalId` (L41-L47) replaces every non-alphanumeric run with `-`. **Consequence:** a vendor id like `WCIA_00123.4` becomes `WCIA-00123-4`; if we then Insert that as our Inventory ExternalIdentifier it differs from the vendor's `FromInventoryExternalIdentifier`, which is exactly the case the guide says demands an InventoryTransfer row with both ids `[G L0124-L0128]`, `[FAQ L0058-L0059]`. See **N-02**.
- Sale.csv uses `resolveSaleInventoryExternalId` (L245): line override → lot canonical → sanitized pos key (degraded, W2).

### A.3 S-10 identifier pass-through — DONE (2026-10-05, Bible v2 Part 07 S-10)

The A.2 consequence above is closed for every **existing** lot. CCRS matches rows by ExternalIdentifier exactly as filed: Update alters "an existing record indicated by external identifier" `[G L0247]`, and an adjustment's id must be an `Inventory.ExternalIdentifier` or it fails `Invalid InventoryExternalIdentifier` `[G L1077-L1083]`; the LCB's 2026-09-18 Service Desk delivery holds 62,744 filed ids, 4,295 of them dotted, and all 62,744 validate under the new pass-through rule and pass through byte-for-byte (measured, `analysis3/s10/all-filed-ids-validate.out`).

| Path | Before S-10 | After S-10 |
|---|---|---|
| `deriveInventoryExternalId` | stored id **re-sanitized** (dots → hyphens) | stored id passed through, trim only; minting only when nothing is stored (`mintInventoryExternalId`) |
| Inventory.csv (`ccrs-batch.ts` `buildInventoryFile`) | invented an id at export from lot_code when none stored | `assignedInventoryExternalId` reads the stored id only; an unassigned lot is **withheld** with blocking `E3_EXTERNAL_ID_UNASSIGNED` `[G L0224-L0225]` |
| InventoryAdjustment (`ccrs-inventory-adjustment(.ts/-core.ts)`) | did not select the stored id; derived from lot_code (**could differ from Inventory.csv**) | selects and uses the lot's stored id |
| Sale correction (`disposition.ts`) | same defect as adjustments | stored id first |
| Sale.csv (`ccrs-sales.ts`) | `validateExternalId` flagged every dotted id | `validatePassThroughExternalId` (only `,` `"` CR/LF or > 100 chars refused) |
| Cultivera import (`import-lot-core.ts`) | barcode sanitized | barcode passed through as filed |
| Stored data | 0034 sanitized every lot; 180 dotted shelf barcodes stored hyphenated | migration **0246** restores `trim(lot_code)` on Cultivera-import lots whose stored id is exactly 0034's sanitized form; audited, exact rollback |

Still minting (by design, new lots only): receiving intake (`intake-store.ts`, `deriveInventoryExternalId({pos_product_key, lot_code})`) and the adjustment row id `ADJ-<uuid>`. Both move to the D-01a `GWL-`/`GWJ-` sequence formats in S-12 (ledger + DB sequence). Product-key sanitizing in Product.csv is S-11.

Tests: `tests/compliance/s10-identifier-passthrough.test.ts` (fixture of 69 real filed ids covering all 35 id shape families, a guardrail that no `src/` call passes a stored id into minting); `scripts/recon/ccrs-lot-id-passthrough-pg-check.sql` (7 seeded edge cases, applied twice, rollback); mutations M25–M32 in `mutate_check.py` and Q1–Q9 in `mutate_0246_sql.py`, all killed.

### A.4 S-09 lossless CSV encoder + E38 — DONE (2026-10-06, Bible v2 Part 05 §F.1)

**Defect (Bible v2 gap E25):** `ccrsCell` deleted every double quote (`s.replace(/"/g, "")`) and quoted only on `,`/`\n`. CCRS's own export uses RFC 4180 doubled quotes, and the LCB's 2026-09-18 Service Desk delivery shows **14 live Inventory rows** whose Product name contains a literal `"` (17 distinct values across Inventory/Product/Strain, measured `analysis3/s09/real_names.out`, `refs.out`). Names must match in the "same format and spelling" `[G L0580-L0583]`, so stripping the quote could never reference those rows. The adjustment core carried a second, independent copy of the same stripping `cell()`.

| Rule | Before S-09 | After S-09 |
|---|---|---|
| `"` in a value | deleted | doubled and the cell wrapped (`"a""b"`) — RFC 4180 |
| `,` in a value | wrapped | wrapped (unchanged) |
| leading/trailing space (1 filed value, `GF41583505706958 `) | emitted bare (trim-prone) | wrapped so it survives any reader that trims |
| TAB (2 filed values), non-ASCII (68 filed values), double spaces (338 filed values) | untouched | untouched — byte-for-byte (E26 closed: nothing to do but prove it) |
| CR/LF | wrapped, so the physical file got an extra line | **refused**: `ccrsCell` throws `CcrsEncodeError`; every builder first withholds such a row with blocking **`E38_FIELD_HAS_LINE_BREAK`** `[G L0167-L0169]` and lists it (never silently dropped, never sent) |
| adjustment `cell()` | own stripping copy | delegates to `ccrsCell` |

E38 wiring: weekly batch `push()` (Strain/Area/Product/Inventory/Transfer, coded sync issue with row list), `buildCcrsSaleCsv`, `buildCcrsInventoryAdjustmentCsv`, and the sale-correction export route (a withheld correction stays **pending** — it is not marked exported). `splitCsvLine` is the exact inverse of `ccrsCell` for every accepted value.

**Data finding that contradicts the v2 draft:** U-25 said "none in filed data". The Product report actually holds **2** names with an embedded LF (`LAff Gas Infused Pre-roll Lemoncello x Jack \nHerer - 0.5g` / `- 3g`); the Inventory rows referencing them are QoH 0. E38 means we will never emit those names; the cleanup (S-14) must reference them, if at all, by their filed lot id only.

Tests: `tests/compliance/ccrs-csv-fidelity.test.ts` (fixture `fixtures/ccrs-real-names.json` = 89 real values from the delivery: every one round-trips through `ccrsCell`→`splitCsvLine` and through an assembled Inventory file that `verifyCcrsFile` accepts; E38 helpers; a source guard that every builder withholds before encoding); mutations M33–M46 in `mutate_check.py`, all killed.

PREprod probe **P-04** (Bible v2 Part 06 §A.4, settles U-27): `npx tsx scripts/compliance/generate-p04-fidelity-probe.ts --run P<yyyymmdd><letter>` writes 12 run-prefixed files (Strain, Area, Product with 8 character-class cases, one Inventory Insert per case, one Inventory Update) plus a MANIFEST with the expected result per file; guarded by `tests/compliance/p04-fidelity-probe.test.ts` and mutations M47–M50.

**Correction (S-11 recon, 2026-10-06, `analysis3/s11/quotes.out`, `namecol.out`):** the "14 live rows whose Product name contains a literal `"`" above is a reading of the LCB's *Inventory report*, and that report is not the stored value. In the Product report (same delivery) **0** of 64,566 names contain `"`; each of the 14 Inventory "Name" cells is exactly `"` + the filed Product.Name + `"`, and all 14 contain an apostrophe (1,885 rows have apostrophe names; only these 14 are wrapped — all CreatedDate 8/30/2024, the Cultivera migration day). The 3 quoted Inventory Strain cells behave the same way (Strains.csv has 0 `"`). So CCRS **stores** those names without quotes; the wrapping is an artifact of that report. Two consequences: (1) S-09's encoder is still right and still needed — it is lossless for every character, and the 2 TAB / 68 non-ASCII / 338 double-space / 1 edge-space values are real; (2) the name a filed lot must carry comes from the **Product report** by the lot's filed Product Identifier, never from the Inventory report's display (S-11, §A.5). P-04 C1 still proves that CCRS stores a name with leading and trailing `"` byte-for-byte; it no longer "mirrors 14 live rows". Recorded as **U-42**; the routing assumption it supports is **U-43**. (U-28…U-41 are reserved by the Bible v2 draft and land with S-19.)

### A.4b S-09b — CCRS's reader splits on every comma; the encoder now writes for that reader — DONE (2026-10-06)

**Observed (PREprod run P20261005A, evidence `docs/ccrs-bible/evidence/P20261005A/`):** the P-04 Product file (8 rows, RFC 4180-quoted where needed) was rejected. CCRS's echo (`Product__20261006T113333390.csv`) returned exactly the **3** rows that held a comma — C1 and C4 in Description, C7 in Name — each cut at that comma, so every later value moved one column right and the Operation column held a blank → `Operation is invalid must be Insert, Update or Delete` (new vocabulary, §H #12). The 5 rows without a comma raised no error. Conclusion: **CCRS splits every line on every comma and does not honour CSV quoting.** This overturns S-09's RFC 4180 premise (U-27).

| Rule | S-09 | S-09b |
|---|---|---|
| `,` in a join key / id / name / date | wrapped in quotes (CCRS ignored them → row shifted) | **withheld**, blocking `E42_FIELD_HAS_COMMA` `[G L0167-L0169]` |
| `,` or `"` in Product.Description / InventoryAdjustment.AdjustmentDetail | wrapped / doubled | rewritten `,`→`;` `"`→`'` (same length), advisory `E44_FREE_TEXT_REWRITTEN` with before/after |
| `"` anywhere else | doubled and wrapped | **withheld**, blocking `E43_FIELD_HAS_DOUBLE_QUOTE` until U-44 (P-04b Q1/Q2) — **lifted S-09c: sent unchanged (§A.4c)** |
| leading/trailing space | wrapped (the quotes would have become data) | sent bare |
| CR/LF | withheld E38 | withheld E38 (unchanged) |
| verifier column count | RFC 4180 split | **CCRS split** (`ccrsReaderSplit`, every comma) + any `"` is an error |
| SubmittedBy setting | ≤35 chars | ≤35 chars, no `,` or `"` |

One withhold path: `withholdUnencodableRows` (replaces `withholdLineBreakRows`/`e38Message`) is wired in the batch `push()`, Sale, InventoryAdjustment and the sale-correction route (withheld corrections stay pending). A product withheld for its Name also withholds its lots, because the same Name is in Inventory.Product. **Data exposure:** 0 of 64,566 filed Product names and 0 filed Inventory cells contain a comma (`analysis3/s09`, Part 05 §F.1); 46 Cultivera product names did before normalisation (`normalized_cultivera/PRODUCTS_change_report.csv`, "Old Name"), so E42 is a live guard, not a theoretical one. Descriptions with commas are common in our own data and are now rewritten, not withheld.

U-17 is now contradicted: the echo listed 3 of 8 rows, not all 8. P-04b optional step B settles whether the other 5 were filed.

Tests: `tests/compliance/ccrs-csv-fidelity.test.ts` (rewritten; includes the P20261005A evidence as a fixture: the sent file must now FAIL our verifier with exactly 3 column-shift errors), `tests/compliance/p04-fidelity-probe.test.ts` (P-04b: one Product file per case, no commas anywhere, Q1/Q2 isolated); goldens regenerated (3 comma values → `;`/no comma, hand-verified diff); mutations M69–M76.

### A.4c S-09c — PREprod P20261006A / P20261005B: quote hold lifted, row-by-row acceptance, case-insensitive strain lookup — DONE (2026-10-06)

**Observed (evidence `docs/ccrs-bible/evidence/P20261006A/`, 28 owner-forwarded "PRE: CCRS Processing Successful" emails, every name matched to a generated file):**

| Run | Files | Result | What it proves |
|---|---|---|---|
| P-04b (P20261006A) | 19 | 19/19 Success | Every character class — TAB, non-ASCII, mojibake, double space, trailing space, apostrophe, bare `"` in the middle (Q1) and at both ends (Q2) — is accepted in a Product name AND an Inventory row naming it is accepted. U-44 CLOSED for acceptance, U-27 CLOSED. |
| P-04b file 20 | 1 | Success | Inventory naming run-A product P06 (filed in the P20261005A Product file that ALSO held 3 rejected rows) was accepted, so P06 was filed: CCRS accepts row-by-row. **U-17 CLOSED FALSE** (Brian A24 agrees). |
| S-11 casing (P20261005B) files 1–4 | 4 | Success | One-spelling routing works end to end. |
| S-11 control (file 5) | 1 | Success (expected failure) | Inventory named `P20261005B Dutch treat`; only `P20261005B Dutch Treat` was ever filed as a Strain. CCRS's Inventory→Strain lookup **ignores letter case**. Independently confirmed by production: 1,017 filed Inventory rows (2019–2022) name a strain that exists in the Strain report only case-insensitively (`analysis3/s12/strain_fold.out`). **U-45 CLOSED.** |

**Code changes:** E43 retired — a `"` is carried unchanged in every column (`ccrsUnencodableReason` has two reasons, `line break` and `comma`); free text rewrites `,`→`;` only; the verifier no longer flags a quote; SubmittedBy refuses a comma only. `E43_FIELD_HAS_DOUBLE_QUOTE` stays registered so issues stored earlier still render. "Whole file rejected" comments corrected to row-by-row; the triage summary now says to re-send only the rows in the error file.

**What did NOT change (and why):** the S-11 one-spelling Strain rule stays — it is tidy, it matches Brian A16 and the Valid Values wording, and U-45 proves only the Inventory→Strain lookup, not Product names, the Strain file's own duplicate check, or spaces/punctuation (U-45b). Identifier validation still refuses `"` (no filed id has ever held one; D-01b keeps ids byte-for-byte). A comma is still withheld (P20261005A).

**Residue:** what CCRS *stores* (bytes, casing) is only visible in a Service Desk report copy — U-27b, U-44b, U-45b. Tests: `ccrs-csv-fidelity`, `p04-fidelity-probe`, `ccrs-batch` updated; mutations M35/M73 retargeted (a quote must pass through), M77 added (free text keeps a quote).

### A.5 S-11 ledger routing (Strain casing, filed Product name, Operation) — DONE (2026-10-06, Bible v2 Part 07 S-11)

**What the delivery says (measured, `analysis3/s11/`):**

| Fact | Count | Source |
|---|---|---|
| Inventory rows whose filed Product Identifier is in the Product report | 62,742 of 62,744 | `namecol.out` |
| Inventory "Product Name" column equal to Product.**Description** (not Name) | 62,742 of 62,742 | `namecol.out` |
| Filed Product ids starting `pos-` (our menu-card key, `transform.ts` `pos-${stableId(...)}`) | **0** of 64,563 | `idshape.out` |
| Filed Product ids starting `GWP-` | 0 | `idshape.out` |
| Strain case-variant groups CCRS already holds | 2 (`Mack's GAK`/`Mack's Gak`, `Snoop's Dream x Gobbstopper`/lower-case) | `strain_case.out` |
| Dashed product-id twins (`C1-110211…` ↔ `C1…`) | 13,324 pairs, 12,981 same name, the rest differ only by apostrophes | `pairs.out` |

So **our product key never identifies a filed product**. The only honest bridge is the lot: filed Inventory id → its filed Product Identifier → that Product's filed Name. Part 03 §D.4 of the v2 draft seeded `filed_name` from the Inventory "Product Name" column; that column is the Description, so the seed (S-12) must take the Name from the Product report by id.

**Defects fixed now (no ledger needed):** the Strain file deduped case-insensitively, but the Inventory row kept the lot's own casing, so a batch with `Dutch Treat` and `Dutch treat` sent one Strain row and an Inventory row naming a strain CCRS was never given (`Invalid Strain`, Valid Values `Strain.Strain` `[G L0552]`). Now one spelling (the first) is written in **both** files, and the advisory **`E39_STRAIN_CASE_VARIANT`** `[G L0359]` lists every variant so the source can be fixed (Brian A16: "do not submit the same name with a variation of captilization").

**Routing core (`src/lib/compliance/ccrs-ledger-core.ts`, pure):** `buildLedgerView` (reports duplicate ids, throws on an unknown state), `routeOperation` (Part 03 §D.3 table verbatim), `routeReference` (event rows may only name a seed/filed/confirmed lot), `resolveStrainCasing` (exact → filed; case-fold hit → filed casing, never sent; else new), `resolveProductName` (filed lot → filed product Name; unprovable filed product → withhold; operator rename → our name + Product Update), `formatMintedProductId` (`GWP-<seq6>`, optional PREprod run prefix), `planLedgerBatch` (every Strain/Product/Inventory decision for one batch), `applyProductPlan`.

| Situation (ledger loaded) | Strain file | Product file | Inventory row |
|---|---|---|---|
| strain filed exactly | not sent | — | as filed |
| strain filed in another casing | not sent; **E39** | — | **filed** casing |
| strain not filed (40 lots) | sent once | — | as sent |
| lot filed (seed/filed/confirmed/closed) | — | our product row not sent if every lot is filed | **Update**, Product = **filed** Name; **E40** if ours differs |
| lot uncertain / deleted / unknown, or its filed product unprovable | — | — | withheld, **E41** (blocking) |
| new product with an assigned `GWP-` id | — | **Insert** (Update if already ours on file) | Insert, our name |
| product with no assigned id | — | withheld, **E41** | withheld, **E41** |
| our name already filed under another id | — | withheld, **E41** (gap N-12: which record a shared name resolves to is undefined) | withheld |
| operator chose Rename of a filed product | — | one **Update** under the filed id with our name | Update with the new name (U-39) |
| two renames of one filed product in a batch | — | nothing | all its lots withheld |

**Until S-12 loads a ledger, `buildCcrsBatch` passes `null`** and the plan reproduces the pre-S-11 rows byte-for-byte (every row Insert, our ids), except the strain-casing fix above. Tests: `tests/compliance/ccrs-ledger-routing.test.ts` (64: every state × intent, real ids/names from the delivery, both real case-variant groups, legacy byte-identity, source guards); mutations M51–M68 in `mutate_check.py`, all killed.

### A.6 S-12a CCRS ledger: schema, file state machine, one-time seed — DONE in code (2026-10-06); owner applies 0247 by hand

**What it is.** Our own copy of what the State's CCRS already holds for license 413541: every filed Strain / Area / Product / Inventory id, and (from now on) every file we send. Until this existed, every export guessed "Insert" (S-11 routing passed `null`). S-12b wires the ledger into the batch; S-12a only builds and fills it.

**Migration `0247_ccrs_ledger.sql`** — four tables, all RLS (staff read, admin write), all **KEEP** in the factory reset (`factory-reset-core.ts` TABLE_RULES — the State never forgets a filed id, so neither may we):

| Table | Holds | Key guards |
|---|---|---|
| `ccrs_files` | one row per CCRS file (plus 4 `seed` pseudo-files for provenance) | `file_name` unique; `(env, sha256)` unique — the same bytes cannot be recorded twice; trigger `ccrs_files_guard`: born `draft` (seed files born `closed`), only the 10 legal state edges, `sha256 / file_name / number_records / env / file_type / storage_path` frozen once out of `draft`, never deleted once out of `draft` |
| `ccrs_filed_entities` | one row per filed id | unique `(env, file_type, external_id)` — PREprod and production never mix; `seed_conflicts` keeps every duplicate row as evidence |
| `ccrs_file_rows` | the rows inside each file | unique `(file_id, row_no)`; `withheld` ⇔ a withheld code |
| `ccrs_file_issues` | the State's error/warning findings per file | severity check |

The rollback refuses (`ROLLBACK_REFUSED`) once any real file has left `draft`. Proof: `scripts/recon/ccrs-ledger-pg-check.sql` on Postgres 15 (clean slate → applied twice → every edge, every frozen field, delete refusal, cascade, RLS, `updated_at`, refused rollback → clean rollback → re-apply); **26/26 SQL mutants killed** (`scripts/ccrs-bible/mutate_0247_sql.py`). The TypeScript mirror `ccrs-file-state-core.ts` is tested to have the **same 10 edges in the same order** as the SQL `legal` array.

**Seed `scripts/compliance/seed-ccrs-ledger.ts`** (pure core `ccrs-ledger-seed-core.ts`) from the LCB delivery current through 2026-09-18 (U-30):

| Source | Rows | Entities | Rule |
|---|---|---|---|
| Inventory | 62,744 | 62,744 | Quantity on Hand exactly 0 → `closed` (17,998); else `seed` (44,746). `product_external_id` = filed Product Identifier. `filed_name` null (see correction below) |
| Product | 64,566 | 64,563 | `filed_name` = Product report **Name** by id. Id `1` (4 junk rows, U-24) → one `unknown` entity, all 4 rows kept in `seed_conflicts`, never Updated |
| Strain | 9,736 | 9,692 | id = exact Name; 44 exact-duplicate groups collapse (first row kept, all rows in `seed_conflicts`); case variants stay separate (U-45 makes them harmless; A16 tidiness) |
| Area | 9 | 9 | id = ExternalIdentifier |

The CLI refuses to write unless every count equals `EXPECTED_2026_09_18` (a fresh delivery must be measured and the expectation updated in a reviewed PR). Every insert ends `on conflict (env, file_type, external_id) do nothing`, so a re-run changes nothing and never overwrites a row routing has since moved. **Proven on local Postgres:** first run 137,008 entities + 4 provenance files in one transaction (~7 s); second run identical count, identical `xmin` sum (no row touched), still 4 files.

**Correction to Part 03 §D.4 (v2 draft).** §D.4 seeded `filed_name` from the Inventory report's "Product Name" column. Measured: that column equals the Product **Description** in 62,742 of 62,744 rows. So Inventory `filed_name` is null and the filed product name is reached through `product_external_id` → Product `filed_name` (same bridge as §A.5).

**Two Inventory product ids are absent from the Product report** (`C1100018446`, `C11000113380`); they are seeded as-is and surface as a ledger warning in S-12b, not guessed.

Tests: `tests/compliance/s12a-ccrs-ledger.test.ts` (30, including the real-delivery count check when the files are present); self-tests registered in `run-pure-selftests.ts`; migration gate pins `0247_ccrs_ledger.sql`; mutations **M78–M89** in `mutate_check.py`, all killed.

### A.7 S-12b ledger-backed routing, chunked outbox, emit — DONE in code (2026-10-07); owner applies 0248 and runs the seed by hand

**What changed.** `buildCcrsBatch` now loads the CCRS ledger (one RPC, `ccrs_ledger_slice`) and routes every row against it: a lot CCRS already holds is an **Update**, an Insert happens only for an id CCRS never received (Part 03 §D.3). Until 0248 is applied **and** the seed is finalized the slice answers "absent" and the batch is built exactly as before (every row Insert) and is **not recorded** — the hub shows an amber banner saying so. Any other RPC failure (timeout, permission, malformed answer, env mismatch) **throws**: routing on a partial ledger could turn an Update into an Insert.

**Migration `0248_ccrs_outbox.sql`** — all functions `service_role` only, none `security definer`, `search_path` pinned:

| Object | Purpose |
|---|---|
| `ccrs_file_contents` (KEEP) | the exact UTF-8 bytes of every emitted file; immutable; `byte_length = octet_length(content)` |
| `ccrs_product_ids` (KEEP) + `ccrs_gwp_seq` | our product key → minted `GWP-<6 digits>` (D-01a; PREprod adds the run prefix); never changed or deleted |
| `ccrs_files.stamp_at`, `control_totals` | the stamp in the file name; per-file totals (Part 05 §G) |
| `ccrs_emit_files(env, files, general_issues)` | one transaction: re-hashes the bytes, checks CRLF, NumberRecords, row width, monotonic stamps per env, writes file + bytes + rows + issues; identical bytes in the same env → `duplicate` (Brian A29), served from the STORED bytes under the STORED name |
| `ccrs_assign_product_ids(env, keys, by, run)` | idempotent GWP- assignment (advisory-locked) |
| `ccrs_link_unfiled_migration_lots(apply)` | Cultivera import lots CCRS never received → `unknown` (withheld, never Inserted) |
| `ccrs_seed_finalize(source, expected, provenance)` | the LAST statement of the seed load: refuses unless every count equals the measured delivery, links migration lots, writes provenance; re-run → `already-finalized` |
| `ccrs_ledger_slice(env, inventory_ids, product_names)` | what one batch routes against (its lots, their products, assigned GWP- products, name holders, all Strains and Areas), the last stamp, `loaded` |

**Route `batch-export`** — plan (10,000-row chunks, D-07/D-08; stamps +1 s from the last stored stamp; exact names `Type_413541_YYYYMMDDHHMMSS.csv` [G L0046], no suffix) → **ledger self-check on the exact bytes** (Part 05 §D.4; `L_INSERT_ON_FILE`, `L_UPDATE_NOT_ON_FILE`, `L_REF_*`; any problem → HTTP 409 listing every row) → emit → zip. README lists every file in upload order by group with "(part k of n)" and the pace-by-success-email rule [BRIAN A27].

**Also in this slice:** warning caps removed end-to-end (Part 05 §H; the AI prompt keeps 20 with a "+N more" line); an Area NAME CCRS already holds is never Inserted under a new id (E23 interim; full fix S-13); an owner button **"Assign CCRS Product ids (GWP-)"** on the hub (permission `settings.manage`, keys recomputed server-side, audited `ccrs.product_ids.assigned`); PREprod probe P-11 generator (U-36).

**Acceptance (Part 07 S-12b), proven on local Postgres 15 with the real 2026-09-18 delivery** (`scripts/recon/ccrs-s12b-acceptance.ts`): 4,200/4,200 seeded shelf lots → Update; 3 post-cutover lots → Insert; tamper tests fire each L_* code; emit stores 4,200 Update rows; the same content twice → `duplicate`. **D-06 measured = 16** live strains CCRS holds in no casing (Part 04 L126). The planner puts exactly those strains into Strain.csv of the same emission (upload group 1); the self-check blocks an Inventory row naming one **only** if no Strain row in the emission creates it (proven both ways in the acceptance run). Whether to Insert those 16 strain names or re-point the lots to a filed strain stays an owner decision (S-14 W2).

Tests: `s12b-ccrs-outbox.test.ts`, `ccrs-outbox-core.test.ts`, `ccrs-chunk-core.test.ts`, `ccrs-control-totals-core.test.ts`, `p11-chunk-naming-probe.test.ts`; `scripts/recon/ccrs-outbox-pg-check.sql`; **57/57 SQL mutants** (`mutate_0248_sql.py`); mutations **M90–M111** in `mutate_check.py` (M62 retargeted to `NO_PRODUCT_ID_REASON`); full harness **111 killed, 0 survived**. Seed delivery: `seed-ccrs-ledger.ts --sql-file` writes ONE transaction (`singleTransactionSql`); on a fresh DB (boot + 248 migrations) it finalizes in 4.2 s, a re-run returns `already-finalized`, and a file truncated at 40 MB loads nothing (atomic). The seed file is LCB data and is never committed.

### A.8 S-12d first day of sales + dismiss with a reason — DONE in code (2026-10-07); owner applies 0250 by hand

Migration `0250_obligation_waivers.sql` (KEEP on factory reset; RLS staff read / admin write; no delete; undo once; reason 10–500 characters; only ended Sunday weeks `W-YYYY-MM-DD` and months `YYYY-MM`). The first day of sales is the site setting `compliance_obligation_start`. Every reminder and overdue count reads one shared context (`getObligationContext`); if it cannot be read, behaviour is unchanged. Full detail and proof: Part 09 S-12d. Not covered: the DOR excise/sales-tax return has no reminder in the code (Part 09 R-3).

### A.9 S-13 Areas — DONE in code (2026-10-07)

`ccrs-area-core.ts` plans the Area file from the ledger and D-03. Production stays Update-only (4 Updates per batch, no Delete) until PREprod probe P-02 answers U-31. New codes: E45 (held lot reported in Sales Floor, advisory) and E46 (Area ledger contradicts D-03, blocking/advisory). N-01 and E23 are closed in code. See Part 09 S-13.

### A.10 S-17a every withheld row shown — DONE in code (2026-10-19)

The gate now keeps `rows`/`code`/`specPin`; the hub, the compliance report and the export refusal list every withheld or warned row grouped by reason, with a next step per environment. Fixes Part 17 §C.4 defects 2 and 3. See Part 09 S-17a.

### A.11 S-17b honest E47 rows + hub ledger self-check — DONE in code (2026-10-19)

- The column-6 orphan warning (U-60) is replaced by E47:
  - it comes from the planner's own withhold decision (legacy mode: blank-Product lots, blocking);
  - there is one row per product key, with the reason and every lot.
- E41 "not in the published menu" rows say why.
- The hub and the report run the export route's ledger self-check as blocking `L_*` issues, so a Sale of an unfiled withheld lot (`L_REF_INVENTORY` `[G L1302-L1304]`) is red on screen.
- See Part 09 S-17b and Part 17 §K.7.

### A.12 R6-1 uncertain ids settle by proof (both envs) or by the PREprod button — DONE in code (2026-10-20); owner applies 0284 by hand

- **Before:** an id CCRS refused with `Duplicate External Identifier` on our Insert became `uncertain` (0249), and nothing but a Service Desk copy could settle it. On 2026-10-20 that held 13 real PREprod lots out of every PREprod export for good, because PREprod cannot be reset `[EXAM L0518]` (evidence `evidence/2026-10-20-real-upload/`).
- **Now (migration 0284):**
  - `ccrs_prove_by_reference(env)` runs after every recorded answer, by paste or by email. An uncertain lot named by a submitted/confirmed row of a Sale/InventoryAdjustment file uploaded **after** the file that made it uncertain becomes filed (closed if QoH 0) `[G L1302-L1304]`.
  - `ccrs_preprod_settle_duplicates(by)` (PREprod only; the "Settle PREprod duplicates" button in the PREprod set-up box) files every PREprod Inventory/Product/Area id whose only problem is that refusal `[G L0246]`.
  - A reconciling file whose uncertain rows are all settled closes.
  - Production uncertainty is still settled only by a copy.
- See Part 09 R6-1.

### A.13 R6-2 InventoryTransfer.csv is filed from real deliveries — DONE in code (2026-10-21); owner applies 0285 by hand

- **Before:** InventoryTransfer.csv was emitted empty on purpose. That contradicts the guide: a receiver files it weekly `[G L1162]` and the retailer uploads "product, inventory and inventory transfer files" `[G L0143-L0144]`.
- **Now:**
  - Each accepted lot from a real delivery becomes one Insert row (E14). Cultivera migration lots are never sent: Cultivera already filed them.
  - The vendor's own id is kept raw at intake (N-02, migration 0285). A PDF-read id must be confirmed by the owner on the delivery page before it is filed.
  - The transfer ledger (`ccrs_transfer_slice`) stops a second Insert of the same `TR-` id (`Duplicate InventoryTransfer for Licensee` `[G L1190]`) and holds back ids still in flight.
  - The outbox self-check knows the transfer id column and checks that the To lot is held or reported in the same batch `[G L1207-L1209]`.
- See Part 09 R6-2.

### A.14 R6-3 Inventory.csv sends only what changed — DONE in code (2026-10-21); owner applies 0286 by hand

- **Before:** every live lot CCRS holds went out as an `Update` every week, changed or not, with UpdatedBy/UpdatedDate empty.
- **Rule:** "Inventory.CSV is required weekly by any licensed facility that owns the inventory, only when inventory exists that is unreported, or unreported updates to an existing inventory. No report is needed if there are no changes." `[G L0525-L0527]`; "if there is nothing new to report, there is no report to submit" `[FAQ L0049]`.
- **Now:**
  - Migration 0286 adds `ccrs_inventory_last_told(env, ids)`: for each lot, the payload of the last row CCRS ACCEPTED (from `ccrs_file_rows`, never `ccrs_filed_entities.last_payload`, which 0284 can set from a refused Insert) and whether a file naming it still waits for an answer.
  - An Update row is left out only when that answer is loaded, CCRS accepted an earlier row, nothing is in flight, no Sale / Adjustment / Transfer row of the batch names the lot, and every data cell is equal. Anything unsure is sent.
  - Every sent Update carries UpdatedBy (SubmittedBy) and UpdatedDate (batch day, never before CreatedDate) `[G L0234-L0242]`.
  - Left-out lots are listed in advisory **E51_INVENTORY_UNCHANGED_NOT_SENT**. Without the ledger, or before 0286 is applied, every row is sent as before.
- See Part 09 R6-3.

### A.15 R6-4 Integrator API client — BUILT, SWITCHED OFF (2026-10-21); needs LCB credentials

- **Before:** there was no API code at all (Part 18 rows 13-15 NOT BUILT).
- **Now:** a pure core and a server-only client follow the CCRS Integrator API Guide (Part 02 §3):
  - the token per env audience `[API L0119-L0127]`, cached until 15 min before expiry `[API L0137-L0138]`;
  - the multipart upload of one group with Bearer + X-Uploader-Email `[API L0080-L0085]`;
  - every documented answer `[API L0187-L0228]`;
  - integrator file names `[G L0047]`.
- Off unless `CCRS_API_<ENV>_ENABLED=true` and every credential is set. Nothing in the app calls it yet; the weekly upload stays by hand.
- See Part 09 R6-4.

### A.16 R6-5 Keyless Gmail sign-in for the CCRS mailbox monitor — BUILT (2026-10-21); needs the owner's Google setup

- **Before:** S-18a could sign in only with a service-account key file (option A) or an OAuth refresh token (option B). The owner's new Google organisation blocks key files (the secure-by-default policy `iam.disableServiceAccountKeyCreation`), so option A could not be set up.
- **Now:** a third mode, `workload-identity`, needs no key:
  - Vercel's per-run OIDC token is exchanged at Google STS (Workload Identity Federation);
  - the service account signs the same domain-wide-delegation JWT through IAM Credentials `signJwt`;
  - the oauth2 jwt-bearer step is unchanged.
- It is selected by four variables, `GMAIL_WIF_SERVICE_ACCOUNT_EMAIL`, `GMAIL_WIF_PROJECT_NUMBER`, `GMAIL_WIF_POOL_ID` and `GMAIL_WIF_PROVIDER_ID`. Mixing it with A or B is refused. With nothing set, the panel now names these four (the recommended way).
- Every Google refusal is turned into the fix. For example, a refused `signJwt` names the exact principal to grant.
- No package was added; the cron route did not change.
- See Part 09 R6-5 for the owner walkthrough.

### A.17 W-1 Hub keeps the chosen env; email Apply works — DONE in code (2026-10-30)

- **Before:** many redirects and links on the CCRS hub dropped `env`, so the page jumped back to production while the owner tested PREprod. Email Apply buttons searched both envs (often "ambiguous"), paged every file's issues, reported results at the top of a long page, and could time out.
- **Now:** every link, form and redirect carries the env (`hubHref`). Apply is scoped to the email's env, reads candidates in one light query, shows the result in the email panel, and buttons show a busy state.
- See Part 09 W-1.

### A.18 W-2 Hub shell renders at once; heavy panels stream — DONE in code (2026-10-30)

- **Before:** the hub awaited every read (batch build, 36 scoreboard queries, every file's issues, the clean-up scan, the medical scan) before the first byte. One throw blanked the page, and the buttons gave no sign they were working.
- **Now:**
  - The shell awaits only small reads.
  - The heavy panels stream behind `<Suspense>` from settled promises, and the batch is built once per render.
  - Production reads half the scoreboard.
  - A failed build blocks both Step 3 buttons and is shown in Step 2.
  - Every hub button shows a busy state.
- See Part 09 W-2.

### A.19 W-3 Never send a record twice while its file waits; route adjustments — DONE in code (2026-10-30)

- **Before:**
  - Product and Inventory Inserts and sale lines in a file still waiting for its CCRS answer were sent again on any rebuild.
  - Every InventoryAdjustment was re-Inserted on every rebuild, with no ledger check. This produced the 2026-10-25 "Duplicate External Identifier" and "Duplicate Sale" answers [G L0219-L0221, G L1412].
- **Now:**
  - Those rows are held with advisory E61: sent, not owed.
  - Adjustments CCRS holds are skipped (E62 warning). Unproven ones are held back and owed (E62 error).
  - The hub groups E61 rows under "already in a file waiting for its CCRS answer", with the answer/Abandon step.
- See Part 09 W-3.

### A.20 C1 Transfer id = lot id; vendor id kept; transfer corrections by Update — DONE in code (2026-10-30)

- **Before:**
  - Transfers were filed as `TR-<lot id>`, which the examiner says is wrong: "you can not have a suffix" [EXAM2 L0056].
  - New lots got our hyphenated copy of the vendor's dotted id.
  - A filed transfer could never be corrected.
- **Now:**
  - The transfer id is the lot id. Legacy `TR-` filings are recognised and never re-sent.
  - Lots from WCIA JSON or CCRS csv keep the vendor's id byte for byte (no collision, never renamed after filing).
  - A changed transfer CCRS accepted shows as E63 with **Approve correction**; once approved it is sent as an Update with the same id [EXAM2 L0058] [G L0247]. This needs migration 0325.
- See Part 09 C1.

### A.21 P-F PREprod final: Product Update stamped, Inventory strain filled or held, Area counted when held — DONE in code (2026-10-31)

- **Before:**
  - Product Update rows went out with blank UpdatedBy/UpdatedDate. CCRS refused them [G L0234-L0242].
  - Inventory rows for products without a strain went out with a blank Strain. CCRS refused them [G L0551-L0554].
  - Those CCRS messages were unknown to the hub, so the scoreboard said "answer unclear".
  - Area failed even though CCRS held Sales Floor.
- **Now:**
  - Updates are stamped and verified.
  - A blank Strain is filled from CCRS's last accepted value (E65), else held as E64.
  - The four messages are known and plain-worded.
  - Area passes when CCRS holds it.
- See Part 09 P-F.

### A.22 D227 Sale excise identity; hub knows the message; re-send refused rows — DONE in code (2026-11-10)

- **Before:**
  - PREprod `Sale_413541_20261110101609.csv`: CCRS refused 2 of 1,332 rows with `Cannabis Excise Tax does not equal 37% of Unit Price`.
  - The exporter rounded the unit price (`round(shelf/1.463)`) and the line base (`round(qty x shelf/1.463)`) separately. For 3 x $18.00 it printed 3 x 12.30 - 0.00 = 36.90 but sent excise 13.66 (37% of 36.91). CCRS checks `round(37% x (Quantity x UnitPrice - Discount)) == CannabisExciseTax` exactly [G L1374, L1377] [FAQ L0153-L0160]. All 1,330 accepted rows satisfy that identity.
  - The message was unknown to the hub, so its error email waited unapplied.
- **Now:**
  - `ccrsSaleLineMoney` (tax-base-core) decides UnitPrice, Discount and both taxes together. The printed row always equals the taxed base. UnitPrice is lifted by at most 1 cent when needed, and Discount absorbs the rest. It is used by the weekly Sale exporter and the return snapshot. Partial-return Updates print excise as 37% of the printed remaining base.
  - The message is known (row class, fix-resend), with a triage rule (`excise_not_37pct`) and a scoreboard next step.
  - An errored Sale file with refused rows has **Re-send refused rows**. It rebuilds those dates with today's exporter, keeps only the `rejected` rows (never `uncertain`), checks each one against the identity, runs the ledger self-check and stores the new file in the outbox.
- See Part 09 D227.

### A.23 D251 Held-back lots from week 11/01; production silence = accepted — DONE in code (2026-11-18)

- **Before:**
  - 155 restock lots (an "-onboarded" size inside another product's card) had no Product, so E41 held them.
  - 48 Cultivera-era lots had on hand above our received figure (E8 [G L0597]), though CCRS's own InitialQuantity was high enough.
  - 14 CCRS ids appeared twice (vendor re-used a barcode), so E60 held 28 rows [G L0219-L0221].
  - Update lots with a blank strain were held as E64 even when CCRS had filed a strain.
  - On production, silence after 60 minutes went to "reconciling", but production never sends a success email.
- **Now:**
  - Each restock lot gets its own Product copied from its visible card, with its own key and weight [G L0581].
  - Those E8 lots send CCRS's filed InitialQuantity; the 4 above even that stay held.
  - One combined row per re-used id (sums, earliest date); unreadable numbers keep the hold.
  - A blank strain takes the strain CCRS filed when that strain is on file [EXAM2 L0035].
  - On production, "No email after 60 minutes: accepted" records success.
- See Part 09 D251.

### A.24 D252 Production answers hours later; garbled Product names — DONE in code (2026-11-18)

- **Before:**
  - The walkthrough unlocked the next group after a 10-minute timer, but production answered hours later. The 11/17 Sale was checked before Inventory was processed, so 313 rows on new lots were refused.
  - 80 Product and 12 Strain names in the ledger seed carried a garble from the examiner's export (UTF-8 read as Windows-1252). The 7 lots that used one were refused by CCRS, which checks the lot's Product by its Name [G L0576].
  - D251 treated production silence as success.
- **Now:**
  - Each group stays locked until CCRS's email on the group before it is applied (and at least 10 minutes).
  - Ledger names are repaired on read (strict decode; anything doubtful stays as it is), so Inventory rows carry CCRS's clean Product name.
  - Production and PREprod error subjects and the production success subject are recognized.
  - Silence records no-email again on both envs.
- See Part 09 D252.

### A.25 D253 Assisted CCRS uploader — DONE in code (2026-11-19)

- **Before:**
  - Every CCRS file was uploaded by hand, one group at a time, and the owner waited hours for each production email before the next group (D252).
- **Now:**
  - The owner logs into CCRS himself in Chrome; a paired Greenway extension uploads the run's files through the same web form, group by group, each group only after the CCRS emails of the one before were applied and accepted.
  - The run applies its own CCRS emails as the owner who started it, stops on any refusal or unknown result, and alerts by email and push.
  - Nothing uncertain is re-sent; a file with an unknown result blocks new runs until settled.
- See Part 09 D253.

### A.26 D254 Uploader keep-alive, log-in alert, PREprod practice set — DONE in code (2026-11-19)

- **Before:**
  - While a run waited hours for CCRS's email, the CCRS session ended. The next group then waited on "log in" with no alert.
- **Now:**
  - Log-in alert (always on): one email and push per held file after 2 minutes of waiting on log-in, account or tab.
  - Keep-alive (off unless `CCRS_KEEPALIVE=on`): while waiting for email or the gap, extension 1.1.0 re-reads the logged-in page every 10 minutes. It never uploads.
  - Hub button "Make PREprod test files" puts a fresh seven-file practice set (one per type) in the PREprod outbox.
- See Part 09 D254.

### A.27 D255 Old CCRS emails no longer hide or block the uploader — DONE in code (2026-11-19)

- **Before:**
  - The hub listed only the newest 25 emails. 21 open PREprod emails from 10/20-10/25 were out of sight, and the uploader refused to start on them.
- **Now:**
  - The hub lists every open email.
  - "Set aside old emails" sets aside each open email whose files are all already closed or abandoned, with a note. Anything else stays.
  - The start blocker names the oldest date and the button.
- See Part 09 D255.

### A.28 CV-ML Lines Cultivera's export left out of a rebuilt manifest: DONE in code (2026-11-30)

- **Before:**
  - Ceres ORD-44778 (manifest 00005187025265601) has 9 lines. Its rebuilt manifest holds 2 lots, because Cultivera's POS export had only 2.
  - CCRS holds all 9 (ledger `seed`, each with a filed Product), but we had no lot to sell for 7 of them.
  - Measured across all rebuilt manifests: 459 carry `other_lines` (9,343 lines).
- **Now:**
  - `/admin/menu-imports/missing-lines` adds the left-out lines from the vendor's own WCIA document.
  - Each new lot's CCRS id is the vendor's barcode byte for byte, so it routes as an **Update** under the filed name. It is never an Insert: an External Identifier "must be unique for each row" [G L0219-L0221], and CCRS answers a second Insert of a held id with `Duplicate External Identifier` (§H #3).
  - The `MIGRATION_MARKER` note keeps it off InventoryTransfer, because the transfer was Cultivera's.
  - It refuses a barcode CCRS does not hold with a named product, any barcode that already has a lot, an unread ledger, another license or manifest number, and a failed lab.
  - The re-home leaves added lots alone (`isAddedLineLot`). Rollback removes only untouched added lots.
- See `docs/cultivera-missing-lines-ord44778.md`. Mutations M620-M635.

### A.29 GW-067 SalesTax uses the rate of the day of the sale: DONE in code (2026-12-25)

- **Before:** the Sale builder read one stored sales tax rate from the settings when the file was built. A file built in January for the week of 12/27 to 1/2 would have put one rate on both sides of 1/1/2027, when Port Orchard goes from 9.3% to 9.4%.
- **Now:** each row takes the rate of its own Pacific sale day from the dated schedule (`sales-tax-schedule-core.ts`), the same one the register, the receipts and the books use. The column is still state plus local retail sales tax [G L1456]. Excise is still 37% of the printed base, so the identity in A.22 is untouched.
- **Proof:** `tests/compliance/sales-tax-rate-by-day.test.ts`; `d227-ccrs-sale-excise-identity.test.ts` still passes.

### A.30 GW-068/069/110/118 Every sold lot reported; honest week status: DONE in code (2026-12-25)

Cause: Product rows came only from published menu cards, so a received lot whose
card was missing or hidden had no Product row, its Inventory row was withheld
(E41/E52) and its sales were held (E56). 895 sale lines from seven weeks were owed.

- Product rows now also come from the received lot itself (`ccrs-lot-facts-product-core`):
  name, inventory type and strain as accepted from the vendor. Nothing is guessed: a lot
  with no name, no type or two types that disagree stays held with that reason, and
  so does an unaccepted quarantine lot. The type still has to match the examiner's product
  categories [G L1351].
- Owed Sale and InventoryAdjustment rows of earlier weeks go out with the next upload,
  under their real ids and dates (`readLateHeld`, `resolveLate`). A Sale row still needs an
  accepted lot id ("Invalid InventoryExternalIdentifier" [G L1302-L1304]), so rows whose lot
  is refused at the last check stay owed. No earlier week has to be rebuilt.
- A completed line that cannot be written is owed as `E66_SALE_LINE_LEFT_OUT`, never
  dropped without a word. Next free code: E67.
- `on_time` is the Pacific day the first fully uploaded emission of the week finished
  (`ccrs-week-status-core.weekUpload`), not the day it was recorded. Past weeks:
  `docs/sql/gw110_ccrs_on_time_backfill.sql` (owner-applied).
- The week table says "Submitted, N sale lines held" until nothing is owed. The hub shows the
  register-to-CCRS tie-out, Books Health has "Every sale was reported to the state", and Fix
  later shows the dollars.
- Reminders added Saturday from 7 pm and Sunday from noon Pacific.

## B. Gap matrix — errors (blocking) and warnings

Legend: **Spec** = LCB text pin; **Code** = current behaviour pin; **Fix** = what the slice must do; **Slice** = Part 09 id.

| ID | Status | Spec | Code (today) | Fix | Slice |
|---|---|---|---|---|---|
| E1 | PARTIAL | Header `SubmittedBy` required `[G L0209-L0253]`; filename needs license `[G L0046]` | `ccrs-batch.ts` L444 blocks when `license_settings.license_number` empty; editor only on Reports tab | Move `LicenseSettingsForm` into hub Step 0 "Licence & identity"; block-with-link instead of dead end | S-08 |
| E2 | DONE | — | L452 Supabase not configured | none | — |
| E3 | DONE | ExternalIdentifier required `[G L0224]` | L572-L587 counts lots with no id (practically unreachable given LOT-uuid fallback) | keep; add row list (see W12) | S-03 |
| E4 | DONE | Product category/type enums `[G]` p.13-15 | L287/L301 blocking message | keep; add fix-link to type mapping UI | S-08 |
| E5 | DONE | header/NumberRecords/enums | `verifyCcrsFile` | keep | — |
| E6 | DONE | numeric columns | `verifySaleNumericColumns` L676 | keep | — |
| E7 | DONE (S-02) | "TotalCost cannot equal 0" `[G L0614]`; trade samples $0.01 `[FAQ L0035]` | L384 emits `0.00` when `unit_cost_minor_units` null | Pre-flight error per lot: TotalCost ≤ 0 → blocking, with link to the lot cost editor; samples (`is_sample`, 0024 L32) → emit `0.01` and require name/description "Trade Sample" `[FAQ L0035]` | landed `ccrs-preflight-core.ts` |
| E8 | DONE (S-02) | "QuanityOnHand is greater than InitialQuantity" `[G L0597]` (sic) | no comparison | Pre-flight error when `on_hand_qty > received_qty`; link to lot | landed `ccrs-preflight-core.ts` |
| E9 | DONE (S-02) | UnitWeightGrams required; "If Useable Cannabis is selected, Unit Weight Gram cannot be 0" `[G L0434]`; other types "can be reported as 0" `[G L0490]`; FAQ unit examples `[FAQ L0061-L0066]` | L249 `?? ""` | Blank → `0` for non-Usable types; Usable Cannabis / Cannabis Mix Packaged with 0/blank → blocking error with link | landed `ccrs-preflight-core.ts` |
| E10 | **DONE — demoted to WARNING by R5-3 (2026-10-20); the row was never withheld** | Description required when Usable Cannabis or Cannabis Mix Packaged `[G]` p.14 — **stated only as a Note `[G L0482-L0483]`, and CCRS does NOT enforce it**: T-19 uploaded an empty Description for Usable Cannabis and was **accepted** `[OBS 2026-09-17 T-19]` | none | **warning, not a blocking error; stop withholding the row.** Today `productRowIssues()` (`ccrs-preflight-core.ts` L342) emits `E10_DESCRIPTION_REQUIRED` and the builder withholds the row, so we would refuse to file a product CCRS would accept — and every Inventory row referencing it then fails `Invalid Product` (E20). **Withholding is the more dangerous failure.** Keep surfacing it: the Note is real and LCB may begin enforcing (U-21) | landed `ccrs-preflight-core.ts`; demote in S-02b |
| E11 | DONE (S-02) | "Strain name is invalid, cannot be Unknown, THC, or Other" `[G L0358]`, `[FAQ L0014-L0015]` | none | blocking error; link to `knowledge-base/StrainEditor.tsx` | landed `ccrs-preflight-core.ts` |
| E12 | DONE (S-02) | "CannabisExciseTax does not equal 37% of UnitPrice" `[G L1377]`; worked example `[FAQ L0155-L0160]` | computed once, never re-checked | Per-row identity check `round(37% × (Qty×UnitPrice − Discount)) == CannabisExciseTax` (±1¢) unless SaleType RecreationalMedical with exemption; blocking | landed `ccrs-preflight-core.ts` |
| E13 | DONE (S-02) | "Inventory AdjustmentDetail missing" for Other/Theft `[G L1111]` | `adjustmentDetail()` L127 returns `""` | `mapAdjustmentRow` → blocking when reason ∈ {Other, Theft} and detail empty; the customer-return path already writes a note (`disposition.ts` L679-L684) so this mainly guards manual adjustments | landed `ccrs-preflight-core.ts` |
| E14 | **DONE in code (R6-2, 2026-10-21); owner applies 0285 by hand** | InventoryTransfer required for receivers `[G L1162]`, `[G L0126-L0128]`, `[G L0143-L0144]`; all fields required; errors `[G L1190-L1205]` incl. "ToLicense cannot be the same license number as FromLicense" | `ccrs-transfer-core.ts` `buildTransferRows` | Rows: From = vendor license (`vendors.license_number`, else the manifest's), To = our license, FromInventoryExternalIdentifier = the vendor's raw id (N-02), To = our lot id, Quantity = received_qty, TransferDate = received_on (Pacific day, no tz shift), ExternalIdentifier = `TR-<our lot id>`, Insert. Blocking: E14_TRANSFER_FIELD_MISSING, _VENDOR_ID_UNKNOWN (PDF-guessed id not confirmed), _SAME_LICENSE, _QUANTITY. Advisory: _LEDGER_WITHHELD (id in flight), _LOT_NOT_REPORTED (To lot neither held nor in this Inventory.csv `[G L1207-L1209]`) | R6-2 |
| E15 | OPEN | Errors arrive only by email `[G L0051]`; only the uploader gets it `[FAQ L0102]` | ledger has `error_status` + free `error_notes` only | New table `ccrs_upload_events` (week_key, file_type, file_name, uploaded_at, portal_env prod/preprod, lcb_email_raw, triage_json, resolved_at) — the pasted email becomes the LCB verdict; ledger derives `error_status` | S-06 |
| E16 | PARTIAL | ~60 error strings in Part 02 §1 | 10 triage rules | Extend RULES to every error string in the guide with a pin per rule; every rule maps to a fix-link target | S-06 |
| E17 | OPEN | — | Walkthrough progress in localStorage L54-L64 | Persist step state in `ccrs_upload_events` (same as E15) so phone/desktop agree and the ledger sees "Group 1 uploaded at 14:02" | S-06 |
| E18 | OPEN | — (owner Q6) | two pages | `/admin/reports/compliance` → one card linking to hub; all blocks moved | S-08 |
| E19 | **DONE (R5-3, 2026-10-20)** — the verifier's NumberRecords check runs on the final csv in the export route; proven on the real T-54 file | `NumberRecords` must equal the data-row count `[G L0203]`; observed `CheckSum and number of records don't match` `[OBS 2026-09-17 T-54]` | `assembleCcrsFile` writes the count but nothing re-verifies it after row withholding | Assert `NumberRecords == rows.length` as the **last** step before write. **Critical interaction:** S-02 withholds failing rows *after* the count may already be computed — a withheld row could silently invalidate the whole file | S-02b |
| E20 | **DONE (S-12b `L_REF_PRODUCT`, proven by R5-3 on the real T-37 file)** | Inventory→Product join is **exact-match**; `Invalid Product` `[OBS 2026-09-17 T-37]`, `[G L0579-L0583]` | Product names composed independently per file; never cross-checked | Before emitting Inventory, assert every `Product` value exists byte-for-byte in the Product file/ledger | S-02b |
| E50 | **DONE (R5-3, 2026-10-20)** | "Only Medical Sales can be 0" `[G L1378]`, `[G L1460-L1461]`; observed `Only Medical Sales Excise tax can be 0` (T-42) | `verifySaleExciseRule` in `verifyCcrsFile` | blocking error per row | R5-3 |
| W1 | OPEN→error | Sale InventoryExternalIdentifier required `[G]` Table 6 p.41 | `ccrs-sales.ts` L447 warning | severity error + row list | S-03 |
| W2 | OPEN→error | same | L452 fell back to POS key | error unless the key is proven filed (Part 07) | S-03 |
| W3 | keep | — | L457 sanitized ids | warning | — |
| W4 | OPEN→error | "Sold item cannot be in Quarantine" `[G L1305]` | L462 warning | error + row list; also fix inconsistency: sale lot index treats only `status==="quarantine"` as quarantined (`ccrs-sales.ts` L163) while inventory builder treats `recalled` too (L383) → align both on one pure predicate | S-03 |
| W5 | OPEN | — | L467 skipped lines count | warning + row list (line ids) | S-03 |
| W6 | DEFERRED (owner) | medical `[FAQ L0117-L0121]` | L470-L489 | Part 10 | S-10 |
| W7 | keep | StrainType enum `[G]` p.12 | L185 defaulted to Hybrid | warning + link | S-03 |
| W8/W9 | keep | — | L273/L298 | info | — |
| W10/W11 | keep | Name 75 / Description 250 | L307/L322/L314 | warning + link | S-03 |
| W12 | OPEN→error | — | L368 lot skipped no id; capped 25 (L416) then 5 (L624-L636) | error + full row list (no caps on errors) | S-03 |
| W13 | OPEN | Product must exist `[G L0579]` | L379 lot has no product name | warning + link to `menu-imports` | S-03 |
| W14 | keep | ExternalIdentifier rules | L414 | warning | — |
| W15 | OPEN→error | no Product file possible | L471 no published menu; L599 orphan lots | error | S-03 |
| W16 | OPEN | — | `ccrs-inventory-adjustment.ts` ~L100 skipReason | warning + row list | S-03 |

## C. New flags found in this session (N-series)

| ID | Status | Spec | Code | What to do | Slice |
|---|---|---|---|---|---|
| N-01 Area "Quarantine"=TRUE | **CLOSED in code by S-13 (2026-10-07)** | `[G L0298]`, `[FAQ L0051]`, `[G L1305]` | The quarantine Area is gone. Every lot → `Sales Floor`, IsQuarantine FALSE. Held lots → advisory E45. | In-app hold is unchanged. OD-3 (what hold should mean) is still the owner's. | S-13 |
| N-02 vendor id lost at intake | **DONE in code (R6-2, 2026-10-21)** | InventoryTransfer needs the vendor's exact `FromInventoryExternalIdentifier` `[G L1158-L1205]`; wrong value → "Invalid FromInventoryExternalIdentifier" `[G L1191]` | Migration 0285: `inventory_lots.vendor_inventory_external_id` (raw, never sanitized, ≤100) + `_source` (wcia_json / ccrs_csv / pdf_guess / owner_entered / unknown). Intake stores it; fill-only backfill from `lot_code` (Cultivera migration lots excluded, audited). PDF guesses must be confirmed on the delivery page ("Vendor inventory id" field) | Remaining: U-76 (how reliable PDF ids are) | R6-2 |
| N-03 Insert-only Inventory | **Insert/Update routing DONE (S-05 ledger); re-send of unchanged lots DONE in code (R6-3, 2026-10-21; owner applies 0286)** | "Update … The record doesn't exist, so an error message would be received" `[FAQ L0052-L0053]`; Duplicate rules per file | every Inventory row `Insert` (L411) every week; Strain duplicate = no action `[G L0325]`; InventoryTransfer duplicate = error `[G L1190]`; Sale duplicate = error `[G L1390]` | Track `ccrs_first_reported_at`/`ccrs_last_reported_at` per lot (or per week in `ccrs_upload_events`); emit Insert once, Update after (with UpdatedBy/UpdatedDate `[G]` p.8); the Inventory guide p.16 says file is required weekly "only when unreported/updates" — so also stop re-sending unchanged lots. Settle behaviour of re-Insert in PREprod first (**U-05**). | S-05 |
| N-04 header padding | **FLAGGED (default OFF)** — S-01 | templates pad header rows with commas `[TPL * R1-R3]` | `padHeaderRowsForTemplates` added to `ccrs-batch-core.ts`; **opt-in only**, NOT wired into `assembleCcrsFile`, goldens unchanged | Still blocked on **U-03**: prove in PREproduction whether CCRS requires padding. Both shapes are tested to pass `verifyCcrsFile`. If PREprod rejects the unpadded shape, wire it in and regenerate goldens | S-01 / U-03 |
| N-05 UTC file stamp | **DONE** — S-01 | "file name should be referenced in PST" `[FAQ L0075]` | `ccrsFileStamp` now uses `pacificParts()` (`America/Los_Angeles`), the existing shared helper — no second timezone implementation | Covered by `tests/compliance/ccrs-file-stamp.test.ts` (19 tests: DST spring-forward/fall-back, midnight, winter PST, 14-digit width). Goldens unchanged — the fixture instant is the same Pacific day | S-01 |
| N-06 gate self-test never run | **DONE** — S-01 | — | `__runCcrsSubmitGateTests` now imported and executed by `tests/compliance/pure-selftests.test.ts` (47 → 48 tests); the gate reports "all 10 tests passed" | Proven able to fail: mutation M7 (`submittable: true`) turns the suite red | S-01 |
| N-07 stale prose | OPEN | API guide exists (Part 02 §3); no "Processing Status" page in guide | `docs/CCRS_SELF_REPORTING_GUIDE.md` A5.4 "Processing Status (PST)", Part C "no API" | correct both to point at Part 02 | S-08 |
| N-08 duplicate strain benign vs Strain file weekly | INFO | "Duplicate Strain" = no action `[G L0325 L0359]` | triage rule `duplicate_strain` benign — correct | none | — |
| N-09 SaleDetail uniqueness | INFO | "All records with the same SaleExternalIdentifier have a unique SaleDetailExternalIdentifier" `[G L0397-L1399]` | `${saleExternalId}-${l.id.slice(0,8)}` L417 — 8 hex chars of a uuid; collision within one order practically impossible; `checkSaleIdentifierIntegrity` (`ccrs-identifiers.ts` L146) exists | keep; ensure integrity check is in the gate as error | S-03 |
| N-10 WA.gov | CLOSED 2026-10-19 by S-17c (Part 11 §G); was OPEN | Oct 2026, manual account `[FAQ L0010-L0012]` | `PORTAL_URL` L30 + SAW wording in walkthrough and `docs/CCRS_SELF_REPORTING_GUIDE.md` | Part 11 | S-09 |

## D. Known conflicts between repo prose and the LCB sources (LCB wins)

1. `docs/CCRS_SELF_REPORTING_GUIDE.md` A5.4 "Processing Status (PST)" page — no such page in `[G]`; "PST" in `[FAQ L0075]` is the time zone.
2. `docs/CCRS_SELF_REPORTING_GUIDE.md` Part C "no API" and `[FAQ L0179]` — superseded for integrators by the Aug 2026 API guide (Part 02 §3). Licensee flow unchanged.
3. `ccrs-batch.ts` L551-L555 comment "retail intake is reported via Inventory.csv" — contradicted by `[G L1162]` and `[G L0143-L0144]`.
4. `buildAreaFile` semantics — contradicted by `[G L0298]` / `[FAQ L0051]` (N-01).
5. `ccrs-identifiers.ts` L37-L39 comment "hyphens are widely accepted and used by integrators" — not in any LCB text; treat as UNVERIFIED (**U-06**) and test in PREprod with a hyphenated id.

## E. Test coverage baseline (at Part 03 commit)

- `tests/compliance/ccrs-batch.test.ts` — 41 tests green; golden CSVs for 7 files (`SubmittedDate,06/15/2025`, CRLF).
- `tests/compliance/pure-selftests.test.ts` — 48 green; runs the `__run…Tests()` of the pure cores **including** the submit gate (N-06 closed in S-01).
- No test exercises: E14 conditions, N-01 area semantics, ledger↔email linkage, walkthrough persistence.
- **S-02 closed the E7–E13 hole.** `tests/compliance/ccrs-preflight.test.ts` (59 tests) covers every one of them, `tests/compliance/ccrs-preprod-generator.test.ts` (12 tests) guards the files we upload, and `scripts/ccrs-bible/mutate_check.py` proves those tests can fail (24 mutations, 0 survived). Filename PST and header padding were closed earlier in S-01.

---

## H. CCRS's real error vocabulary (observed 2026-09-17)

These 11 strings are **ground truth**, captured from the files CCRS returned. They replace
every predicted wording in this document. Raw files:
`docs/ccrs-bible/evidence/2026-09-17-preprod-run/errors/`.

Four differ from what we predicted, and one word — **CheckSum** — appears in **no** LCB
document at all (verified: 0 hits for `check ?sum` across all seven source texts). **CCRS's
error vocabulary is not a subset of its own guide**, which is why these must be stored as
fixtures rather than inferred.

| # | Verbatim `ErrorMessage` | File | Gate | Note |
|---|---|---|---|---|
| 1 | `Duplicate Strain. The Strain must be unique for the LicenseNumber` | Strain | — | Harmless `[G L0325]`; do **not** block |
| 2 | `Strain name is invalid cannot be Unknown THC or Other` | Strain | E11 | confirmed (no commas, unlike the guide's prose) |
| 3 | `Duplicate External Identifier` | Area, Inventory | ledger | needs filed-id state |
| 4 | `If Useable Cannabis is selected Unit Weight Gram cannot be Zero` | Product | E9 | confirmed; LCB's own spelling *Useable* |
| 5 | `Total Cost cannot equal zero` | Inventory | E7 | confirmed |
| 6 | `QuantityOnHand is greater than InitialQuantity` | Inventory | E8 | confirmed; spelled correctly here, unlike `[G L0597]`'s *QuanityOnHand* |
| 7 | `ExternalIdentifier not found` | Inventory | ledger | the Update-before-Insert failure |
| 8 | `Invalid Product` | Inventory | **E20** | exact-match join |
| 9 | `CheckSum and number of records don't match` | Inventory | **E19** | undocumented vocabulary; file-fatal |
| 10 | `Inventory Adjustment Details missing` | InventoryAdjustment | E13 | confirmed |
| 11 | `Only Medical Sales Excise tax can be 0` | Sale | E12 | **differs from prediction**; names *Excise* explicitly → `OtherTax` **is** the 37% excise and 0.00 is legal only when medical |
| 12 | `Operation is invalid must be Insert, Update or Delete` | Product | **E42** | observed P20261005A: the symptom of a comma inside a value — CCRS split the row, the Operation column received a shifted blank. Not an Operation bug |
| 13 | `UpdatedBy is required for Update or Delete Operations` | Product | verify | observed 2026-10-31 PREprod; fixed by P-F stamp `[G L0234-L0236]` |
| 14 | `UpdatedDate is required for Update or Delete Operations` | Product | verify | observed 2026-10-31 PREprod `[G L0237-L0242]` |
| 15 | `UpdatedDate must be a date for Update and Delete operations` | Product | verify | observed 2026-10-31 PREprod `[G L0237-L0239]` |
| 16 | `Strain is required` | Inventory | **E64** | observed 2026-10-31 PREprod `[G L0551-L0554]`; filled from CCRS's last accepted strain or held |
| 17 | `Cannabis Excise Tax does not equal 37% of Unit Price` | Sale | identity | observed 2026-11-10 PREprod (2 of 1,332 rows) `[G L1374, L1377]`; the guide words it `CannabisExciseTax does not equal 37% of UnitPrice`; fixed D227 (`ccrsSaleLineMoney`) |

### Coverage against the 14 real rejections

| | caught | |
|---|---|---|
| existing gates today | **6 / 14** | E7, E8, E9, E11, E12, E13 — every S-02 gate fired on real CCRS output |
| + E19 + E20 | **8 / 14** | both purely local, no server state |
| + identifier ledger | **12 / 14** | the 3× `Duplicate External Identifier` + `ExternalIdentifier not found` |
| remainder | 2 | benign `Duplicate Strain` — never block |

Reproduce: `python3 docs/ccrs-bible/evidence/2026-09-17-preprod-run/coverage.py`.

**S-02 is validated.** Every gate it shipped fired correctly against the live system. The
remaining gap is not in the rules, it is in the **state** we do not yet track.

### The two structural facts about error files

1. **`ErrorMessage` is per-FILE, not per-row.** The same string is copied onto every
   returned row — including provably innocent ones (`AREA-2` in T-17 had never been
   submitted). **Never render "row N is the problem" from this column.** Re-derive the
   offending row with our own pre-flight; CCRS's text is the *file's* verdict.
2. **Column order is not stable.** Inventory returns `ErrorMessage` **third** plus a
   trailing `InventoryIdentifier` we never sent; Product moves `UnitWeightGrams` last.
   **Parse by column name, never position.**
