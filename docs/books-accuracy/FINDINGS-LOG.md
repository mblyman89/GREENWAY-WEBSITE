# Book of Accuracy — raw findings log (append-only)

Read-only queries against production Supabase. Nothing changed.

## 2026-12-15 03:05–03:12 UTC — Slice 1: manifests vs drafts
- Q01 `inbound_manifests`: 554 rows total (541 accepted, 9 partially_accepted, 2 in_transit, 1 rejected, 1 dismissed/duplicate).
  By accepted/received date, there are **76 since 2026-11-01** (52 in Nov, 24 in Dec). This matches the owner's "76 manifests". `gl_journal_id` is NULL on all 554, so the link column is never filled.
- Q02 `gl_journals` where source_kind='purchase': **132 posted + 2 draft**.
  - 67 posted `manifest:<no>` = **vendor bills** (Dr 20800 Inventory In Transit and some Dr item inventory / Cr 30000 AP / Cr 60900 purchase discounts).
  - 65 posted `<no>#receipt` = **goods-received** entries (Dr 200x0 item inventory / Cr 20800 In Transit).
  - 2 drafts `manifest:<no>` (Alki Herbal GF41237100009564, Bellevue 01M624SC4JCCB917): the Retry-bill presses.
  - **All 132 posted have posted_by NULL and approved_by NULL. The system posted them itself (autopost); they never pass through Drafts.**
- Q03 all journals by kind (entity / prefix / status / count):
  greenway pos_sale `order` 13,700 posted (all system) · greenway bank `till-close` 107 posted + 59 draft · atm bank `atm-settle` 43 posted · greenway purchase 132 posted + 2 draft.
  **No other journal kinds exist**: no payroll, opex, bank-feed, excise or sales-tax remittance, or opening balances.
- Sandbox reset at ~03:13 (lock error) during a light grep. Lost the local q/ folder; this log was rewritten from the session notes.

### Answer so far to "why only 4–5 on Drafts"
Drafts lists only status='draft'. Most purchase journals are **autoposted** (posted_by NULL), so they skip Drafts. The 4–5 the owner saw were the ones autopost refused (most likely the concentrate-mapping refusals, now retried). Still to confirm: (a) which of the 76 have no journal at all; (b) the code path that autoposts purchases (posting-service.ts:506 `submitJournal({...autoPost:true, templateCode, threeWayMatched})`).
