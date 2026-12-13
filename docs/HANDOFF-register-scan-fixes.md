# HANDOFF: Register scan fixes (QR codes, scan logging, duplicate barcodes, expiry, lot counts, menu card names)

> **Give this whole file to the next session.** It contains everything needed to continue: the owner's words, rules, what has been measured, where the code lives, the plan, and how to work safely in the sandbox.
>
> **Written:** 2026-12-13, Pacific business clock. The DB "today" was 2026-12-13.
> **Author identity for all commits:** `Greenway Dev <dev@greenwaymarijuana.com>` (AGENTS.md rule 7).
> **Branch:** `register-scan-fixes-wip`. It is pushed with **no PR**. This file also lives there as `docs/HANDOFF-register-scan-fixes.md`.

---

## 0. TL;DR: where to start

1. **Read `AGENTS.md`** in the repo (the standing rules, all of them, binding).
2. **Do NOT open a PR and do NOT merge** until Michael says the other agent (reports work) is finished. Push WIP to `register-scan-fixes-wip` only.
3. **Do NOT touch any reports code.** Another agent owns it. Recent main commits are `ATM-R1 …` reports work.
4. **Sandbox hygiene (critical):** the last sandbox died from **disk pressure**, with the disk 93% full. `node_modules` alone was 839 MB. See §9: shallow clone, no full `npm ci` unless unavoidable, and push after every step.
5. **Get DB access.** Ask Michael to log into the Supabase dashboard in the agent browser (project `gidjmpjexowzorfdfbss`), then recreate the `qq.sh` helper (§8).
6. **Work order** (each item has a section below):
   - (A) Scan logging, the biggest and most valuable item (§5).
   - (B) Duplicate-barcode rule (§4).
   - (C) Expiry correction (§6).
   - (D) Lot count check (§7).
   - (E) Re-derive and fix the menu card name mismatches (§3).
   - (F) QR-code follow-ups (§2).
7. Finish with a report to Michael that includes the **pins** (§1.3) and the **QR findings table** (§2).

---

## 1. The owner's request and constraints

### 1.1 Verbatim request (rule 1, record verbatim)

> "I am ready to work on the QR code issue and the other smaller fixes, menu card names that don't match, logging failed/ all scans so we know when one failed or is not in the system etc, duplicate barcode rules, expiry corrections, and the lot count check. I have another agent working on the reports where you left off, the sandbox is too unstable to continue with that work, but I think there is enough room left to complete these small issues. Here is a list of what the QR codes are from several products, this is from my employee, " 420 sunflower oil cbg 07825682862 / 420 sunflower oil cbn 07825682877 / Argo couture 4:1 cbc 18825584578593467 / Argo couture 4:1 cbg 18825672070775542 / Argo couture 1:4 thc 18823537980231348 / Argo couture 4:1 cbn 18825672389818305 / Good good: chemdawg Runtz, animal cookies, candy gas,g45, and blue jet fuel have this number: 603353555". Good good clearly is wrong, that's the ubi not the lot numbers. The others look more plausible, but will need your help checking. Please query the database regarding these products, then complete all work. Push it out of the sandbox, use git in some way if possible, or use the shared workspace folder we have available here. Don't commit work to git yet though, we need to wait until the other agent finishes the reports. Please complete all work and keep it safe. Follow the standing rules. Thank you."

Later messages, verbatim:
- "you are back in. please continue. follow the standing rules. thank you."
- "please open supabase on the browser again, it is not responding for me. also, you need to do a massive purge beyond whats been done before, we have to reclaim much more space or the sandbox will keep reseting. its a memory issue. if you need something from git, refetch it, or do something that helps limit how much space we take up in here. once we get this last fix done, I will open a new session and start fresh with more space. but for now, purge baby purge. I dont like seeing sandbox reset expressed by you every other command, and you keep losing work and connections. follow the standing rules. thank you."
- "the browser is not working. I need you to write up an incredibly well documented .md file for me to give to you in another session, this sandbox environment is toast I think. please include everything you will need to continue this task. include the lot codes I gave you plus all related data you already have done. be all inclusive. I want to be able to give this to you and you then know exactly where to start, what to do, how to do it, and where to find what you need. follow the standing rules. thank you."

### 1.2 How "don't commit to git yet" was interpreted
- **Allowed:** WIP commits pushed to the non-main branch `register-scan-fixes-wip`, which keeps the work safe from sandbox resets (rule 14).
- **Not allowed:** opening a PR, merging, or pushing to main.
- **When Michael says go:** rebase the branch onto the latest `origin/main`, open the PR, wait for CI to pass (`build`, `compliance`, `migrations`), and **rebase-merge only**: `gh pr merge <n> --rebase --delete-branch --admin` (rule 6; **never squash**). Then verify production through the `Vercel – greenway_website` status context (rule 13).

### 1.3 Pins: repeat these in every report to Michael
- Payroll and crypto are **excluded and untouched**.
- The non-cannabis brand_id work (**S6b**) is **on hold**.
- Reports work belongs to **another agent**. Do not touch it.

### 1.4 Standing rules that matter most here (full text is in AGENTS.md)
- **Rule 2:** ground every decision in verified fact; if unsure, ask.
- **Rule 3:** AI output is drafts-only.
- **Rule 5:** pure `*-core.ts` plus `__run…Tests()` self-tests.
- **Rule 7:** author is Greenway Dev.
- **Rule 8:** money is in cents.
- **Rule 9:** use Pacific time.
- **Rule 11:** receiving intake is the only product door. Fix order is intake, then mastering, then POS, then Cultivera last.
- **Rule 12:** crons are idempotent.
- **Rule 15:** every migration states its grants in full, with a PG check proving them. Every DB call reads its error. Update the DB contract after any `.from()` / `.rpc()` change: `npx tsx scripts/platform/build-db-contract.ts`, then commit `src/lib/platform/db-contract.generated.json`.
- **Rule 18:** read only what you need, page every list, and give any forever-growing table a retention plan in the same PR.
- **Rule 19:** every new table goes on the **KEEP** list in `factory-reset-core.ts` `TABLE_RULES`. Migrations never delete live rows. One-time data fixes go in `docs/sql/` with a dry run and a count, and **the owner runs them**.
- **Migrations are idempotent.** The owner applies them by hand in the SQL editor.

---

## 2. QR-code verification: DONE (production DB, read-only)

**Searched for every code:**
- `inventory_lots.lot_code`, `ccrs_inventory_external_id`, `vendor_inventory_external_id`.
- `catalog_product_drafts.lot_code`.
- `ccrs_delivery_stage.external_id` / `product_external_id`.
- `order_lines.ccrs_inventory_external_id`.
- `inbound_manifests.raw_payload` (full JSON text).
- `noncannabis_products.barcode`.
- `vendors.license_number`.

| # | Employee's label | Code | Verdict | What the DB says |
|---|---|---|---|---|
| 1 | 420 sunflower oil cbg | `07825682862` | **REAL, but a different name** | Lot code **and** CCRS id of **"420 Bar-Topical-Daytime 1:1:1-500mg THC-500mg CBD-500mg CBG-50g"**. Vendor Evergreen Herbal (license 078256), 5 on hand, active, received 2026-08-04. The employee's "sunflower oil" is probably an ingredient on the package; the product is the Daytime CBG topical bar. |
| 2 | 420 sunflower oil cbn | `07825682877` | **NOT IN SYSTEM** | Found nowhere. Nearest codes: `07825682875` (420 Brand Dark Chocolate Rosin Kona Coffee, sold out) and `07825682762` (**420 Bar-Topical-Nighttime 1:1:1 CBN 50g**, sold out). Most likely the Nighttime CBN bar from a newer lot that was never received, or a typo. |
| 3 | Argo couture 4:1 cbc | `18825584578593467` | **NOT IN SYSTEM** | Found nowhere. |
| 4 | Argo couture 4:1 cbg | `18825672070775542` | **NOT IN SYSTEM** | Found nowhere. |
| 5 | Argo couture 1:4 thc | `18823537980231348` | **REAL, match** | **"A.C. Topical Drops - 250mg THC 1000 CBD 1:4"**, vendor AGRO COUTURE, 37 on hand, received 2026-05-11. Menu card: "A.C. Drops 250mg THC 1000 CBD 1:4 100 X 12.5mg Droppers". |
| 6 | Argo couture 4:1 cbn | `18825672389818305` | **NOT IN SYSTEM** | Found nowhere. |
| 7 | Good good (Chemdawg, Runtz, Animal Cookies, Candy Gas, G45, Blue Jet Fuel) | `603353555` | **NOT A LOT CODE** | Matches no vendor license number. Michael says it is the producer's UBI. Every Goodgood package carrying it would be ambiguous. |

**Agro Couture topical drops in the system:** only "1000mg THC" (`18823830540959231`) and the 1:4 above. The published menu has no 4:1 CBC/CBG/CBN Agro Couture product and no product named "sunflower". Products with "4:1" on the menu are only "Drops 4:1 CBD Comfort Blueberry Cereal Milk" (brand Drops) and "Pearls Pomegranate 4:1 CBD:THC 100mg".

**The real Goodgood lot codes** (vendor TRANSLUCENCY LLC, all received 2026-12-12, all active; lot_code = vendor_inventory_external_id). This is what the employee should be scanning:

| Product | Lot code |
|---|---|
| 1g GoodGood Cartridge - Rosy Runtz (S) | 20365739885817526 |
| Live Resin AIO - Animal Cookies (I) | 20365739885619531 |
| Live Resin AIO - Blue Jet Fuel (I) | 20365739885616544 |
| Live Resin AIO - Candy Gas (S) | 20365739885619630 |
| Live Resin AIO - Chemdawg (H) | 20365739885616611 |
| Live Resin AIO - G45 (H) | 20365739885619774 |
| Live Resin AIO - Runtz (H) | 20365739885616766 |
| Live Resin Postless Cart - Blue Jet Fuel (I) | 20365739885719820 |
| Live Resin Postless Cart - Chemdawg (H) | 20365739885716872 |
| Live Resin Postless Cart - Trainwreck (seen in the expiry data) | 20365739885720042 |

**What to tell Michael and the employee:**
- Codes 1 and 5 scan correctly today.
- Codes 2, 3, 4 and 6 are products that were **never received** into Greenway, or were mis-copied. Per rule 11 they must come in through **receiving intake** (the vendor manifest). The register's existing **"Fix & sell"** path (register-sell-everything-fix-later) only works when a lot exists.
- The Goodgood packages carry a 17-digit lot-code label as well. Scan that one, not the UBI.

**Optional follow-up (F):**
- An owner-managed **barcode alias** feature (map an extra printed code to an existing lot) would let a store attach a second code like a vendor QR.
- **Refuse aliases that would point at more than one product.** 603353555 must never become an alias.
- Only build this if time allows, after A–E. Ask Michael first, since it is a new concept.

---

## 3. Menu card names that don't match (E): NOT YET RE-DERIVED

**History:**
- A previous session found **~24 published menu cards whose name does not match their lot/product**, and Michael approved fixing them.
- The list itself was **lost**. It is not in any saved transcript or repo doc.
- GitHub PR search turned up nothing either.

**To re-derive it:**
1. Find the published menu version: `select id from menu_versions where status='published' order by created_at desc limit 1`. On 2026-12-13 it was `d0ac1f30-4f64-4378-b356-a987d6180770`, with ~2,900 cards. Always scope `menu_items` by `menu_version_id` (rule 18).
2. **`menu_items` columns:** id, menu_version_id, source_item_id, name, product_name, brand_name, vendor_name, category, filter_categories, pos_inventory_type, pos_inventory_category, strain_type, strain_name, thc, cbd, …, identity_key, kb_product_id.
3. Compare each card's `name` / `product_name` with the `inventory_lots.product_name` of the lots behind it. Lots link through `pos_product_key`: the card key (`source_item_id`) and the variant lot keys from `lotKeyFromVariantId` in `src/lib/pos/variant-lot-core.ts`.
4. Also compare with the published `product_enrichments` overlay (`src/lib/…/card-identity.ts`) and with `cleanCardDisplayName` (used in `src/app/api/pos/menu/route.ts`).
5. **What a "mismatch" means:** the card's name describes a different product than its lots. Typical causes are a card reused for a new lot, or a lot linked to the wrong card. Strain shortening is NOT a mismatch: Rove cards are deliberately shortened to the strain, e.g. "Apricot Haze".
6. Use a normalized token comparison: lowercase, strip brand/size noise, then require the strain/flavor tokens to overlap. Produce a list. Expect about 24 rows; if the count is very different, say so to Michael.

**How to fix (rules 3, 19):**
- Do not silently rename cards.
- Produce a reviewed list with the proposed correct name, taken from the lot / manifest product_name.
- Prefer applying it through the existing correction path: `lot-propagation-store.propagateLotCorrections`, which pushes names to published and staged `menu_items` and approved drafts, and skips a card when its sibling lots disagree.
- Or ship a `docs/sql/` one-time fix with a dry run and count, run by the owner.
- Add a pure check (`menu-name-mismatch-core.ts` + self-test) so the problem is detected in future, e.g. as a warning on the inventory/menu page.

---

## 4. Duplicate-barcode rule (B)

### Today's behaviour
- Code: `src/lib/pos/scan-to-cart-core.ts`, `buildBarcodeIndex` (around L55–77).
- When one code maps to **two different product keys**, the code is **"poisoned"**: dropped from the index without a word.
- The register then treats the scan as `none`. It falls back to a text search or "matched nothing", with **no log** and **no explanation**.

### Measured duplicates
- About 29 codes map to two product keys. Same code + different `pos_product_key`; codes are lowercased and trimmed, and codes under 4 characters are ignored, exactly as `buildBarcodeIndex` does.
- Examples (code, keys, live lots):

| Code | Keys | Live lots | Products |
|---|---|---|---|
| `07825683015` | 2 | 4 | BLAZE Gummy Zero Sugar Green Apple |
| `gf43425805766534` / `…536` / `…535` / `…538` / `…373` | 2 | 4 / 4 / 2 / 2 / 0 | MWAH 1g AIO vs "Mwah-Disposable Cartridge-…" (two cards for the same product, one from the Cultivera import, one from intake) |
| `16204634779690278`, `16204634802660159`, `16204865965585312` | 2 | | Slusheez / D.O.H. "Slush" duplicates |
| `21905109979643954`, `21905170986991945` | 2 | | "Fire Bros - Silver Tier - …" vs "Silver Tier - …" |
| `07825682923`, `07825682919` | 2 | | MAJOR Shot Orange Mango CBG / Raspberry CBN |
| `21043199812464145`, `21044342181236238` | 2 | | Bacon's Buds duplicates |
| `wa413287.inda58`, `.inukzb`, `.in54ps`, `.ins94c`, `.intw86`, `.invfmg`, `.in93uk`, `.injcxn`, `.inbe5d`, `.ine6aq` | 2 | | "LR 1g Gas Tank" and "Flavor Blast" |
| `21794045617394736`, `21794252828472572` | 2 | | HF Raw / Bloom cartridges |
| `62784857849213137` | 2 | | DOHC Elderberry vs Wyld Elderberry |
| `07825683034` | 2 | 0 | 420 Dark Chocolate |

- Most are **the same physical product with two cards**: a legacy import card and an intake card. Real different-product collisions are rare.
- Separately, **many Evergreen 420 lot codes appear on two lots** (one sold_out and one quarantine) for the **same** product, e.g. 07825683034/59/60/53. Same key, so the index is fine.

### Query (re-run to refresh)

```sql
with c as (
 select lower(trim(lot_code)) code, pos_product_key k, product_name, status, on_hand_qty from inventory_lots where coalesce(trim(lot_code),'')<>'' and length(trim(lot_code))>=4
 union all
 select lower(trim(ccrs_inventory_external_id)), pos_product_key, product_name, status, on_hand_qty from inventory_lots where coalesce(trim(ccrs_inventory_external_id),'')<>'' and length(trim(ccrs_inventory_external_id))>=4)
select code, count(distinct k) keys, count(*) n, sum(case when on_hand_qty>0 then 1 else 0 end) live, string_agg(distinct left(product_name,40), ' ;; ') names
from c group by code having count(distinct k)>1 order by live desc, keys desc limit 40;
```

### Plan
1. `buildBarcodeIndex` keeps today's return value for backwards compatibility. Add a new pure function, e.g. `buildAmbiguousBarcodeIndex` (or extend it to return `{ index, ambiguous }`), that records `code → [productKeys…]` for every collided code. Restrict it to sellable keys.
2. `/api/pos/menu` (`src/app/api/pos/menu/route.ts`, around L672–760, where `barcodes = buildBarcodeIndex(sources, sellableKeys)`) ships a new optional bundle field, `ambiguousBarcodes: Record<string,string[]>`. Add it to the `PosMenuBundle` type.
   - `mergeNcBarcodes` (Other Inventory) already says "a cannabis barcode always wins a collision". Keep that.
3. `resolveScan` gets a new branch **before** the `none` fallthrough. When the code is in `ambiguousBarcodes`, return `{status:"pick", reason:"duplicate", candidates: every sellable variant of those keys}`.
   - The cashier then chooses from **only those products**. Never auto-add.
   - Add the `"duplicate"` reason to `ScanPickReason` and wording to `scanPickPrompt`, e.g. "This barcode is on more than one product. Tap the one in your hand. A manager can fix the duplicate in Back office."
   - Keep the order: exact-size refusals/sizes come first (they are per-lot proven), then the duplicate pick.
4. **Every duplicate pick is logged** (§5) with result `ambiguous`, so the back office can see which codes need cleaning up.
5. **Back office:** a "Duplicate barcodes" list (the query above as a store function, paged) on the scan-log page. Each row links to the two cards, so a manager can merge or relink the lot.
6. **Receiving rule (rule 11):** consider a warning at intake when an incoming lot_code already exists on a *different* product key. Locate the receiving resolver in `src/lib/inventory/intake-*` and add a warning only; do not block.
7. **SaleFlow call sites** need the new bundle field passed through. All callers of `resolveScan`:
   - `src/app/(site)/pos/SaleFlow.tsx` `tryScan` (around L3085).
   - `handleGlobalScan` (around L3133), i.e. the wedge / Socket scanner.
   - Price lookup in `src/lib/pos/price-lookup-core.ts` `resolveLookupScan`.
   - Grep `resolveScan(` for any others.
8. Self-tests in `__runScanToCartCoreTests` plus a vitest mirror (see existing `tests/**/register-scan-exact-size*`).

---

## 5. Log ALL register scans, including failed / not-in-system (A)

### Today
- **No scan logging exists.**
- `src/lib/pos/scan-required-store.ts` keeps settings in a `site_settings` JSON row, but that pattern is for settings, not events.

### Plan
1. **Migration** `supabase/migrations/0386_pos_scan_events.sql`. **Check the next free number first:** main's last was `0385_lock_factory_reset.sql` at commit f732b98, and the reports agent may have added more. It must be idempotent (`create table if not exists`).

   ```sql
   create table if not exists public.pos_scan_events (
     id uuid primary key default gen_random_uuid(),
     scanned_at timestamptz not null,            -- device clock (offline queue)
     received_at timestamptz not null default now(),
     device_id text, staff_id uuid null, screen text not null,  -- 'sale' | 'price_lookup' | ...
     source text not null,       -- 'search_enter' | 'wedge' | 'socket'
     raw_code text not null,     -- capped length e.g. 200
     code text not null,         -- normalizeBarcode(raw)
     result text not null,       -- 'added'|'pick'|'duplicate'|'refused'|'not_found'|'fix_and_sell'
     reason text null,           -- pick reason / refusal message (capped)
     product_key text null, variant_id text null, product_name text null,
     client_event_id uuid not null unique        -- idempotent retry (23505 = already stored)
   );
   ```

   - Add indexes on `(result, scanned_at desc)` and `(code)`.
   - **Grants (rule 15):** `revoke all … from public, anon, authenticated`; `grant select, insert … to service_role`; **revoke update, delete from service_role** (append-only).
   - A PG check file (template: `scripts/recon/platform-health-0331-pg-check.sql`) wired into `scripts/compliance/verify-migrations-execute.ts`.
   - **Retention (rule 18):** e.g. keep 180 days; prune older rows through an existing daily cron, or document that the owner runs a prune. Write the plan into the PR. (Since service_role cannot delete, a prune function needs `security definer` with justification, or keep the prune as an owner-run SQL. Decide and document.)
   - **Rule 19:** add `pos_scan_events` to `factory-reset-core.ts` `TABLE_RULES` as KEEP.
2. **Pure core** `src/lib/pos/scan-log-core.ts`:
   - `scanEventFromResolution(resolution, raw, ctx)` maps a `ScanResolution` to a row.
   - Validation and caps for the API.
   - A summary for the back-office page: failed codes grouped by code, with count, last seen, and the best guess (e.g. "not received yet").
   - `__runScanLogCoreTests()`.
3. **API:** `POST /api/pos/scan-events`.
   - Device-authenticated with CORS/OPTIONS, exactly like the other `/api/pos/*` routes; copy the pattern from `src/app/api/pos/product-details/route.ts`.
   - Accepts a **batch** (cap e.g. 100) and inserts with `client_event_id`, treating 23505 as done.
   - Reads every error and classifies 42501 / 42P01 / PGRST205 with `reportForCallError` (`src/lib/platform/db-contract-core.ts`).
4. **Register (client):** in SaleFlow.tsx, after every `resolveScan` (both `tryScan` and `handleGlobalScan`, plus Fix & sell outcomes and the price lookup screen), queue an event.
   - Keep the queue in **localStorage / IndexedDB** with a small cap, and flush in the background. **A scan must never be blocked or slowed** by logging, and the queue must work offline.
   - Note the register-app guard: the packaged iPad app has a size/imports guard (`pos-register-app-guard` test). Keep the client module tiny with no heavy imports.
   - `tryScan` today does NOT report a miss loudly when the text is not package-shaped (it is treated as a search). Log a `not_found` event **only** when `looksLikePackageCode(query)` is true or the scan came from the wedge/Socket, so ordinary name searches are not logged as failed scans.
5. **Back office page:** e.g. `src/app/admin/inventory/scans/page.tsx`, "Register scans".
   - Tabs: **Failed** (not_found / refused), **Duplicates**, **All**.
   - Filters: day (Pacific, rule 9), device, staff.
   - "Failed" groups codes and shows count, first and last seen, the last product typed, and a plain-English next step: "Not in the system: receive it through intake", "Size not on the register", "Duplicate barcode: fix the cards".
   - Paged, streaming with `<Suspense>` (rule 18).
   - Permission: reuse an existing inventory permission (look at `inventory.manage` / `inventory.audit` in the roles file).
   - Novice-friendly wording. **Take screenshots and visually validate** the page.
6. Run `npx tsx scripts/platform/build-db-contract.ts` and commit `src/lib/platform/db-contract.generated.json` (rule 15). The g71a test fails if it is stale.
7. **SOP:** add a short section to `docs/sop/SOP-01-register-operations.md` (scans are logged; where to see failed scans).

---

## 6. Expiry correction (C)

### Findings
- `inventory_lots.expires_on_source` counts: null 2,665; rule 888; **manifest 774**; owner_entered 19.
- **Every "manifest" expiry is really the COA expire date** (774/774 equal `lab_results.coa_expire_date`). The cause is in `src/lib/inventory/intake-parser.ts` around L428: `const expires_on = lab?.coa_expire_date ?? null;` (WCIA JSON `lab_result_list[0].coa_expire_date`, parsed around L354). The source is labelled through `intakeExpirySource()` in `src/lib/inventory/expiry-rules-core.ts` L162 (which returns "manifest"). `PROTECTED_SOURCES` at L49 includes "manifest", so expiry rules never override it.
- **41 lots have a "manifest" expiry BEFORE their received date** (39 still on hand):

  | Vendor | Lots | Detail |
  |---|---|---|
  | Evergreen Herbal | 16 | **coa_expire_date = coa_release_date**: the COA "expires" the day it was released. Clearly not a product expiry. |
  | Walden Cannabis | 17 | |
  | TRANSLUCENCY / Goodgood | 3 | |
  | Buddies | 3 | |
  | HARMONY FARMS | 2 | |

  Expiry buckets for manifest-sourced lots (expires minus received):

  | Bucket | Lots | On hand |
  |---|---|---|
  | Before received | 41 | 39 |
  | Under 30 days | 2 | |
  | Under 180 days | 146 | 106 |
  | Under 1 year | 585 | 429 |

  Lots where coa_expire == coa_release, by vendor: Evergreen 16, Translucency 23, Pastime 6, Two Heads 3, Fire Bros 1.
- **Real damage:** the nightly **`expired-quarantine` cron** (`src/app/api/cron/expired-quarantine/route.ts` → `src/lib/inventory/expired-stock-store.ts` / `expired-stock-core.ts`; audit action `inventory_lot.expired_quarantined`) moved Active edible / liquid edible / tincture / capsule / RSO lots to **Quarantine** because of these false dates.
  - 35 audit rows exist (2026-11-12 → 2026-12-10).
  - **16 of the 41 false-expiry lots are in quarantine with that audit row**, all Evergreen. Examples:

    | Lot code | Product | On hand |
    |---|---|---|
    | 07825682919 | MAJOR Shot Raspberry CBN | 24 |
    | 07825682923 | MAJOR Shot Orange Mango CBG | 24 |
    | 07825683053 / 59 / 60 | 420 Social Tonic | |
    | 07825683057 | MAJOR Shot Blueberry | |
    | 07825683063 / 67 / 69 / 110 / 111 / 118 | 420 Organic Chocolates | |
    | 07825683102 / 109 / 114 | BLAZE gummies | |
    | 07825683124 | MAJOR Shot Blackberry Lemonade | 24 |

  - All of these came on manifest **M07825653309** (received 2026-12-09), which shows COA release = expire dates from Aug–Nov 2026.
  - Also blocked at the register: expired edibles are hard-blocked (`readExpiredActiveLots`).

### Plan
1. **Ground it first (rule 2):** confirm what the WCIA `coa_expire_date` means. Check the WCIA Transfer Schema v2.1.0 docs, plus `docs/ccrs-bible/` and any WCIA notes in the repo. It is almost certainly the COA's validity date, not the product's best-by date. If not verifiable, record it as a `U-xx` in `docs/ccrs-bible/12-unverified-register.md` and ask Michael.
2. **Intake fix (rule 11, fix receiving first):** in the intake parser / `intakeExpirySource`, **do not use a COA expire date as the product expiry** when it is on or before the received/transfer date, or equals the COA release date. Leave it blank so the **expiry rules** (`inventory_expiry_rules`, `applyExpiryRules`) fill it, and surface a warning on the intake review.
   - If research shows WCIA coa_expire_date should never be a product expiry, stop using it entirely and use source `coa` (not protected the same way). Decide with Michael.
   - Pure-core tests in `expiry-rules-core.ts` / intake parser tests.
3. **One-time data fix (rule 19, owner runs it):** `docs/sql/expiry-false-coa-dates.sql`.
   - **Dry-run select:** the 41 lots (`expires_on_source='manifest' and expires_on < received_on`), with counts.
   - **Fix:** set `expires_on = null, expires_on_source = null`, stamp `expires_on_set_by/at` and a note; then the owner re-runs expiry rules from the existing Expiry rules page.
   - **For the 16 auto-quarantined lots:** move `status` from `quarantine` back to `active` **only where** an `inventory_lot.expired_quarantined` audit row exists and nothing else changed the status since. Use a compare-and-set on `status='quarantine'`, and write an audit row per lot.
   - Show Michael the counts before he runs it.
4. **Optional guard:** make `planExpiredQuarantine` skip lots whose expiry is suspicious (before received_on), with a warning instead. This keeps the cron from repeating the damage before data is fixed.

**Query used:**

```sql
select left(l.product_name,45), l.lot_code, l.received_on, l.expires_on, l.on_hand_qty, l.status, v.display_name
from inventory_lots l left join vendors v on v.id=l.vendor_id
where l.expires_on_source='manifest' and l.expires_on<l.received_on order by l.expires_on;
```

---

## 7. Lot count check (D)

### Findings
- **Lot status vs quantity mismatches:**
  - Status `sold_out` but `on_hand_qty > 0` (6 lots):

    | Product | Lot code | On hand / received |
    |---|---|---|
    | Pastime Liquid Diamonds Disposable Sativa | 21374409070745942 | 1 / 5 |
    | Strawberry Lemon Haze Flipside | 19433883692909764 | 3 / 3 |
    | Pastime Liquid Diamonds Indica | 21373777242337156 | 1 / 5 |
    | Rove RV Diamond Blue Dream | GF41969006220956 | 1 / 5 |
    | Ohana Coconut Limonada | 18824591275234288 | 1 / 1 |
    | MBHG Diamonds + HTE Lemon Cherry Gelato | 11465076079480227 | 1 / 1 |

  - Status `active` but `on_hand_qty = 0` (1 lot): Cormorant 4 oz Watermelon Sorbet 100 mg, `GF35538705590419` (received 24).
  - Probable cause: a count adjustment or restock that changed qty without flipping status. The void restock RPC flips `sold_out` → `active` (`void-store.ts` `applyLotDelta`, migration 0129), but other writers may not. **Find the writer** (grep `on_hand_qty` writers: count apply in `src/lib/inventory/cycle-counts.ts` / `full-count-store.ts` / `audit-count-flow-core.ts`, and `inventory_adjustments` reason `count`).
- **Other checks:**
  - Negative on hand: 0. `held_qty > on_hand`: 0.
  - Live lots never counted: 2,776.
  - 1,818 lots have no `inventory_adjustments` rows (likely Cultivera-imported lots).
  - 837 lots have receive-adjustment ≠ received_qty (the counted-short flow 0319 rewrites received_qty; verify before calling these errors).
- **`inventory_adjustments` reasons** (count, sum of qty_delta):

  | Reason | Rows | Sum |
  |---|---|---|
  | receive | 1,680 | +19,314 |
  | count | 1,114 | −1,978 |
  | return | 19 | +21 |
  | employee_sample | 7 | −8 |
  | shrink | 3 | −8 |
  | damage | 1 | −1 |
  | other | 1 | +1 |

- **Per-product balance**, received + non-receive adjustments − completed-order quantities vs on hand: 3,789 keys, 3,210 balanced, **287 missing units, 292 extra units**, 1,207 never sold.
  - **Caveat:** order_lines.product_id may be a card key while lots carry variant lot keys (mastered cards), and Cultivera-import lots have no receive rows. Refine the join (map variant lot keys through `lotKeyFromVariantId`) before trusting these numbers.

### Plan
1. **Pure core** `src/lib/inventory/lot-count-check-core.ts` with self-tests. Given lots, adjustments and sales by key, it flags:
   - (a) the status/qty mismatch;
   - (b) a per-lot ledger imbalance;
   - (c) lots never counted with stock;
   - (d) duplicate lot codes across products (shared with §4).
2. **Store plus a back-office panel:** e.g. on the inventory audit or scans page, "Lot count check". Read only, paged, each row with a plain-English fix.
3. **Fix the status writer** so a count / adjustment that makes qty > 0 sets `active`, and one that makes qty = 0 sets `sold_out`. Do this in whichever code path the grep shows; compare-and-set; tests.
4. **One-time `docs/sql/lot-status-fix.sql`** for the 7 lots: dry run first, then the owner runs it.

**Queries used:**

```sql
-- status/qty mismatches
select left(product_name,50), lot_code, status, on_hand_qty, received_qty, updated_at::date
from inventory_lots where (status='sold_out' and on_hand_qty>0) or (status='active' and on_hand_qty=0);

-- per key balance (refine the key mapping!)
with lk as (select pos_product_key k, sum(received_qty) recv, sum(on_hand_qty) onhand from inventory_lots where pos_product_key is not null and coalesce(is_sample,false)=false group by 1),
adj as (select l.pos_product_key k, sum(a.qty_delta) d from inventory_adjustments a join inventory_lots l on l.id=a.lot_id where a.reason<>'receive' group by 1),
sold as (select ol.product_id k, sum(ol.quantity) q from order_lines ol join orders o on o.id=ol.order_id where o.status='completed' group by 1)
select count(*), sum(case when lk.recv+coalesce(adj.d,0)-coalesce(sold.q,0)=lk.onhand then 1 else 0 end) balanced
from lk left join adj on adj.k=lk.k left join sold on sold.k=lk.k;
```

---

## 8. Database access and schema notes

- **Access:** read-only through the Supabase dashboard's pg-meta API, using the browser's logged-in session. Michael must log into `https://supabase.com/dashboard/project/gidjmpjexowzorfdfbss` in the agent browser. If the browser is broken, ask him to run the queries in the SQL editor and paste the results.
- **Helper** `/workspace/dbq/qq.sh "<sql>"`. It prints rows pipe-separated and pages around browser-tool's ~3,000-character output cap with 900-character chunks:

```bash
#!/bin/bash
SQL="$1"
Q=$(python3 -c 'import json,sys;print(json.dumps(sys.argv[1]))' "$SQL")
JS="(async()=>{const tok=JSON.parse(localStorage.getItem('supabase.dashboard.auth.token')).access_token;const p=await (await fetch('https://api.supabase.com/platform/projects/gidjmpjexowzorfdfbss',{headers:{authorization:'Bearer '+tok}})).json();const r=await fetch('https://api.supabase.com/platform/pg-meta/gidjmpjexowzorfdfbss/query?key=q',{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+tok,'x-connection-encrypted':p.connectionString},body:JSON.stringify({query:$Q})});const t=await r.text();window.__qq=t;return r.status+' '+t.length;})()"
H=$(browser-tool js "$JS" 2>&1 | grep "JS result" | sed 's/^Result: JS result: //')
echo "$H" >&2
LEN=$(echo "$H" | awk '{print $2}')
OUT=""; i=0
while [ $i -lt ${LEN:-0} ]; do
  PART=$(browser-tool js "encodeURIComponent(window.__qq.slice($i,$i+900))" 2>&1 | grep "JS result" | sed 's/^Result: JS result: //')
  OUT="$OUT$(echo "$PART" | python3 -c "import sys,urllib.parse;sys.stdout.write(urllib.parse.unquote(sys.stdin.read().strip()))")"
  i=$((i+900))
done
printf '%s' "$OUT" > /workspace/dbq/last.json
python3 - <<'PY'
import json
t=open('/workspace/dbq/last.json').read()
try: d=json.loads(t,strict=False)
except Exception: print(t[:2000]); raise SystemExit
if isinstance(d,dict): print(d); raise SystemExit
for r in d: print(' | '.join(str(v) for v in r.values()))
PY
```

  The stderr line "201 N" means OK with N bytes; "400" means a SQL error, which prints the message. **Keep results small** (`left()`, `limit`). Huge JSON (e.g. a full `raw_payload`) is slow.
- **Schema facts:**
  - `inventory_lots` columns: id, lot_code, vendor_id, brand_id, manifest_id (**not** inbound_manifest_id), lab_result_id, pos_product_key, product_name, received_qty, on_hand_qty, unit, unit_cost_minor_units, expires_on, status, notes, …, ccrs_inventory_external_id, …, last_counted_at, count_times_total, received_on(+_source/_set_by/_set_at), expires_on_source/_set_by/_set_at, expires_on_rule_id, expires_on_rule_note, vendor_inventory_external_id(+_source), menu_source_variant_id, held_qty, shipped_qty, counted_by, counted_at, is_sample, is_medical, unit_weight, unit_weight_uom, category, inventory_type.
  - Lot statuses seen: active, sold_out, quarantine (plus recalled / destroyed / destruction-held).
  - `vendors`: display_name, legal_name, license_number. There is no `name` or `ubi` column.
  - `lab_results`: id, labtest_external_identifier, lab_name, tested_on, …, coa_release_date, coa_expire_date, raw_payload, ….
  - `inbound_manifests`: manifest_number, vendor_label, raw_payload (WCIA JSON: `inventory_transfer_items[].inventory_id` = lot code, `lab_result_data.lab_result_list[0].coa_expire_date`), received_at.
  - `order_lines`: product_id, variant_id, product_name, quantity, ccrs_inventory_external_id, …. `orders.status` values: completed (6,551), cancelled, new, ….
  - `inventory_adjustments`: lot_id, qty_delta, reason, note, actor_id, created_at.
  - `cycle_count_lines`: count_id, lot_id, system_qty, counted_qty, variance_qty, applied.
  - `audit_logs`: action, entity_id, … (see `src/lib/auth/audit.ts`).
  - `inventory_expiry_rules`: scope, scope_key, mode, amount, fixed_date, basis, override_manual, enabled, ….
  - `noncannabis_products.barcode`: UPCs, e.g. lighters and batteries.
  - `menu_versions`: id, status (published / archived), created_at.
  - Row counts: inventory_lots ≈ 4,346. No `pos_scan_events`-like table exists yet.

---

## 9. Sandbox survival guide (read before doing anything)

The last sandbox kept resetting ("Cannot release a lock that's no longer owned"). Each reset wiped the repo's `.git`, `/tmp`, helper scripts and the Supabase browser login. **The cause was disk pressure:** 8.8 GB root, 93% used; the repo was 1.2 GB, of which `node_modules` was 839 MB. Purging got it to 68%.

**Do:**
- Check `df -h /` first. Purge caches if over ~75%:
  - `~/.npm`, `/root/.cache/pip`, `/root/.cache/code-server`, `/root/.local/share/code-server`, `/tmp/*`, `/workspace/.screenshots/*`, `/workspace/outputs/*`.
  - Do **not** delete `/root/.cache/ms-playwright`: the browser needs it.
- Clone shallow: `cd /workspace && timeout 120 gh repo clone mblyman89/GREENWAY-WEBSITE -- -q --depth 1 -b register-scan-fixes-wip`.
- Set identity immediately: `git config user.name "Greenway Dev"; git config user.email dev@greenwaymarijuana.com`.
- Recreate a save script and **push after every file**:

  ```bash
  cat > /workspace/save.sh <<'EOF'
  #!/bin/bash
  cd /workspace/GREENWAY-WEBSITE || exit 1
  git config user.name "Greenway Dev"; git config user.email dev@greenwaymarijuana.com
  git add -A && git commit -q -m "$1"; timeout 90 git push -q "https://x-access-token:$(gh auth token)@github.com/mblyman89/GREENWAY-WEBSITE.git" HEAD:register-scan-fixes-wip && echo PUSHED $(git rev-parse --short HEAD)
  EOF
  chmod +x /workspace/save.sh
  ```

  (With a `--depth 1` clone, a non-force push works as long as you started from the branch tip.)
- **Testing without the 839 MB install:**
  - Pure cores can often run with `npx -y tsx` (small download) if their imports are pure: `npx -y tsx -e "import('./src/lib/pos/scan-to-cart-core.ts').then(m=>m.__runScanToCartCoreTests())"`. The `@/` alias comes from tsconfig paths, which tsx honours.
  - Let **CI** run tsc / eslint / `next build`. That needs a PR, which is not allowed yet, so:
    - Either ask Michael whether the CI workflows run on branch pushes (`.github/workflows/*.yml` `on:` triggers; check before relying on it),
    - Or do one full `npm ci` near the end, only after purging, and delete `node_modules` right after.
- Use a new `session_name` after any reset. `uptime` revives the shell.
- Keep long outputs out of the terminal (`| tail`, `| head`, `-c`).

**Don't:**
- Keep `node_modules` around.
- Run `next build` locally (out of memory in a 4 GB sandbox).
- Dump large JSON.
- Take dozens of screenshots without deleting them.

---

## 10. Code map (verify each path; main may have moved)

| Purpose | Path |
|---|---|
| Scan resolution and index (pure) | `src/lib/pos/scan-to-cart-core.ts`: `normalizeBarcode`, `buildBarcodeIndex` (poisoning), `resolveScan`, `ScanPickReason`, `scanPickPrompt`, `__runScanToCartCoreTests` |
| Exact-size index | `src/lib/pos/scan-exact-size-core.ts` (`buildBarcodeSizeIndex`); doc `docs/slice-register-scan-exact-size.md` |
| Scanner text cleanup | `src/lib/inventory/cycle-count-scan-core.ts` `normalizeScan` |
| Variant ↔ lot key | `src/lib/pos/variant-lot-core.ts` `lotKeyFromVariantId` |
| Menu bundle (ships barcodes) | `src/app/api/pos/menu/route.ts` (around L672–760: barcode index, size index, `mergeNcBarcodes`, then `bundle`) |
| Register sale screen | `src/app/(site)/pos/SaleFlow.tsx`: `tryScan` (~L3085), `handleGlobalScan` (~L3133), `fixAndSell`, wedge capture, scan pick panel (~L3508, ~L4347) |
| Price lookup | `src/lib/pos/price-lookup-core.ts` `resolveLookupScan`; `PriceLookupScreen` in SaleFlow.tsx; doc `docs/slice-register-price-lookup-and-lot-details.md` |
| Device-auth API pattern | `src/app/api/pos/product-details/route.ts` |
| Settings-in-site_settings pattern | `src/lib/pos/scan-required-store.ts` |
| Label printing minimum code length | `src/lib/printing/label-layout-core.ts` (`MIN_SCAN_LEN = 4`) |
| Intake parser (expiry source bug) | `src/lib/inventory/intake-parser.ts` (~L354, ~L428) |
| Expiry rules | `src/lib/inventory/expiry-rules-core.ts` (`intakeExpirySource` L162, `PROTECTED_SOURCES` L49), `expiry-rules-store.ts` (`applyExpiryRules`) |
| Expired quarantine cron | `src/app/api/cron/expired-quarantine/route.ts`, `src/lib/inventory/expired-stock-store.ts`, `expired-stock-core.ts` |
| Intake store (lot insert, expires_on_source) | `src/lib/inventory/intake-store.ts` (~L1204) |
| Counts | `src/lib/inventory/cycle-counts.ts`, `full-count-*.ts`, `audit-count-flow-core.ts`, `count-time-*.ts` |
| Void restock | `src/lib/pos/void-store.ts` (`applyLotDelta`; RPC in migration 0129) |
| Sale lot draw | `src/lib/inventory/sale-lot-read.ts`, `src/lib/accounting/sale-posting-service.ts` |
| Name propagation | `lot-propagation-store.propagateLotCorrections` (grep it) |
| Factory reset KEEP list | `factory-reset-core.ts` `TABLE_RULES` (grep it) |
| DB contract | `scripts/platform/build-db-contract.ts` → `src/lib/platform/db-contract.generated.json` |
| Pure self-test runner | `scripts/compliance/run-pure-selftests.ts` |
| Register SOP | `docs/sop/SOP-01-register-operations.md` |
| WIP findings doc on the branch | `docs/slice-register-scan-fixes.md` |

---

## 11. Status checklist (copy into /workspace/todo.md)

- [x] QR codes verified against DB (§2)
- [x] Duplicate barcodes measured (§4)
- [x] Expiry false dates found; root cause located (§6)
- [x] Lot count anomalies measured (§7)
- [x] WIP branch `register-scan-fixes-wip` created and pushed (findings doc), no PR
- [ ] (A) Scan logging: migration, core, API, client queue, back-office page, contract, KEEP, SOP
- [ ] (B) Duplicate barcodes: ambiguous index, `duplicate` pick, bundle field, logging, list
- [ ] (C) Expiry: ground the WCIA meaning, intake fix, docs/sql dry-run fix incl. un-quarantine 16, optional cron guard
- [ ] (D) Lot count check: core, panel, status-writer fix, docs/sql for 7 lots
- [ ] (E) Menu card names: re-derive (~24), reviewed fix list, detector core
- [ ] (F) Optional barcode aliases: ask Michael first
- [ ] Tests (self-tests + vitest mirrors), screenshots of new pages, docs updated
- [ ] Final report to Michael with pins (§1.3) and QR table (§2); wait for his go to PR / rebase-merge
