# Onboarding save speed (owner: "takes minutes to save… outlasts Vercel's 300 s")

## What was measured (Supabase API edge logs, 2026-12-06 21:00-21:20 UTC)

- No slow SQL: the slowest single request in the window was ~1 s; no locks or
  long-running queries in `pg_stat_activity`. The save writes themselves
  (attach facts, approve) finished their DB work in about 1 s.
- Every row save (Approve, attach a waiting fact, save brand, image, lookup
  save) ends with `revalidatePath` + a redirect back to the page **pinned to
  that row** (`?draft=<id>`). The pinned list query was
  `or(status.eq.draft, id.eq.<pin>)` **limit 500** with no delivery filter
  (e.g. `catalog_product_drafts?select=*&or=(status.eq.draft,id.eq.b87369c1…)&limit=500`
  → `Content-Range: 0-499/*`). There are 1,876 drafts in review across 389
  deliveries, so every save re-rendered **500 product rows**: lab views, image
  recommendations, waiting facts, strain signals, saved facts (25 deliveries ×
  paged fact-review reads, ~50 per render), restock preview, and so on. That
  render, not the save, is what ran into minutes and the 300 s limit.

## Fix (slice SPEED-1)

- `buildDraftListPlan` pinned mode: without a delivery, the pinned read is one
  page (the owner's page size 25/50/100, default 50) instead of 500; callers that pass no page size keep the old 500 exactly. Inside a
  delivery it still reads the whole delivery (bounded by the delivery).
- `runDraftListPlan`: when the pinned row is older than that page, it is read
  by id (one small read), so a deep link always lands on its product.
- No change to what a save writes, the gates, or the background menu restage.
- Self-tests: onboarding-list-core 84 assertions (floor 80).

## Slice SPEED-2: a row save keeps the filtered list (Cultivera clean-up workflow)

Owner workflow: filter to one vendor (~60 rows), "Expand every row", work top
to bottom, each row clears within a second or two of saving.

Found: 1,759 of the 1,876 rows in review are `cultivera-reconstructed`
(385 deliveries, 1 to a few rows each), so they are worked by vendor, not by
delivery. A vendor-filtered page load does its DB work in about 2 s (edge
logs). But a row save (attach a waiting fact, image, row brand) came back to
the page pinned to the row, and a pin dropped the vendor filter, search and
expand-all: the owner landed on the whole unfiltered queue (SPEED-1 had cut
that from 500 to 50 rows). Approve already kept the list (backTo + referer).

Fix:
- `buildDraftListPlan`: a pin with a vendor filter or search (and no
  delivery) now stays in the paged, filtered list, and `pinnedId` makes
  sure the pinned row is shown (read by id if it is not on the page).
- Attach waiting fact, image attach/import and row brand save return with
  the list state from the referer (`onboarding-list-referer.ts`, same
  `listStateFromUrl` Approve uses): vendor, search, page size, expand-all.
- Tests: onboarding-list-core 86 assertions; 51 related test files pass.

## VENDOR-PICKER — every vendor with drafts in the tab

Symptom: "Needs review" showed 1,135 left but every vendor in the dropdown was done.
Cause: the vendor dropdown was derived from the delivery picker (last 30 days, max 100
deliveries); 1,135 drafts actually span 70 vendors on older (Cultivera-era) deliveries.
Fix: `loadOnboardingVendorChoices(status)` pages ALL drafts in the tab joined to their
delivery's vendor, dedupes with counts ("Vendor (12)"); falls back to the old list on
failure. 33 drafts sit on deliveries with no vendor_id (GREEN NETWORK, R&B GROUP, SOUTH BAY
MASTER GROWERS, TTL HOLDINGS) — reachable via search / "Every vendor", not the dropdown.
