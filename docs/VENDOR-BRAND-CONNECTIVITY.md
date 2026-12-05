# Vendors & Brands round (VB): connectivity strategy and slice plan

Status: S0 (this document). Every later slice updates the "Slice ledger" at the bottom.

## 1. The owner's request (verbatim, standing rule 1)

> I need your help enhancing the vendors and brands page of the back office. It is way too difficult to modify and change products to their proper brands and vendors. I need the vendors page to be completely connected to the products. If it can be sold for any reason on the register, it needs to be associated with a vendor and a brand, and they need to be available and searchable on the vendor page. I need an easier way to add brands to a vendor profile. I need an easier way to select products to be moved to the new brands. If products don’t have a vendor or brand, they need one, make it easier to fix these here. I want options. Select one or many, intelligence based on the name, the vendor and brand is always in the name of the product. This is a big one, because it touches the Cultivera products migrated over to us, it touches intake, it touches the customer facing website, it touches the inventory page in the back office, it touches enrichment. It is very important that all products be accounted for and can be easily fixed. The inventory detail page, a lot of times, will not let me change the brand of the product. So we need to make sure nothing blocks updating and changing brands. I think a good way to do this is to add a page that you access from main inventory page. This new page has a drop down selector, as well as filters, to select a vendor to fix, edit, add brands, and then check off which products belong to which brand. I want the vendor detail page to be enhanced significantly too so that it is easier to use. It’s too cluttered and unorganized. I want products to be front and center, then company details including ach, then brand details, then ai. I want extreme organization. I want highly efficient work flows. It should be incredibly easy to work with that vendors products. Being sent to inventory/ inventory detail/ product enrichment/ product detail enrichment/ etc from the vendor detail page in very intelligent ways. I want to be able to easily change the products brands. Changing vendors should be hard blocked by all but the owner. I don’t think we are legally allowed to be able to change the vendor, so just in case, I will retain sole access to that feature for now. I want you to deep research the internet for proven enterprise grade strategies that are expert level. Make it super simple for us to work with vendors and their brands and their products. Make sure all of it is connected properly so the changes show up on the website, on all pages of the website where that data would be used. So making sure everything is properly connected is a major element to this enhancement round, please make sure to emphasize that intensively into the strategy plan. The customer facing website, for the product cards, should show the brand first if there is one associated with the product, and then fallback to using the vendors name if a brand is not selected. The vendors page on the customer facing website, also should behave in this way, the logo should be the brand logo, with the vendor logo used as a fall back. But really, the idea is, a vendor does not have a brand unless explicitly stated by them. The vendor is the brand in that case. The system should know this easily too by the product name being something different than the name on the manifest. For example, clarity farms just dropped off clarity branded products, and “rove” branded products. But rove is not in the system and so it defaults to clarity. Rove has asked us to change this so rove appears about the product on the card on the shop page instead of clarity. So please go slow and make sure you recon the code enough to find all relevant areas that need to be modified and enhanced. Make sure to document thoroughly your findings so you don’t miss anything or drift. Devil is in the details, so be as detailed as possible. Clone the repo, read agents.md, it is your standing rules you will follow while you build. Then begin the round. Break it up into several slices if needed. Push and merge often, the sandbox is unstable and resets often, so protect the work. There is limited memory too so only tsc and such on modified files, do scoped checks. Test minimally, I will do the testing and let you know what needs adjusting. Test enough to make sure it’s quality work. Follow the standing rules. Thank you!

Follow-ups, also verbatim:

> "I have a read only account on supabase if you would like access to the database if it would help your efforts. please use your browser to visit the login page of supabase and then stop, I will log you in then let you begin again with more access for more accurate enhancements."

> "please continue. follow the standing rules. thank you!"

## 2. What the owner is asking for, as requirements

The labels map to the slices in section 7.

| # | Requirement | Slice |
|---|---|---|
| R1 | Everything sellable at the register has a vendor and a brand, and you can search for it from the vendor page | S3, S4, S6 |
| R2 | Adding a brand to a vendor is easy | S3, S4 |
| R3 | Moving products to a brand is easy: pick one or many | S3 |
| R4 | Name-based suggestions ("the vendor and brand is always in the name of the product") | S2, S3 |
| R5 | Products missing a vendor or brand are easy to find and fix | S3, S6 |
| R6 | Nothing blocks changing a brand on the inventory detail page | S1 |
| R7 | A new page off the main inventory page: vendor dropdown, filters, edit vendor, add brands, tick products into brands | S3 |
| R8 | Vendor detail page order: products, then company details with ACH, then brands, then AI; smart links out | S4 |
| R9 | Changing a VENDOR is hard-blocked for everyone except the owner | S1 |
| R10 | Every change shows on every website page that uses the data (connectivity is the major element) | All; section 5 |
| R11 | Product cards show the brand first, falling back to the vendor | Already true in card-brand-core; S1/S3 make the brand data correct; S5 verifies |
| R12 | Public Vendors page: one card per brand, showing the brand logo, falling back to the vendor logo | S5 |
| R13 | A vendor IS its brand unless it says otherwise; a product name that differs from the manifest name means a different brand (Clarity Farms / Rove) | S2, S3, S5 |

## 3. Research: proven practice (standing rule 2)

**Dutchie POS, "Manage Brands" (support.dutchie.com/hc/en-us/articles/12882394185235).** A Brand is its own catalog entity under Products > Brands, separate from Vendors. It is assigned to products and used for labels and for discounts. Brands are archived, never deleted.

**Dutchie, "Identify and fix products that are missing Brand data" (support.dutchie.com/hc/en-us/articles/55945276309907).** Quoted directly:
- "Vendor, by contrast, reflects a purchasing relationship and is not a reliable substitute for Brand."
- "The system does not automatically assign or infer a Brand from Vendor. You must confirm and assign Brands yourself."
- There is a **Missing** option in the Brand filter. It works alongside search, Vendor, category, tag, pricing and availability filters.
- A non-blocking warning appears when 10 or more shopper-facing products are missing a brand, there are at least 20 eligible products, and the missing rate is 25% or higher.
- Several products that share a brand are fixed with **Bulk edit product details**. A single uncertain product is fixed on its Product Detail page.
- "Do not assume that a shared Vendor means a shared Brand." Confirm before grouping.

**Dutchie, "Manage Catalog bulk actions" (articles/12882362921491).** Select 2 or more rows, choose Bulk edit, pick the field, set the value, save.

**GS1 Global Data Model (gs1.org, Attribute Implementation Guide 1.2.1).** The standard keeps these as separate attributes:
- **Brand Name** (BMS 3541): "the name provided by the brand owner that is intended to be recognised by the consumer as represented on the product."
- **Brand Owner** (GLN/Name, BMS 75/77).
- **Data Provider** / supplier (BMS 83/85).
- **Manufacturer** (BMS 91/93).

"A multi-national manufacturer could have multiple GLNs representing different business applications (e.g. brand, manufacturer, distributor, importer)." The brand owner and the party that supplies the goods are deliberately different fields.

**What this means for Greenway:**
1. Brand and vendor are separate facts. Vendor = who sold it to us (a licensed, legal, CCRS-reportable fact). Brand = what the customer recognises on the package.
2. A brand has an owner, but other licensees may supply it. Production proves this: 4 lots today have a brand whose `brands.vendor_id` differs from the lot's vendor (Greenrush/Cassidy Cannabis supplied by GREEN NETWORK; The People's/HOMETOWN HERBS supplied by SOUTH BAY MASTER GROWERS). The rule "a brand may only pair with its own vendor" is therefore wrong. It is the blocker the owner hits (R6).
3. The vendor is never silently copied into the brand. The owner's rule R13 ("the vendor is the brand unless stated") is a *display* fallback (card-brand-core), plus the existing *remembered default brand per vendor* (`vendors.default_brand_id`, R37 S5) that fills only lines with no brand label.
4. Name-based brand detection produces **suggestions a person confirms** (standing rule 3 and Dutchie's "confirm before grouping"). Nothing is auto-assigned.
5. Use a Missing-brand filter plus bulk assign for groups, and the detail page for one-offs.

## 4. Findings (code recon and read-only production measurements)

### 4.1 Where brand and vendor live (verified in migrations)

| Table | Vendor | Brand | Note |
|---|---|---|---|
| `vendors` (0003) | — | `default_brand_id` (0257) | 1,792 rows; 115 published; 103 have lots |
| `brands` (0003) | `vendor_id` (nullable, owner) | — | 170 rows; 101 published; 100 have a logo; 0 without a vendor; 0 duplicate names |
| `brand_aliases` / `vendor_aliases` (0003) | | | 168 / 742 rows; unique (source_system, source_name) |
| `inventory_lots` (0023) | `vendor_id` | `brand_id` | **No brand_name column.** 3,908 lots: 0 without a vendor, **1,358 without a brand**. On hand 2,556: **974 without a brand** |
| `inbound_manifests` | `vendor_id`, `vendor_label` | `brand_id` (0257) | |
| `catalog_product_drafts` (0026/0234) | `vendor_id`, `vendor_name` | `brand_id`, `brand_name` | 1,482 approved, **1,045 with no brand_id** |
| `product_enrichments` (0004) | `vendor_id` | `brand_id` | 2,816 rows, **only 44 with brand_id** |
| `kb_products` (0071) | `vendor_id` | `brand_id` | 23,114 rows; 2,388 with brand_id |
| `menu_items` (0002) | `vendor_name` text | `brand_name` text NOT NULL default '' | **No ids.** Published intake version: 2,903 cards, **576 with blank brand_name**, 0 with blank vendor, 369 whose brand text matches no brands row |
| `noncannabis_products` (0076) | — | free-text `brand` only | 69 rows; 23 blank; lowercase ("ooowee", "mfused"); **not linked to brands** |
| `noncannabis_invoices` (0112) | `vendor_id`, `vendor_name` | — | |

### 4.2 The Clarity Farms / Rove example (R13)

- Clarity Farms has 3 vendor rows. `f3234d2a-…e701` is the real one (140 on-hand lots, 34 unbranded, `default_brand_id` = brand "Clarity Farms" `0720e947-…`). The other two are empty duplicates (merge candidates; vendor merge stays owner-gated, see S1).
- **No "Rove" brand exists.** Every Rove lot has `brand_id` = Clarity Farms, and the published cards say `brand_name = "Clarity Farms"`.
- The lot's `product_name` keeps the brand prefix ("Rove - RV …"). The menu card name is shortened to the strain ("Apricot Haze"), so a search for "rove" on menu names finds nothing. Detection must read `inventory_lots.product_name`, not menu names.
- The same vendor also supplies "Dab' Ums", "Gummy Bombs", "Incredibulk", "Jelly Gems", "O' Geez" and "Tasty Terps": one vendor, many brands, all named as the first ` - ` segment of the lot product name.

### 4.3 Name-prefix evidence (on hand, no brand, first " - " segment)

Pagoda 116 (2K Gardens), Ooowee 50 (Dope Synergy), Swifts Edibles 21 (GREEN LABS), Nano Doozies 16 (Green Revolution), Honu 14 and Hustler's Ambition 10 (Klaritie Farms), Viking Cannabis 13, O' Geez 11 and Tasty Terps 11 (Clarity Farms), Torus 11, MBHG 11, BLAZE Gummy 9, Kool Faid Nitro 5 (ALIS GROUP), Bacon's Blunts 4 (BACONS BUDS).

Noise prefixes that are *not* brands: "Packaged Flower", "Pre", "Pre-Rolls", "FLOWER", "Flower Lot", "2pk Pre-roll", "3.5g", "Collections", "Live Resin Vape Cartridge", "Disposable Live Resin Vape", "Cold Cure Rosin Badder", single letters ("J", "M").

The suggester therefore needs:
1. The vendor scope.
2. A product-type and size stoplist.
3. A preference for prefixes that match an existing brand or brand alias via `brandKey()`.
4. A minimum count, plus abbreviation awareness ("IB CART" under "Incredibulk", "RV" under "Rove", "Const INF" under "Constellation").
5. Display as **suggestions**, never auto-applied.

### 4.4 Why "the inventory detail page will not let me change the brand" (R6): two causes

1. **Hard refusal.** `src/app/admin/inventory/actions.ts` `updateLotDetailsAction` → `brandMatchesVendor` (`src/lib/inventory/lot-edit-core.ts`) redirects with *"That brand belongs to a different vendor. Pick the brand's own vendor, or clear the brand."* whenever the chosen brand's `vendor_id` ≠ the lot's vendor. The dropdown lists ALL brands, so this is easy to hit. The same rule refuses in `delivery-brand-core.ts decideBrandForVendor` (intake "brand for the whole delivery" and per-row brand).
2. **Silent non-change on the website.** `lot-details-propagation-core.ts planLotDetailsPropagation` skips a menu card when *other* lots on the same mastered card have a different `brand_id`. The lot saves, but the card keeps the old brand. A banner reports it, and the inventory table shows the new brand while the shop shows the old one. Fixing one lot at a time can never satisfy this rule; fixing all of a card's lots together (bulk) can.

A third, quieter cause: `card-identity.ts` overlays the **published enrichment** brand (`product_enrichments.brand_id`) over the menu text. If an enrichment row carries an old brand_id, it wins over a corrected `menu_items.brand_name`. Today only 44 rows have one, but every bulk brand write must update `product_enrichments.brand_id` for the same keys too, or the overlay can show the stale brand.

### 4.5 Vendor-changing writers (R9: must become owner-only)

| Writer | Today's gate | Plan |
|---|---|---|
| Inventory detail "Correct lot details", vendor select (`updateLotDetailsAction` → `store.updateLotDetails`) | `inventory.manage` (owner, admin, manager) | Vendor change requires `vendors.reassign` (owner only), enforced **server-side**: a non-owner submitting a different vendor_id is refused, and the select is disabled with an explanation. Brand and strain stay `inventory.manage`. |
| `/admin/vendors/ledger` `ledgerMoveLotsAction` (re-home lots by license on paperwork) | `vendors.manage` (includes content_editor) | `vendors.reassign` |
| `mergeVendorsAction` / `ledgerMergeAction` (moves every lot of a duplicate vendor) | `vendors.manage` | `vendors.reassign` (a merge re-points lots' vendor) |
| `menu-imports/rehome-actions.ts` (Cultivera one-time re-home) | `inventory.manage` | Unchanged. Re-checked in S1: it only moves lots to a new manifest (`manifest_id`); `cultivera-rehome-store.ts` never writes `vendor_id`, so it is not a vendor change. |
| `intake-store.ts` accept-time repair (fills a NULL vendor from the manifest's own label) | system | Unchanged: fills a blank from the document and never changes an existing vendor |
| `delivery-brand-store.ts:90` `brands.vendor_id` adopt | brand owner link, not a lot's vendor | Unchanged (brand ownership, not lot vendor) |

### 4.6 Vendor detail page today (`src/app/admin/vendors/[id]/page.tsx`, 876 lines)

Current order:
1. Error banners
2. Status and publish
3. A large "Research with AI" block (draft, Gemini, crawler, Instagram, pending drafts)
4. Profile form (logo, names, socials, mission/about, shipping/billing, ops facts, Sage ID, notes)
5. Default brand form
6. One form per brand, each with its own AI, crawler and IG

Sidebar: ACH card, e-sign, ACH document drop, completeness meter, card preview, **only 8 recent lots** (`listLotsForVendor(id, 8)`), paperwork.

Products are nearly invisible. Target order (R8): **Products → Company + ACH → Brands → AI** (section 7, S4).

## 5. CONNECTIVITY MAP (R10: the major element)

A brand or vendor change has to reach every reader. These are all the readers found:

| Surface | Reads | How a brand fix reaches it |
|---|---|---|
| Customer product cards (`/menu`, `/menu/[category]`, homepage deals, `/specials`) | `menu_items.brand_name`/`vendor_name` via `live-menu.ts menuRowToGreenwayItem` → `withCardIdentity` overlay (published `product_enrichments.brand_id` → `brands.display_name`) → `card-brand-core cardLabelFor` (brand, else vendor) | Write `menu_items.brand_name` on every card selling the lot (published and staged intake versions) **and** set `product_enrichments.brand_id` for those keys, so the overlay agrees, then `revalidatePublicMenuSurfaces()` |
| Product detail page `/menu/products/[id]` | same, plus `cardDisplay` | same |
| Menu filters (brand facet / vendor facet in `InteractiveMenuBrowser`) | `item.brand` / `item.vendor` after the overlay | same |
| Related products rail (`related-products-core`) | `item.vendor` | vendor unchanged by brand fixes |
| Public Vendors & Partners (`/vendor-delivery`) and homepage "Shop by Brand" | `buildVendorDirectory` (groups by **vendor** text) + `enrichVendorDirectory` (vendor logo) | **S5:** group by displayed brand (brand, else vendor), with logo = brand logo, else vendor logo |
| Register / POS cart, receipts, product info | `menu_items` via live menu | menu write + revalidate |
| Promotions / discount engine (Top Shelf Thursday etc.) | `brandKey(menu brand_name)` (`promotions/brand-match-core`) | menu write; `revalidatePromotionSurfaces()` |
| Leafly payload / bridge | `item.brand` from the menu | menu write; Leafly auto-sync picks it up |
| Weedmaps payload | `item.brand` | menu write |
| Syndication feed (`syndication/feed-source.ts`) | `menu_items.brand_name` | menu write |
| Back-office inventory table and detail | `inventory_lots.brand_id` → `brands.display_name` | lot write |
| Next delivery (intake) | approved `catalog_product_drafts.brand_id/brand_name` recall; `vendors.default_brand_id`; `brand_aliases` / `brandKey()` resolver (rule 11) | write approved drafts; **S3 also records the name prefix as a `brand_aliases` row** (source_system `product-prefix`) so the next manifest line "Rove - …" resolves to Rove without help |
| Enrichment pages (`/admin/products/[key]`, bulk AI, copilot, masters) | `product_enrichments.brand_id`, drafts | write enrichment brand_id |
| Knowledge base (`kb_products.brand_id`) | KB | out of scope for writes (KB is derived); noted |
| Labels / printing | menu or lot brand | menu/lot write |
| CCRS reporting | **vendor license, product name**; brand is not a CCRS field | brand fixes never touch CCRS; vendor changes are owner-only (R9) |
| Non-cannabis products (`noncannabis_products.brand` free text) | accessories page, register | **S6:** link to brands |

**The single write path rule.** All brand assignments in this round (inventory detail, bulk page, vendor page) go through one store function, `assignBrandToLots`, with one pure planner. That function writes, in order:
1. `inventory_lots.brand_id`
2. approved `catalog_product_drafts` (brand_id + brand_name)
3. `product_enrichments.brand_id` for the lots' keys (only rows that exist, or that hold another brand; never inventing copy)
4. `menu_items.brand_name` on published and staged cards via the existing `propagateLotCorrections` machinery, with sibling lots treated as agreeing when **they are in the same selection**

It then revalidates the public menu and promotion surfaces, and writes one audit row with before and after. Separate writers drifting apart is how "saved but not on the website" happens.

## 6. Design decisions

1. **Brand ownership stays (`brands.vendor_id` = owner/home vendor) but stops being an exclusivity rule.** Any lot may carry any brand. When the brand's home vendor differs from the lot's vendor, the UI shows a soft note ("Rove's home vendor is X; this lot came from Clarity Farms") and never refuses. No migration is needed for this: a "carried brands" list for a vendor is derived from its lots' brand_ids.
2. **A new owner-only permission `vendors.reassign`** (MATRIX `["owner"]`, like `inventory.audit`) gates every writer in 4.5, checked **in the server action**, not only in the UI.
3. **Suggestions are pure and explainable.** `brand-suggest-core.ts` takes lot product names, the vendor's brands, all brands and aliases, and returns suggested brand groups with a reason ("13 products start with 'Rove -'", "matches existing brand 'Pagoda'"). The suggester never writes; a person ticks and confirms.
4. **Create a brand from a suggestion** reuses `resolveOrCreateBrand` (brandKey match first, else a new draft brand under the vendor), so no duplicates are created.
5. **Brand-first public directory:** the entry key is the displayed brand (`cardLabelFor(brand, vendor)` per item), with logo = brand logo, else the vendor's logo, else the placeholder. Rove gets its own card once its lots carry the Rove brand.
6. **Performance (rule 18):** the bulk page reads one vendor's lots (paged), then brands and aliases once; writes are chunked (`chunkedIn`); the menu propagation is one batched pass per selection, not per lot.

## 7. Slices

- **S0: this document.**
- **S1: unblock brand changes; vendor changes owner-only.**
  - Remove the cross-vendor refusal from `updateLotDetailsAction` and from `decideBrandForVendor` (a brand owned by another vendor is *used*, with a note).
  - Add `vendors.reassign` and gate the vendor select (server and UI) on inventory detail, the ledger move and vendor merge (the Cultivera re-home turned out not to change vendors).
  - Inventory detail: when propagation skips a card because sibling lots disagree, offer a one-click "apply this brand to all N lots on this card".
  - Update the tests (`lot-edit-core.test.ts`, delivery-brand self-tests).
- **S2: pure cores.**
  - `brand-suggest-core.ts`: name-prefix extraction, stoplist, abbreviation hints, brandKey match against brands and aliases, grouping, reasons.
  - `brand-assign-core.ts`: plans a bulk assignment across lots, drafts, enrichments and cards, with siblings in the selection treated as agreeing.
  - Self-tests registered in the pure runner.
- **S3: Vendor & Brand fixer page** (`/admin/inventory/brands`, linked from `/admin/inventory`).
  - Vendor dropdown (with "Products missing a brand" counts).
  - Filters: Missing brand / brand X / category / on hand only / name contains.
  - Checkboxes with select-all-visible; "Assign to brand" (existing, or type a new one), with name suggestions shown as one-click groups.
  - Quick "Add brand to this vendor", "Remember as the vendor's default brand", and links to the lot, product enrichment and vendor pages.
  - Store: `assignBrandToLots` (section 5 single write path) plus a `brand_aliases` prefix row.
  - Permission: `inventory.manage` for brands (vendor stays read-only unless owner).
- **S4: vendor detail page reorganisation.**
  - Products first: the full product list for the vendor (paged), grouped by brand, with a Missing-brand count, search, a deep link to the fixer pre-filtered, and links per row to inventory detail, product enrichment and the shop card.
  - Then Company details + ACH; then Brands (an easy add-brand form, each brand with its product count, logo and a link to the fixer filtered to that brand); then AI research, collapsed.
- **S5: public website brand-first.**
  - The directory (`/vendor-delivery`, homepage "Shop by Brand") groups by the displayed brand, with brand logo → vendor logo → placeholder.
  - Pure tests for Rove-under-Clarity.
  - Verify card overlay agreement (enrichment brand_id vs menu text).
- **S6: accounted-for report and non-cannabis.**
  - A "Products without a brand" health count on the inventory page (Dutchie-style non-blocking warning) linking to the fixer.
  - Non-cannabis products get a brand picker linked to `brands` (migration: `noncannabis_products.brand_id`, idempotent, with explicit grants and a PG check).

Every slice follows standing rules 5, 6, 7 and 13: scoped tsc/eslint, self-tests, branch → PR → rebase-merge, then verify production.

## 8. Slice ledger

| Slice | PR | Merged sha | Production | Notes |
|---|---|---|---|---|
| S0 | #1940 | 61bb559ad | Vercel success | this document |
| S1 | #1941 | 573de4e60 | Vercel success | R6 + R9. New owner-only permission `vendors.reassign` (owner-only roster now 12, pinned in nav-gate-core test). Inventory detail: the "brand belongs to a different vendor" refusal is gone; a brand that lives on another vendor's page is saved with an info note (`crossVendorBrandNote`). The vendor select is disabled for non-owners, and `decideVendorChange` refuses ANY vendor change (fill, clear or swap) server-side without `vendors.reassign`. Intake brand (`decideBrandForVendor`): a brand owned by another vendor is now USED (never re-homed) with a note instead of refused. `ledgerMoveLotsAction` and `mergeVendorsAction` (and so `ledgerMergeAction`) now require `vendors.reassign`; their buttons show 🔒 with the reason for non-owners. The Cultivera re-home was re-checked and is not a vendor writer (see 4.5). Still open from root causes (b) and (c), the propagation sibling skip and the stale enrichment overlay: fixed by the single write path `assignBrandToLots` in S2/S3. |
| S2 | #1942 | e9bb6322f | Vercel success | Pure cores, no UI yet. `brand-suggest-core.ts`: (1) the first 1 to 4 words of the name ARE an existing brand or alias by `brandKey` (word boundary; an ambiguous key is left out unless one belongs to this vendor); (2) a shared leading " - " segment that is not product-type or size noise means a NEW brand (at least 2 products); (3) leftover unbranded lots are offered the vendor's default brand, or the brand named after the vendor, or a new brand with the vendor's name. Lots already on the suggested brand are never listed; a Rove lot filed under Clarity Farms is. `brand-assign-core.ts`: one plan for lots, approved drafts, the `product_enrichments.brand_id` overlay and published+staged cards; lots in the selection count as agreeing, lots outside it (including an unticked lot under the same product key) still protect a mastered card (reported, "tick those too"). Max 500 per click. Self-tests 29 + 13 are registered. Also in S1: a cross-vendor brand picked at intake is never saved as the vendor's default. |
| S3 | #1943 | 269db8244 | Vercel success | R2, R3, R4, R7. New page `/admin/inventory/brands` ("Vendors & brands" button on `/admin/inventory`, `inventory.manage`). Vendor dropdown sorted by most products missing a brand, plus "Products with no vendor". Brand chips with counts, add a brand to the vendor, set the vendor default brand. Filters: search, brand (any / none / one brand), on hand only. Name-based suggestions (S2 core) with "Pick these N"; tick one or many and assign an existing brand, a new brand, or clear. One write path `assignBrandToLots` (brand-fixer-store): lots, approved drafts, `product_enrichments.brand_id` (existing rows only), then published+staged cards (cards protected by unticked lots are reported). A picked suggestion prefix is remembered as a `brand_aliases` row (source_system `product-prefix`) that the fixer suggestions read; the intake resolver does not read brand_aliases yet (follow-up). Audit `inventory_lot.brand_bulk_assigned`. Vendor is never written here. brand-fixer-core self-tests 17 registered. |
| S4 | #1944 | 4c62dd276 | Vercel success | R1, R2, R8. Vendor detail page order is now: **Products** (every lot from the vendor via `readVendorLots`, not 8 recent; brand chips with counts and a gold "No brand" chip, search on product or brand name, on hand / include sold out, 100 per page, links per row to the lot and the product enrichment page; a brand name links to the fixer filtered to that brand; a "Fix brands (N missing)" button and a missing-brand warning link to the fixer for this vendor) → status → **Company details & payments** (profile form, then ACH, e-sign and ACH documents, moved out of the sidebar) → **Brands** (summary with logo, on-hand count, default and status; one-field "Add a brand" via the shared resolver, so no duplicates; then the default-brand form and the per-brand edit forms) → **AI research**, folded in a `<details>` that opens by itself when drafts are waiting. Sidebar keeps completeness, the public card preview and the paperwork facts. A lot whose brand lives on another vendor shows "(another vendor's brand)". Shop-card links are not per row because the public URL uses the live menu item id, not the POS key. vendor-products-core self-tests 18 registered. |
| S5 | #1945 | 4493c987f | Vercel success | R11, R12, R13. New pure `brand-directory-core.ts`: the public directory (`/vendor-delivery` and the homepage "Shop by Brand") now groups live menu items by the label the product card shows (`cardLabelFor`: brand, else the vendor IS the brand), folding spellings by `brandKey` (most common spelling shown). Live data check: 112 vendors but 169 brand names on visible menu rows (Clarity Farms carries Clarity Farms + Rove; Evergreen Herbal 9 brand spellings), so cards were hiding brands. Logo and blurb ladder, field by field: brand profile (new `listPublicBrandProfiles`, brands + media_assets, paged/chunked) then the supplying vendor's profile (same SLICE 97 matcher) then the placeholder. Each card links to the menu filtered to exactly its items (`?brands=` every spelling, or `?vendors=` for a vendor-as-brand card); HomeBrands uses that link. Product cards were already brand-first (card-brand-core) and the S3 write path updates both `menu_items.brand_name` and the `product_enrichments.brand_id` overlay, so cards and directory agree after a fix. Self-tests 16 registered; two wiring tests updated to the brand-first call. |
| S6 | #1946 | 635530a83 | Vercel success | R1, R5. **Missing-brand queue on `/admin/inventory`**: a gold banner (gated on `missingBrands.missing > 0`, pure `missingBrandSummary` over the on-hand lots already loaded) shows how many on-hand lots have no brand and how many have no vendor, with "Start with the worst vendor" (the fixer opened on the vendor with the most missing, `show=missing`) and "Fix brands". **Lot detail**: under the Brand select, a link into the fixer for that vendor ("New brand, or move many products at once"), so a one-off change stays on the lot and a bulk change is one click away; the brand select itself is never blocked (S1). **Fix-link rule 4**: the fixer table and the vendor Products list linked `/admin/products/<key>` for every lot, but that page 404s unless the key is on the published menu. New `liveCardKeys` (published version + chunked `menu_items.source_item_id` read, null on failure) and pure `productLinkFor`: a live key links to the product page, a key that is not live links to Onboarding (`/admin/inventory/drafts?status=draft&q=<key>`), and no key means no link. Self-tests 24 (was 18). COLOUR_ALLOWLIST entry added for the new banner. Deferred: `noncannabis_products.brand` is free text (69 rows, 46 with a value) and has no `brand_id`. Moving it onto the brands table needs a migration and an intake picker, so it is left as a follow-up rather than mixed into this slice. |
| S7 | #1947 | c02dd0d05 | Vercel success | Owner polish round. **Vendor picker** on `/admin/inventory/brands`: the long dropdown became a searchable list with columns Vendor, Brands, On hand, No brand (on-hand lots; `readVendorStockCounts`, one paged read). Vendors with stock lead and are the only ones shown until "Show all vendors" is ticked; sort by most on hand, most with no brand, or A to Z (pure `pickerRows`, 4 new self-tests, 28 total). After a vendor is opened it folds to one line with a Change button. **`/admin/vendors`**: stat cards describe current vendors (product in inventory) only, and Avg completeness is current vendors only. What's missing is now one short, wide strip of chips, current vendors by default with a Show all vendors toggle (`?gaps=all`, carried by paging and the filter form). ACH payment info is a completeness item (weight 2, done = active bank record in the vault or the vendor opted out of ACH). It is scored only for owner/admin (the same rule as the vendor page vault badge) through `vendorAchReadyIds`, which reads ids and status only, never numbers, and drops out of the score if the read fails. The filter bar is one wide row: search, Current/All/Unused, status, type, category. The active and license dropdowns were removed from the bar; their URLs still work. The cards' meters include ACH. |
| S8 | | | | Sync round (owner: vendor pages show 0s; copilot ends in a huge "undefined" vendor). Read-only DB recon: every one of 4,103 lots HAS a vendor (0 missing), no lot sits on a merged or archived vendor, no dangling brand. Three display/read bugs, no data was wrong: (1) **Stored counters drift.** The header "N brands · N products" and the list cards read `vendors.brand_count/product_count`, which only move on import and merge: 101 of 103 stocked vendors were wrong and 18 showed 0. Now LIVE: the list uses `vendorInventoryFacts().liveCounts` (one paged lot read, already loaded), and the detail header uses the page's own lots and brands. The stored columns are left untouched (merge and ledger still read them). (2) **Copilot "No vendor on file".** `readWorklistVendorData` read vendors with `.range(0, 4999)`, but PostgREST caps responses at 1,000 rows, so vendors past "LTDN RESOURCES" (41 stocked vendors, 842 on-hand lots) were unknown and their cards fell into the no-vendor bucket on the copilot, the worklist, product pages and the vendor kit. Now paged and checked (vendors, aliases, brands); a short read returns null (the page says so). (3) **Cards with blank brand text** (215 live cards; 202 have a brand on their lot): the public card overlay `withCardIdentity` now fills a blank brand from the lot's brand (only when the key's lots agree on one brand; fill-only, never replaces). Known and left alone: 75 on-hand lots carry a brand filed under another vendor (Stingers and HiKu under INDEPENDENT / UNLISTED VENDOR, The People's under HOMETOWN HERBS); those are allowed and labelled (S1/S4) and can be re-filed from the vendor page. Vendor-name text differences on cards ("Dope Synergy LLC" vs "Dope Synergy") are the POS text and display through the short-label overlay. |


## 9. PINNED: on hold by the owner (remind him)

- **Non-cannabis brands (S6b).** `noncannabis_products.brand` is free text (69 rows, 46 with a value) with no `brand_id`. Plan: an idempotent migration adding `brand_id` (grants + PG check), a backfill by `brandKey`, and the brand picker on `NonCannabisIntakeForm`. ON HOLD at the owner's request; mention it at the end of every round until he picks it up.
- **Intake brand aliases.** The intake resolver does not read `brand_aliases` yet.
