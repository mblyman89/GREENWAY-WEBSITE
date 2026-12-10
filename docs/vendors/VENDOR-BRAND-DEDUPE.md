# Vendor / brand dedupe (DEDUPE V1)

Owner: "assign those 35 or so products to their vendors ... combine all vendors/brands that show up more than once
... so I only ever have to deal with one vendor for all things related to that vendor."

## What the read-only production scan found (before 0375)

- **Vendors.** 37 current vendors had duplicates, for example Clarity Farms with 3 cards (419690 live; 412901 and
  419114 archived). Every one of those duplicates had **already been merged**: archived, `merged_into_id` set, with
  0 lots, 0 manifests and 0 brands left on it. They still showed up because some pickers (the competition form and
  the product editor's brand list) listed archived cards. The fix is to hide archived cards in those pickers.
- **Live vendor duplicates still split:** EVERI GREENE (draft, empty) next to Everigreene (431776, 33 lots). Merged.
  SWEETWATER FARMS vs SWEETWATERFARMS are both empty drafts that we have never carried, so they were left alone.
- **Brand duplicates still split:** HighTide/High Tide, Ray's Lemonade/Rays Lemonade, 420 Bar/4.20 Bar, SUBX/Sub X.
  All merged. No brand-merge tool existed before, so 0375 adds `merge_brands()`.
- **The "3 Clarity Farms":** besides the vendor cards above, "Clarity Farms" is also a real **brand** (28 lots)
  owned by the Clarity Farms vendor, next to Rove and nine others. That one is correct and stays.
- **Vendorless deliveries:** 7 manifests with 33 review drafts (plus 3 lots-only manifests). Assigned from their
  manifest labels. R&B GROUP and TTL HOLDINGS were merged into Dope Synergy earlier, and FIREBROS into Fire Bros.;
  those manifests keep their sending license in `raw_payload.from_license_number` (CCRS). Left alone: MY WEED BUNNY
  (its lot belongs to Pastime Brands, so the owner should confirm) and the multi-vendor POS-import container.

## Ledger

- **V1 (0375, `vendor-brand-dedupe-v1`).** Adds `brands.merged_into_id` and `merged_at`; `merge_brands(survivor,
  dups)` (catalog-driven repoint of every brand FK and brand media, alias kept, duplicate archived, service role
  only); a follow-the-merge trigger on brand_id; the vendorless-manifest assignment; and the live merges listed
  above. Pickers hide archived cards: the competition vendor/brand choices and `listAllBrands`. PG check:
  scripts/recon/vendor-brand-dedupe-0375-pg-check.sql.

## DEDUPE V2 - Pastime (migration 0376, owner applies in the SQL editor)

Owner: "My weed bunny should go under pastime brands."

- Vendor: My Weed Bunny (412031, no lots/deliveries, brand "Pastime") merged into Pastime Brands (441644,
  69 lots, 10 deliveries) via `merge_vendors_v2`; name + license kept as vendor aliases, old card archived.
- Brand: misspelled "Pasttime" (69 lots) merged into "Pastime" via `merge_brands`; "Pasttime" kept as an alias.
- Guarded + idempotent; PG check `scripts/recon/pastime-dedupe-0376-pg-check.sql`.
- Verified after 0375: every earlier merge is applied and no vendorless delivery is left (the only two
  vendorless manifests are the POS-import container and one Cultivera reconstruction whose lot is already on
  Pastime Brands).
- Remaining same-name vendor pairs are all **unused drafts with different licenses** (CS INC./C&S, CASCADE
  GNOME/THE CASCADE GNOME, SWEETWATER FARMS/SWEETWATERFARMS, TUMBLE WEED/Tumbleweed Farm, THE HIGH END/HIGH END
  FARMS): distinct licensees, left alone.

## INTAKE ALIASES - receiving reads brand_aliases (no migration)

- `resolveBrandDecision(label, candidates, aliases?)` gains a 4th step, only after exact + squeezed miss:
  the squeezed label is compared to `brand_aliases.source_name` (old names saved by 0375/0376 merges and the
  brand fixer). Outcome `alias`. Accepted only when the alias points at ONE brand **inside the candidate set**
  (the vendor's own brands when the vendor is known), so an alias never moves inventory to another vendor;
  two brands = `ambiguous` (human picks).
- `resolveBrandIdDetailed` reads `brand_aliases` (pagedAllChecked) only on a miss; an incomplete read keeps
  the honest miss. +6 self-tests (brand-resolve-core 98).
- Non-cannabis brand_id (S6b) stays pinned.

## DEDUPE V2 hotfix (0376 rev 2)
The owner ran 0376 and it failed on `budalerts_brand_links_uq (vendor_id, slug)`. Both My Weed Bunny and Pastime Brands had a BudAlerts link with slug `pastime`, so re-pointing the duplicate's link collided. Rev 2 first deletes the duplicate's link, but only when the keeper already holds the same slug. Snapshots are keyed by slug, so no history is lost. No other vendor-unique tables have rows for My Weed Bunny (checked: gl_vendor_profiles, vendor_website_candidates, vendor_bank_details, ach_authorizations, payee_contacts, vendor_esign_invites). The first run failed inside a transaction, so nothing was applied, and re-running the edited 0376 is safe.
