# SOP-04 — Receiving Intake: From Vendor Email to Sellable Lot, plus the Monthly CCRS Public Records Request

| | |
|---|---|
| **Version** | 1.14 (GW-095: the total printed on the invoice is typed next to Finalize and checked against the lines, §4.17.) 1.13 (Books: lots whose category is the state placeholder "EndProduct" are filed by their state inventory type. Lab-agnostic certificates: a lab the system has never seen is read, proven by ids and flagged for you to confirm; it never holds a product. Intake unblock: copies of the live Cultivera upload never hold receiving; alert after an hour held. Phase 3.5: Receiving reads only mail sent to **vendor_intake@**; mail in that mailbox that was sent to any other @greenwaymarijuana.com address is skipped and never staged. Before: 1.9 (Phase 3.4: credits, discounts and negative lines on an invoice are read and taken off what is owed; Receiving shows an **Invoice amount** column; **Re-read every document in this delivery's email** re-reads COAs, costs, the invoice #, credits and the vendor; a vendor shown as **Manifest ID** is found again from the documents, the license or the sender; a manager can **Add a credit or discount to an invoice** on Vendor payments; banners have an **×** and the **Needs attention** list starts closed (F-04-24, F-04-25 FIXED; migration 0322). 1.8 (Phase 3.3: one delivery, one row. GrowFlow's **QA Results** lab table is read product by product, so every line gets its lab result by id (F-04-22 FIXED); the Transfer Log no longer turns Greenway's own UBI (603353555) into a manifest number, the CCRS manifest is always the main document, invoice prices are read, and a second copy of the same delivery under another number is refused at staging or offered **⧉ Dismiss duplicate** (F-04-23 FIXED; migration 0321). Vendors now email vendor_intake@ directly. 1.7 (Phase 3.2b: a manifest line that did not save at staging is no longer only in a server log. It is a red **Staging · line(s) did not save** event on the timeline, a red banner on the review screen, a sentence on the email row and in the batch import result; Finalize is refused until a manager ticks **The missing lines go back with the driver** (F-04-11 FIXED). Lines nobody marked one by one are named in the sticky bar and counted on the Finalize timeline (F-04-3 control note BUILT). 1.6 (Phase 3.2a: every manifest email reaches the table. The system checks the vendor_intake@ mailbox every 15 minutes and pulls in anything the instant delivery missed; emails that did not make a manifest are listed under **Needs attention** with **Try again**, **Resolved** and **Find an email**; **Check the mailbox now** runs the check at once; failures are retried by themselves and a person is alerted once (G-17 BUILT, F-04-4 FIXED). 1.5 (Phase 3.1: **Count short** receives part of a line ("18 of 20"); the rest is refused at the dock and goes back with the driver (G-16 BUILT, F-04-1 FIXED). 1.4 Phase 3.1a: emailed COAs are read certificate by certificate and attached to the delivery's lines; **Re-read COAs** and **Attach lab result** on the receiving page. Earlier: 1.3 Phase 1.1 G-19 gated activation; draft for owner review; owner answers D29–D34 applied; D41 living-SOP reminder) |
| **Effective** | On owner approval |
| **Owner** | Michael Lyman |
| **Applies to** | Everyone who handles a vendor delivery: the manager who processes the manifest (D30), any trained employee who helps count at the dock, the person who onboards new products onto the menu, the **admin** who files the monthly CCRS public records request on the 10th (D32), and the owner, who reviews the books |
| **Verified against** | `main@5299660b` (2026-10-27). Every label, button, message, number and rule below was read from the code or quoted from the owner. Nothing was written from memory. Where the code and a help panel disagree, this SOP follows the code and records a finding. |
| **Program records** | Findings `F-04-*` in `docs/sop-program/03-FINDINGS-LEDGER.md` · Gaps `G-16`…`G-19` in `docs/sop-program/05-GAP-REGISTER.md` · Owner decisions D28–D34 in `docs/sop-program/00-OWNER-REQUEST-VERBATIM.md` · Owner rulings on rejection in `docs/ccrs-rejection-and-returns.md` |

> **This SOP is a living document (owner decision D41).** The owner said: *"We will eventually build and fix everything, so leave a reminder that I want to update the sop when necessary."* When any gap this SOP names (Appendix B) is built, this SOP is updated in the same piece of work: the sections the gap names, Appendix B, Appendix D (a new revision row), the finding marked FIXED, and the concierge entry (charter §3 rules 9–10). Until then, the interim procedures in this SOP are the rule.

> **How to use this document.** Part 1 (§4.1–§4.24) is truck day, in the order the work happens: the manifest arrives, the truck arrives, you count, you refuse what is wrong, you press one Finalize button, and the new products go onto the menu. Part 2 (§4.25–§4.34) is the **monthly CCRS public records request**, which brings the state's market data in for the benchmarks. It is owner work, done once a month. Section 5 lists every message the screens can show, with what to do. Section 8 holds the paper forms. Section 9 is a one-page card for the receiving area. Words in **bold** are the exact labels you will see on the screen.

> **The one thing to know before anything else.** **Count first, decide at the dock, then press Finalize once.** Every line on a manifest says **Will accept** until you press **✕ Reject** on it. When you press Finalize, **every line you did not reject is accepted** (`intake-store.ts` L1774; by design, recorded as control note F-04-3). Since Phase 3.2b the sticky bar says how many lines were not marked one by one, and the Finalize timeline records how many were accepted with no decision on the line (`finalize-label-core.ts` L128–134; `intake-staging-core.ts` L134–138). So the count is the one job only a human can do. A line that came up short is **counted short** (§4.11: it goes in at your count and the rest is refused), and a line that is broken or wrong is rejected, both **before** Finalize, while the driver is still there. Refused product leaves on the truck, never becomes Greenway's inventory, and **Greenway files nothing with CCRS**. The vendor fixes their own manifest.

---

## Table of contents

1. Purpose & scope
2. Roles & permissions
3. Before you start
4. Procedures

   **Part 1: Truck day**
   - 4.1 The pipeline at a glance
   - 4.2 The screens you will use
   - 4.3 Every morning: check the Receiving list
   - 4.4 How a manifest gets in: the email path (automatic)
   - 4.4a The 15-minute mailbox check (automatic)
   - 4.4b Needs attention: Try again and Resolved
   - 4.4c Check the mailbox now and Find an email
   - 4.5 How a manifest gets in: the manual tools
   - 4.6 Reading a staged manifest before the truck arrives
   - 4.7 Duplicates, invoice numbers and overdue trucks
   - 4.7a One delivery, one row: GrowFlow emails (Phase 3.3)
   - 4.7b Invoice amount, credits and the vendor name (Phase 3.4)
   - 4.8 When the truck arrives: driver, vehicle and transport details
   - 4.9 Count every line (the one human job)
   - 4.10 Refusing a line at the dock
   - 4.11 Short counts: receive part of a line ("18 of 20")
   - 4.12 Refusing the whole manifest
   - 4.13 Trade samples and the quarterly sample cap
   - 4.14 Vendor inventory ids (for the weekly CCRS report)
   - 4.15 COAs and lab results
   - 4.16 Linking the purchase order
   - 4.17 Finalize: the one button
   - 4.18 After Finalize: the result banner
   - 4.19 The Issues tab and held lots
   - 4.20 The Accounting tab
   - 4.21 Printing lot labels
   - 4.22 Product Onboarding: putting new products on the menu
   - 4.23 "This product looks like more than one card on your menu"
   - 4.24 After the truck: vendor follow-up and the weekly CCRS hand-off

   **Part 2: The monthly CCRS public records request (benchmarks)**
   - 4.25 What it is and why we do it
   - 4.26 The monthly timeline at a glance
   - 4.27 Step A: file the request with the WSLCB
   - 4.28 Step B: track the request until the files arrive
   - 4.29 Step C: download and store the zip, untouched
   - 4.30 Step D: update the competitor roster first
   - 4.31 Step E: drop the zip on the CCRS Benchmarks page
   - 4.32 Step F: check the dataset that was saved
   - 4.33 Step G: read and use the benchmarks
   - 4.34 Re-doing a month, removing a month, turning it off
5. Messages: "If you see this message"
6. Exceptions & escalation
7. Controls & compliance (why the rules exist)
8. Checklists & forms
9. Quick reference card
10. Glossary
- Appendix A: Source map
- Appendix B: Not built yet (interim procedures)
- Appendix C: Open questions for the owner
- Appendix D: Revision history

---

## 1. Purpose & scope

**Purpose.** Receiving is how product enters Greenway. The owner asked for this SOP in the original request:

> *"There should be a sop for the receiving intake pipeline."* (`00-OWNER-REQUEST-VERBATIM.md` L7)

and set the standard for it when this slice began:

> *"Please proceed with sop-04, receiving. Please make sure to include the monthly CCRS public record request to ingest the states data for the benchmarks. Please go slow and be meticulous, this is a major branch of my operation. I want this sop to be extremely well explained and detailed set of procedures. Go above and beyond."* (D28, `00-OWNER-REQUEST-VERBATIM.md` L81, L94)

**How Greenway handles a bad delivery** comes from the owner, word for word:

> *"Currently when ever a vendor brings in product, we can choose to reject it, in other words we don't or have not ever had to process a return manifest. We just tell the vendor to take it back with them. So we need the ability to tell the system that we are only accepting a part of the manifest and the rest was rejected. There are several instances where the vendor forgot to send an item, or it broke in transit, etc. but again, we have never had to re manifest the products back."* (`docs/ccrs-rejection-and-returns.md` L15–21)

**How the Receiving page should feel**, also from the owner. This is why there is no per-line Accept button:

> *"I don't want to have to push any buttons while I walk the page unless I have to."* (quoted in `src/components/admin/inventory/ManifestLotDisposition.tsx` L235)

**What the monthly records request is for**, from the owner:

> *"Ideally, I will make the public records request once per month to get the previous months data. One big zip file with nested zips in it. I drag and drop or upload the full zip file, the back office via some sort of transformer, extracts what we need and then uses it in all the system I've described. I do not want to have to do a bunch of steps or validate anything."* (`docs/ROADMAP_BACKOFFICE_FIXES.md` L276–300)

**Background documents.** The owner's intake decisions are in `docs/INTAKE_PIPELINE_ROADMAP_DECISIONS.md`. That file cites an *"INTAKE_PIPELINE_BIBLE.md"* that is not in the repository (finding F-04-9), so this SOP was written from the code and the files that do exist.

**Volume.** The owner reports **15–20 manifests per week, about 65–87 per month** (`docs/INTAKE_PIPELINE_ROADMAP_DECISIONS.md` L157).

**In scope.**
- Every way a manifest enters the system: email, Transfer Data Link, batch, JSON, CCRS manifest.csv, PDF.
- The dock count, refusing lines and refusing a whole manifest.
- Samples, vendor ids, COAs, the PO link, Finalize, held lots, the books hand-off and labels.
- Product Onboarding and the menu match.
- The **monthly CCRS public records request** and benchmark intake.

**Out of scope.** These are covered elsewhere and only pointed to here:
- Daily lot management, expiry, recalls (**SOP-05**).
- Cycle counts (**SOP-06**).
- Returning **already-accepted** product to a vendor, and destruction (**SOP-15**).
- The weekly CCRS upload, including the InventoryTransfer file (**SOP-16**).
- Building purchase orders and vendor menus (**SOP-09**).
- Paying the vendor (Accounts Payable, **SOP-09**).
- Product photos and descriptions (**SOP-10**).

---

## 2. Roles & permissions

| Task | Who | How the system checks |
|---|---|---|
| Physically count a delivery at the dock | **Any employee** trained on this SOP | Not in the app. The paper truck-day sheet (form 8.1) is the record of who counted. |
| Open **Receiving**, import a manifest, save transport details, reject lines, **Finalize** | Owner, admin or manager login | Every Receiving action calls `requirePermission("inventory.manage")` (`src/app/admin/inventory/intake/actions.ts` L65, L80, L103, L153, L201 … L1292; page L99). `inventory.manage` = owner, admin, manager (`src/lib/auth/roles.ts` L107). |
| **Product Onboarding** (approve new products with a price) | Owner, admin, manager | `requirePermission("inventory.manage")` (`drafts/page.tsx` L252) |
| Menu match review, lot labels, Batch Lookups | Owner, admin, manager | `inventory.manage` (`intake/[id]/match/page.tsx` L54; `lots/[id]/label/page.tsx` L33; `batch-lookups/page.tsx` L58) |
| Accounts Payable link on the Accounting tab | Owner, admin, manager | `payables.manage` (`roles.ts` L100) |
| Review the books for a delivery (**Waiting to Post**) | Owner | `books.view`. Others see *"The owner reviews this in the books."* (`ManifestAccountingPanel.tsx`) |
| File the monthly CCRS public records request on the **10th**; receive the files | **Admin** only (D32). The owner may step in if the admin is away (Q-04-9) | Outside the app (WSLCB portal) |
| Drop the monthly zip; manage the competitor roster; read Statewide Benchmarks | Owner, admin, manager | `inventory.manage` (`discovery/ccrs/page.tsx` L59; `discovery/competitors/page.tsx` L66; `discovery/benchmarks/page.tsx` L131) |
| Read **Reports → Benchmarks** | Owner, admin, manager, readonly | `reports.view` (`reports/benchmarks/page.tsx` L81; `roles.ts` L150) |
| Turn Product Discovery (and so the CCRS benchmarks) on or off | Owner, admin | `settings.manage` (`discovery/actions.ts` L99; `roles.ts` L249) |

**Who processes a manifest? A manager (D30).** The owner ruled: *"only managers will process manifests."* Every Receiving screen action already needs `inventory.manage` (owner, admin, manager), and no receiver-level access will be built. The manager is responsible for the whole manifest, from reading it before the truck to pressing Finalize.

**Who may help count?** The manager may have another trained employee help with the **physical** count at the dock. Whoever counts signs form 8.1. The manager enters every decision on screen and presses Finalize. (That helpers may count is my reading of D30 and the owner's earlier practice; open question **Q-04-7** confirms it.)

**Second count (D31).** A second person re-counting is **not required**, but it is **strongly recommended**, and it is **expected on the first delivery from a vendor Greenway has not received from before** (§4.9).

---

## 3. Before you start

1. **Know where Receiving lives.** Top bar **Product Intake → Receiving** (`/admin/inventory/intake`). Nav group "Product Intake", `admin-nav-data.ts` L73. The same group holds **Product Onboarding**, **Batch Lookups**, **CCRS Benchmarks** and **Accounts Payable** (L74–L81).
2. **Have the paperwork.** You need the vendor's email with the manifest, the **Transfer Data Link** if they sent one, and the invoice if it came separately. In Washington there is **no automatic CCRS inbound feed**: the sending licensee uploads the manifest and everyone gets an email (`intake/page.tsx` L279).
3. **Prepare a clear counting space** in the receiving area. Keep it camera-covered, with nothing else on the table, so the count can be checked on video.
4. **Supplies:**
   - Blank truck-day sheets (form 8.1).
   - The dock refusal log (form 8.2).
   - The vendor follow-up log (form 8.3).
   - A pen.
   - The DK label roll (DK-2205 2.4″ continuous) in the Brother QL-1110NWBC label printer (§4.21; D288 replaced the Rollo).
5. **Log in with a manager-level account** on the Receiving computer before the truck comes. A staff login cannot open Receiving (§2).
6. **Know the three rules that never bend:**
   - Refuse at the dock, **before** you finalize (§4.10).
   - Never accept product you did not physically count.
   - Never create a return manifest for a driver-present refusal. Contingency manifests are discontinued (§4.24).

---

## 4. Procedures

# Part 1: Truck day

### 4.1 The pipeline at a glance

Every manifest moves through these stages. The labels are exactly what the screen shows (`src/lib/inventory/manifest-pipeline-core.ts` L58–97):

| Stage (screen label) | What it means (screen text) | How it gets there |
|---|---|---|
| **Pending** | "Imported/entered but not yet marked on its way." | A manual import (§4.5) |
| **In transit** | "The transporter is on the way. Watch the ETA." | An emailed manifest is moved here automatically: *"Auto-advanced to In transit (arrived via vendor email — delivery already dispatched)."* (`inbound-store.ts` L803–814) |
| **Awaiting intake** | "Physically here — verify counts, then accept to activate the lots." | Finalize stamps it received first (R31; `intake/actions.ts` L976, L1102–1124). There are **no** "Mark in transit" / "Mark received" buttons any more. |
| **Accepted** | "Lots activated and receive adjustments logged." | Finalize with every line accepted |
| **Partially Accepted** | "Some lots accepted; the rest were refused at the dock (never received)." | Finalize with a mix, or with a lot held in quarantine (`intake-disposition-core.ts` L128–142) |
| **Rejected** | "Refused at the dock — never received (nothing destroyed; no CCRS filing)." | Whole-manifest reject (§4.12), or Finalize with every line refused |
| **Dismissed duplicate** | "A second copy of a manifest that was already here (the same email delivered twice)…" | **⧉ Dismiss duplicate** (§4.7) |

**What happens to the product at each step:**
- **On staging**, each line becomes an inventory lot with status **quarantine**: "held until the manifest is accepted" (`intake-store.ts` L912). Nothing can be sold.
- **On Finalize**, each accepted lot passes the **go-live check** (`lot-activation-gate-core.ts` L76–107) and becomes **active** (sellable), or is **held in quarantine** with the reason shown (§4.19).
- A refused lot is marked rejected at the dock and never becomes stock.

**The review screen's own guide.** The ribbon at the top of the review screen shows three steps, **Arrived → Verify counts → Accept** (`guided-accept-core.ts` L65). It also gives one plain-English line for the current stage, for example: *"It's here. Count each line against the manifest — the counts are the ONE thing only you can verify. Fewer than the manifest? Press Count short on that line and enter what you counted. Refuse any wrong line at the dock (press Reject on it); every other line is accepted when you press Finalize."* (L84; Phase 3.1).

> **Do not follow the old printed sheets or the Receiving help panel where they disagree with this SOP (finding F-04-5).** The in-app paper sheets at `/admin/sop` (**SOP — Truck day (delivery to sellable)** and the **receive** sheet behind *"Prefer paper?"*) and the Receiving page's help panel *"How inbound transfers work in Washington"* still say to *"enter it by hand"*, to *"Move the record along the pipeline (in transit → received)"*, and to *"reject it to discard"* (`src/lib/catalog/sop-core.ts` L79, L81, L83, L158, L162; `intake/page.tsx` L279–282). None of that is true any more. There is no hand-entry form, Finalize marks the delivery received, and a refusal is "refuse at the dock" (nothing is discarded). The order sheet's *"receive it against each line in Receiving; the PO moves to Partial then Received"* (L137) is also out of date: a linked PO is received automatically at Finalize (§4.16).

### 4.2 The screens you will use

| Screen | Where | What it is for |
|---|---|---|
| **Receiving** (list) | Product Intake → Receiving, `/admin/inventory/intake` | Every manifest, with status cards, export, and two tabs: **Incoming (email)** and **Manual tools** |
| Manifest review | Click a manifest. `/admin/inventory/intake/<id>`. Its breadcrumb says **Vendor intake** (F-04-8); it is the same thing as Receiving | Count, refuse, samples, vendor ids, COAs, transport, PO link, **Finalize**. Three tabs: **Delivery · Issues · Accounting** (`[id]/page.tsx` L838–858) |
| Menu match | A link from the review screen when needed, `/intake/<id>/match` | Decide where a product belongs on the menu (§4.23) |
| **Print lot label** | **🏷 Print 4×6 label** on a line | label for the Brother label printer (§4.21) |
| **Product Onboarding** | Product Intake → Product Onboarding, `/admin/inventory/drafts` | Approve brand-new products with a price (§4.22) |
| **Batch Lookups** | Product Intake → Batch Lookups | Background AI product lookups for onboarding (SOP-10 covers enrichment) |
| Lot page | Inventory → a lot, `/admin/inventory/<lot id>` | Held lots, COA attach (§4.19). Daily lot work is SOP-05. |
| **CCRS Benchmarks** | Product Intake → CCRS Benchmarks → **Manage datasets**, or `/admin/discovery/ccrs` | The monthly records request (Part 2) |

**The Receiving list in detail** (`intake/page.tsx`):
- **Status cards** (L304–322): **Pending**, **In transit**, **Awaiting intake**, **Accepted**, **Rejected**. There is **no** Partially Accepted card (F-04-6); partially accepted manifests are only in the table.
- **Export intake** (L336–357): **Download Excel (.xlsx)** or **Download CSV** of the list.
- **Overdue banner** (L359–363): *"🚨 N in-transit manifest(s) past ETA — follow up with the transporter."*
- **Incoming (email)** tab. Columns: **Manifest #**, **Invoice #**, **AI**, **Vendor**, **Pulled in**, **ETA**, **Status**, **Docs** (`EmailIntakeTable.tsx` L146–168). The **Docs** column links each archived file (⬇ Manifest / Invoice / COA / JSON / File).
- **Manual tools** tab: the import tools in §4.5, plus two maintenance tools (**Promote manifests → Knowledge Base** and **Re-run intelligence now**).

### 4.3 Every morning: check the Receiving list

Do this at opening, before any truck is due. The manager does it; it takes five minutes.

1. Open **Product Intake → Receiving**.
2. Read the status cards. **In transit** = trucks on the way; **Awaiting intake** = product that is here but not finalized.
   > **An "Awaiting intake" manifest from a previous day is a problem.** Its lots sit in quarantine and cannot be sold. Finish it today (§4.17).
3. If the red **🚨 … past ETA** banner shows, call or email the transporter or vendor, and write the answer on form 8.1. ETA days use the store's Pacific calendar (`manifest-pipeline-core.ts` L190–206).
4. **Look at Needs attention** (Phase 3.2a; was the daily mailbox comparison, F-04-4 FIXED). On every Receiving tab a red line reads *"📭 N vendor email(s) did not make a manifest (N need(s) you)"* when something is open; it links to the **Needs attention** panel on the **Incoming (email)** tab (`intake/page.tsx` L402–408). No red line means every manifest email made its row.
   - **Why it is safe to trust:** every manifest comes by email (owner: *"Every manifest comes via email. So there will never be a time when I have to enter the data manually."*). The system now checks the vendor_intake@ mailbox itself every 15 minutes (§4.4a) and pulls in anything the instant delivery missed. An email that still did not make a manifest stays on this list until it is fixed or marked **Resolved**.
   - **Work each row** as §4.4b says: **Try again**, or **Resolved** with a reason.
   - **If you can see a manifest email in the mailbox but not on the table,** open **Find an email you can see in the mailbox but not on the table**, type the sender, a subject word or the manifest number, and press **Find and pull in** (§4.4c).
   - **Read the health line** under the panel title. Green = the check ran in the last 45 minutes and could read the mailbox. Gold or red = read it aloud to the owner (§5.1a).
5. Glance at the **Invoice #** column. A blank or wrong invoice number can be corrected (§4.7).

### 4.4 How a manifest gets in: the email path (automatic)

This is how most manifests arrive. You do nothing.

1. **The vendor emails the manifest** (and usually an invoice and COAs) to the store's vendor_intake@ address (`api/webhooks/inbound-email/route.ts` L4, L67–69). **Phase 3.3:** vendors now send these emails **straight to vendor_intake@greenwaymarijuana.com**; nobody forwards them. Ask a new vendor to put that address on their manifest / invoice email list. A forwarded email still works the same way.
2. **The system reads every attachment and stages a draft.**
   - The manifest becomes a row with status **In transit** (auto-advanced, §4.1).
   - Each line becomes a quarantined lot.
   - The files are archived and shown in the **Docs** column.
   - **Drafts only:** nothing activates and nothing is published (route.ts L1–30).
3. **Possible outcomes for each email** (route.ts L316–320):
   - **staged** (a new row).
   - **duplicate** (the same manifest # and vendor is already live, or, Phase 3.3, the same delivery is already live under another number: same vendor and the same invoice # with a shared lot id, or the identical lots and quantities; it is not staged again, §4.7a).
   - **parse failed** or **no manifest** (no manifest row; the email is listed under **Needs attention**, §4.4b).
   - **The lab PDFs are read too (Phase 3.1a).** Every lab document in the email (`QA_1.pdf`, `QA_2.pdf`, *Lab Results*, *COA Summary*, or any PDF that reads like a certificate even under another name) is split into its single certificates and each certificate is matched to a line: first by a lab id or batch id the line carries, then by a product name only that one certificate prints. A line that already has a lab result from the vendor's JSON is never changed. What happened is written in words as one sentence in the email result and as a timeline event on the delivery: **Lab results attached from the emailed COAs** (all done) or **Lab results · some lines still need a COA (or a name match to verify)** (look at it). Example sentence: *"COA: read 2 certificates from 2 lab documents; attached 2 of 17 lines without a lab result (…)"* (`inbound-store.ts` L581–640; `coa-bundle-core.ts` L537–573). A lab PDF that cannot be read is named in the same way (*"COA: no certificate could be read from 1 lab document: QA_broken.pdf …"*), never only in a server log. Each lab PDF is filed only under the lab results read from it (`coa-archive.ts` L174–231).
4. **Two other mailboxes are not Receiving.**
   - **vendor_menu@** holds vendor menus (SOP-09).
   - **lcb-watch@** holds forwarded LCB bulletins (Regulatory Watch).
   - Do not forward manifests there (route.ts L72–81).

### 4.4a The 15-minute mailbox check (automatic; Phase 3.2a)

The owner asked (verbatim): *"I need a way to ask the system to grab the ones it missed or failed to get. Make it enterprise grade … I want this table to receive every manifest, no exceptions."* This is how the system makes sure of it. You do nothing.

1. **Every 15 minutes** (at :07, :22, :37 and :52) the system lists the last 3 days of mail in the vendor_intake@ mailbox. It reads two places: the Gmail mailbox itself (Spam and Trash included) and Resend's copy of every email it received (`vercel.json` `/api/cron/inbound-reconcile`; `inbound-reconcile-store.ts` `runReconcile` L463).
2. **It compares that list with the table.** An email counts as on the table when its delivery id, its Message-ID, or its sender + subject + time (within 20 minutes) matches a row. The same email seen in both places is counted once (`inbound-reconcile-core.ts` `planReconcile` L232).
3. **Anything missing is pulled in** and read exactly as if it had just arrived: up to 5 per run, oldest first. An email younger than 15 minutes is left alone, because the instant delivery is probably still working on it. Nothing is ever staged twice: each email is claimed by its delivery id first, so the instant delivery, the check and a person pressing a button at the same moment cannot double it (`pullSourceEmail` L272).
4. **Temporary failures are fetched again by themselves**, 5 minutes, 30 minutes, 2 hours and 6 hours after the last try (up to 3 per run). After the fourth try, a person is needed (`autoRetryDue` L388).
5. **A person is alerted once** (staff email and push) for each email that needs one: a permanent failure (*"No manifest found"*), or a temporary one the automatic retries did not fix. At most 5 alerts per run, only for emails from the last 7 days, never twice for the same email (`pickAlertItems` L506; `sendInboundAlert` claims the alert first, `inbound-reconcile-store.ts` L171).
6. **Only vendor_intake@ mail (Phase 3.5).** The owner said (verbatim): *"It should only target vendor_intake@ and none of my other @greenwaymarijuana.com addresses. Right now it is trying to fetch emails from any of them."* The check, **Find an email** and **Try again** read only mail that was sent to vendor_intake@:
   - The Gmail search itself asks for mail sent To, Cc or delivered to vendor_intake@ (`inbound-reconcile-core.ts` `buildReconcileQuery` L772).
   - Each message is then checked against the addresses the sender wrote. It is read only when To or Cc names vendor_intake@, or when it was a Bcc to vendor_intake@ with none of the store's other addresses on To or Cc (`intakeVerdict` L735).
   - Mail sent to michael@, contact@, vendor_menu@ or any other store address, which reached the mailbox only through an alias, a group, a catch-all or an auto-forward, is **skipped**. It is never read, staged or retried, and it never shows under Needs attention (`gmail-intake-fetch.ts` L104, L146).
   - The banner after **Check the mailbox now** counts it: *"N emails sent to your other addresses (not vendor_intake@) were skipped."*
   - The mailbox setting (`INBOUND_RECONCILE_MAILBOX`, `VENDOR_INTAKE_MAILBOX`) can no longer point at any other address (`reconcileMailbox` L709; `inbound-ingest.ts` `intakeMailbox` L43).
   - A row already on the table that came from another address is closed as **ignored** the next time you press **Try again** on it (`inbound-reconcile-store.ts` `logNotIntake` L255).
7. **If the check itself stops working for an hour** (it cannot read the mailbox), one alert says so. The health line on the panel says it too (§5.1a).

> **Before database update 0320 is applied** the check still pulls in missed emails, but **Try again**, **Resolved**, the automatic retries and the alerts are off, and the health line says *"Apply database update 0320 …"*.

### 4.4b Needs attention: Try again and Resolved

The **Needs attention** panel (**Incoming (email)** tab, title *"Emails that did not make a manifest"*) lists every email to vendor_intake@ from the last 90 days that did not make a manifest and is not **Resolved** (`InboundAttentionPanel.tsx`). Each row shows the sender, subject, when it arrived, a badge, one sentence of advice and **What the fetch saw** (the system's own note).

| Badge | What it means | What you do |
|---|---|---|
| **Could not read** | A manifest file arrived but could not be read | Wait for the automatic retries, or press **Try again**. Still failing after that: ask the vendor to resend it |
| **Fetch failed** | The email's contents could not be downloaded | The system retries by itself; **Try again** does it now |
| **Stuck** | A fetch started but never finished | **Try again** pulls it in from the start |
| **No manifest found** | No manifest file or transfer link was in the email | Open it in the mailbox. A manifest: **Try again** (or ask the vendor to resend). Not a manifest (a reply, a sample note): **Resolved** |

1. **Try again** fetches the email from the mailbox again and reads it from the start. A manifest that now reads appears as a new row on the table and the attention row goes away. Only one person can fetch an email at a time; a second press while it runs says *"Someone else is fetching this email right now (or it just changed). Reload the page."* (`retryInboundEmail` L318). Every press writes an audit row `inbound_email.retry`.
2. **Resolved** closes a row that needs no manifest. Choose why: **Entered by hand under Manual tools**, **Not a manifest (reply, sample note, other mail)**, **The vendor sent it again (that email is on the table)**, **A copy of an email already on the table**, **Pulled in with Find an email**, or **Other (say why)** (a note of at least 3 characters is required for Other) (`RESOLVE_REASONS` `inbound-reconcile-core.ts` L449). Every Resolved writes an audit row `inbound_email.resolve` with who, when and why. Nothing is deleted.
3. **A row with no Try again button** arrived before the mailbox check existed, so the system does not know where to fetch it from. Use **Find an email** with its sender or subject (§4.4c).
4. **Resolved by mistake? Reopen and try again** (D230). **Resolved** closes an email for good: **Try again**, **Find an email** and the 15-minute check all skip it. So use **Resolved** only when no manifest will ever come from that email, never to retry it. An email closed by mistake, or closed before the system could read its format, is listed under **Marked Resolved** at the bottom of the panel (failures closed in the last 30 days, with who closed it and why). Press **Reopen and try again** on it: Resolved is undone and the email is fetched again at once, the same as **Try again**. A manifest that now reads appears on the table. One that still does not read goes back under **Needs attention**. Audit row `inbound_email.reopen` (`reopenInboundEmail`, `inbound-reconcile-store.ts`).

### 4.4c Check the mailbox now and Find an email

- **Check the mailbox now** (top of the panel) runs the 15-minute check at once and looks back 14 days. Emails younger than 2 minutes are left for the instant delivery. The green line at the top says what it did, for example *"Every email in the mailbox is on the table (12 checked)."* or *"Pulled in 1 email the system had missed (1 made a manifest); 11 were already on the table."* (`describeRun` `inbound-reconcile-core.ts` L858). Audit row `inbound_email.check_mailbox`.
- **Find an email you can see in the mailbox but not on the table**: type part of the sender, a subject word or the manifest number (Gmail search words like `from:orders@vendor.com` work too) and how many days back (default 30, up to 365), then press **Find and pull in**. It searches vendor_intake@ including Spam and Trash. Each match not on the table is pulled in (up to 5); a match on the table that failed before is fetched again (up to 3). Nothing is staged twice. A match that was marked **Resolved** is not fetched again: the result says so and points to **Reopen and try again** (§4.4b step 4). Audit row `inbound_email.find`.
- **When to use which:** you know an email is in the mailbox and it is not on the table → **Find an email**. You just want to be sure nothing was missed (for example a truck is due and no manifest is staged) → **Check the mailbox now**.

### 4.5 How a manifest gets in: the manual tools

Use these when an email did not produce a row, or a vendor handed over paper or a link. Go to **Receiving → Manual tools**. In order of preference (`intake/page.tsx` L497–681):

| Tool | When to use it | What to do | Button |
|---|---|---|---|
| **Transfer Data Link** (recommended) | The vendor's email has a "Transfer Data Link" | Copy the link from the order email and paste it. *"We fetch the full transfer — every product and every COA — so you never click the per-product COA links."* | **Fetch & stage for review** |
| **Batch import — paste many Transfer Data Links** | Catching up on many links at once (e.g. history) | One link per line. *"Links already imported are detected and skipped… Every manifest lands as a pending draft for review — nothing activates."* | (batch panel) |
| **Vendor JSON** (fallback) | The link will not fetch | *"If the link won't fetch, paste the raw transfer JSON from the email instead."* | **Parse & stage for review** |
| **CCRS manifest.csv** | You only have the state's manifest CSV | Paste the full contents of the `manifest_*.csv`. It carries *"no product names, prices, or COAs"*, so each line is a sparse draft. | **Parse CSV & stage for review** |
| **Manifest PDF** | You only have the WA LCB **Internal Shipping Document (Third Party)** PDF | Choose the .pdf. Text PDFs only, not scans. No prices or COAs. *"Prefer the JSON when you have it."* | **Parse PDF & stage for review** |

**After any import,** you land on the new manifest's review screen with: *"Manifest staged as a draft. Review the lines below, then accept to activate the lots."* (`[id]/page.tsx` L619–623). A manually imported manifest stays **Pending**; that is normal (§4.1).

**CSV and PDF imports carry no cost and no COA.** The screen then adds *"…Fill in cost and COA before accepting."* (L588–596). **There is no field on the review screen to type a cost or a COA** (F-04-10). Do this instead:
1. Ask the vendor for the **Transfer Data Link** or JSON, and import that instead if it arrives before the truck. Dismiss the sparse copy as a duplicate (§4.7) only if both rows show the same manifest # and vendor.
2. If you must receive on the CSV or PDF, finalize as normal. Lots without a COA are **held in quarantine** at Finalize (§4.19). Lots without a cost make the **vendor bill wait** (§4.20). Write "CSV/PDF only — needs COA/cost" on form 8.1 and tell the owner.

If an import fails, the red message tells you why. Every message and its fix is in §5.

**The two maintenance tools** on Manual tools, **Promote manifests → Knowledge Base** and **Re-run intelligence now**, are for the owner or admin after a bulk history import. They are fill-only and safe to re-run (`intake/page.tsx` L639–680). They are not part of truck day.

### 4.6 Reading a staged manifest before the truck arrives

Open the manifest from the list. Before the truck comes, read the review screen top to bottom:

1. **Header.** Manifest number, vendor, transfer date, and the source ("WCIA transfer" or "generic JSON"; L440–443).
2. **Vendor card** (L544–597).
   - Is the vendor linked? If the card says the vendor is not linked, use **Find this vendor**.
   - If the same vendor appears twice in the system, use **Combine duplicate vendors** (`/admin/vendors/merge`).
3. **Guide ribbon and intake checklist.**
   - The checklist (`intake-checklist-core.ts` L102–175) lists **Mark the delivery received**, **Walk the lines & verify counts**, **Verify transport details**, **Finalize intake**, **Mark manifest accepted** and **Promote facts to Knowledge Base**.
   - Steps marked automatic are done by Finalize.
4. **Review flags panel.** Per-line compliance flags (vendor license, lot codes, COAs, failed labs, samples, quantities). It shows nothing when the manifest is clean (`[id]/page.tsx` ~L973). **Read every flag before the truck comes.**
5. **"Which order is this delivery for?"** (§4.16).
6. **Lines table** (L936–1100). Columns: **Product / lot**, **Qty**, **COA**, **Catalog**, **Expires**, **Decision**. The **COA** cell (`[id]/page.tsx` L1188–1226; `coa-bundle-core.ts` L671–677) shows:
   - **✅ matched by lab id** — the certificate prints an id the line carries. Safe.
   - **✅ matched by name — verify** (gold) — the certificate was matched by the product name only. **Open the certificate and check the name and lot before Finalize.** If it is wrong, tell the manager (a lab result once attached is changed on the lot page, SOP-05a).
   - **✅ attached by hand** — a manager chose it on this page.
   - **✅** — the lab result came with the vendor's transfer file.
   - A **Choose its certificate… / Attach lab result** box — no lab result yet, and this delivery's lab documents hold certificates to choose from (§4.15).
   - **—** — no lab result and nothing on file to choose from.
   - A **sample** chip marks free trade samples.
   - **Unmapped category** with **Map it →** means the product type is not mapped yet. Ask the manager to map it under Settings → Types & Categories before Finalize.
7. **Certificates of analysis (N).** The COAs pulled from the transfer file (§4.15).
8. **AI extract.** Shown only when it can add something. **🤖 Run AI extract** re-reads the archived documents for this one manifest. *"The button only fills EMPTY transport fields and re-checks the invoice/order # for this one delivery — it never overwrites what you typed."* (L886–887). It never changes lines or decisions (`intake/actions.ts` L321–338).

Write the manifest number, vendor and the number of lines on form 8.1 before the truck arrives. **Compare that number with the vendor's paper or PDF manifest.** **A line that did not save at staging (Phase 3.2b; F-04-11 FIXED).** If a line of the vendor's manifest could not be saved when the manifest was staged, the system says so in four places (`intake-store.ts` L968–987; `intake-staging-core.ts` L68–76):
   - a red event on the delivery's timeline, **Staging · line(s) did not save (not on this screen; decide before Finalize)**, naming each line, for example *"1 of 17 lines did not save when this manifest was staged, so it is not on this screen. Line 3: Product 3 (lot LC-3, 20 each) - …"* (`manifest-event-labels-core.ts` L84);
   - a red banner at the top of the review screen: *"1 line from the vendor's manifest did not save, so it is not on this screen."* (`[id]/page.tsx` L712–727);
   - a sentence on the email's row (*"1 line(s) did not save; see the delivery's timeline before finalizing"*, `inbound-store.ts` L709–710, L881–882) and in the batch import result (*"… 1 line(s) did not save; open it before finalizing."*, `intake/actions.ts` L781–782).

A line on the paper but not on the screen, or that red banner, means: **do not finalize yet; tell the manager.** The missing line cannot become Greenway's inventory from this screen. The manager decides one of two things: **the missing lines go back with the driver** (tick that box next to the Finalize button, §4.17; the delivery becomes partial and needs the note), or the whole delivery is refused (§4.12) and the owner is called. If the vendor's paper shows a line the screen does not and there is **no** red banner, it is the same decision, and tell the owner the same day.

### 4.7 Duplicates, invoice numbers and overdue trucks

**A duplicate row** (the same email delivered twice):
- The review screen shows *"Duplicate row. Another row in Receiving has the same manifest # and vendor - the same email was delivered twice. Keep the one you want and dismiss the other (dismissing is not a rejection)."* (L520–536).
- **Open the other copy →** to compare. Then, on the copy you do **not** keep, open **⧉ Dismiss duplicate**, add an optional note (e.g. *"Same email arrived twice"*), and press **⧉ Dismiss this duplicate** (`DismissDuplicateForm.tsx`).
- Dismissing:
  - removes that copy's lines (never received);
  - moves its invoice #, documents and transport details to the kept row;
  - is **not** a rejection, and nothing is filed with CCRS.
- It runs in one database transaction and writes an audit row `manifest.dismiss_duplicate` (`intake/actions.ts` L547–584).

**Identity of a manifest** = manifest number + vendor.
- A manifest with **no** number is never treated as a duplicate (`manifest-dedupe-core.ts` L24–35).
- A **rejected** or **dismissed** manifest does not block a corrected re-send from the vendor (L84).

**Invoice #:**
- The list's **Invoice #** cell can be corrected: type it in **Invoice / Order #** and press **Save** (`InvoiceNumberCell.tsx`).
- Saving a blank clears your correction and goes back to the number read from the documents (`intake/actions.ts` L489–507).
- The banners say *"Invoice # updated — your correction now shows on this manifest everywhere the invoice number appears."* or *"Invoice # correction cleared…"*.

**Overdue truck:** see §4.3 step 3. Write each follow-up call on form 8.1.

### 4.7a One delivery, one row: GrowFlow emails (Phase 3.3)

The owner, verbatim: *"the growflow manifest that keeps failing, is still failing somehow … i think it would be worth adding a button to dismiss duplicate manifests that somehow make it to the table. we should have logic in place to prevent this, so it may need hardening."*

A GrowFlow vendor email (for example Canna Processing, *"New order INV-1010497"*) carries four PDFs: `01-QA` (a **QA Results** lab table), `02-CCRS_Manifest`, `03-Invoice` and `04-TransferLog`. What the system now does with them:

1. **The CCRS manifest is the main document.** When an email has both a manifest and a Transfer Log, the manifest is always read first; the Transfer Log only adds transport details (`inbound-store.ts` L819–822). The row's number is the CCRS manifest id, e.g. **GF41918900002835-1634964-1**.
2. **The Transfer Log gives the same number.** GrowFlow prints *"LCB Manifest ID: 603353555 - GF41918900002835-1634964-1"*. **603353555 is Greenway's own UBI**, not a manifest number. The system reads the CCRS id after the dash and never uses a UBI as a manifest # (`pdf-transferlog-core.ts` L186, L208–221). Before Phase 3.3 the same delivery could arrive as a second row numbered **603353555**.
3. **The QA Results table is read product by product.** Each block (*Strain · Lab · Sample ID# · Parent ID# · Child ID#* and THC / THCA / THCMax / CBD / CBDA / CBDMax) becomes one lab result. The **Child ID** is the lot id on the manifest, so every line matches by id. Columns printed as **MgG** (mg per gram) are turned into percent (57 mg/g = 5.7%). The table prints no pass/fail, so none is invented (`coa-bundle-core.ts` L290–396, routed first at L398). The email result reads, for example, *"COA: read 12 certificates from 1 lab document; attached 12 of 12 lines without a lab result"*.
4. **The invoice prices the lines.** The GrowFlow invoice's *Product · Strain · ID# · Qty · Unit Price · Total* rows fill each line's unit cost by lot id (e.g. $4.00, $2.26), in whole cents. A row whose Qty × Unit Price does not equal its printed Total is skipped, never guessed (`pdf-growflow-invoice-core.ts` L70–142; used `inbound-store.ts` L546–547, L698, L863).
5. **A second copy is refused at staging.** Besides the same manifest # and vendor (§4.7), a delivery is the same as a live row when it is from the **same vendor** and either has **the same invoice #** and at least one shared lot id, or has **the identical lots (2 or more) with identical quantities** and no conflicting invoice #. Two different invoice numbers are always two orders; one shared lot id alone is never enough. The email result says *"Duplicate delivery: same vendor, same invoice INV1010497 and 12 shared lot ids as manifest … already in intake …; not staged again."*, and the new copy's documents, invoice # and transport details are added to the live row (`manifest-sibling-core.ts` L83–107; `intake-store.ts` L817–836).
6. **A copy that is already in the table shows ⧉ Dismiss duplicate.** The same button as §4.7 now also appears on a row that is the same delivery under another number (same vendor and the same invoice # / identical lots). Dismiss the newer copy and keep the one with the CCRS number. The database checks it again in one transaction (migration `0321_inbound_sibling_dismiss.sql`; `intake-store.ts` L3074, L3096–3116). Before migration 0321 is applied, the button on such a pair is refused with *"not the same transfer"* and nothing changes.
7. **A field label is never a vendor.** A row whose vendor read **Manifest ID** came from a document label being read as the vendor name. Labels (*Manifest ID*, *Licensee Name:*, *License #*, a bare number) are now dropped at staging and in the AI reader, and the vendor is found from the license instead (`manifest-sibling-core.ts` L174–187; `intake-store.ts` L765–770; `intake-harden-core.ts` L229; `pdf-manifest-core.ts` L157, L166). A row that still shows no vendor: open it and set the vendor, or dismiss it if it is a copy.

**Repairing a row staged before Phase 3.3:** on the delivery, press **Re-read COAs from this delivery's documents** (§4.15). The QA Results table is now read and every line gets its lab result.

### 4.7b Invoice amount, credits and the vendor name (Phase 3.4)

Owner (verbatim): *"this new manifest has a credit amount on it, and the system did not see it or did and disregarded it. i am hoping we can add intelligent logic to the system that helps it identify credits, discounts, price reductions, negative numbers, etc, so it can give an accurate invoice amount. i want the invoice amount to be shown on the receiving table."*

1. **Credits on the invoice are read.** When the email arrives (and on every re-read) the invoice is searched for lines named credit, discount, price reduction, rebate, adjustment, allowance, promo or return with a negative amount (*"- Discount: Credit 1 -299.70 -299.70"*), and for the printed **Invoice Total**. The credit is stored on the delivery and written to the timeline as **Invoice credits read** (`invoice-adjustments-core.ts` L92, L199; `invoice-adjustments-store.ts` L80; `inbound-store.ts` L726, L756, L919, L962). A price of a product that only *looks* negative (*"Dab - 1g … 100.00"*) is not a credit: the minus sign must touch the digits and the line must carry a credit word. Totals and amounts due are never read as a credit.
2. **Invoice amount on Receiving.** The **Incoming (email)** table has an **Invoice amount** column after Vendor: every priced line, minus the credits read off the invoice and the credits added by hand. Hover it for the lines total, each credit, the total the invoice prints, and how many lines have no cost. A green **credit −$x** shows under the amount; an amber **n unpriced** means some lines still have no cost, so the amount is not final (`EmailIntakeTable.tsx` L168, L251; `invoice-adjustments-store.ts` L273; `intake/page.tsx` L269).
3. **What is owed and the bill use the same number.** Vendor payments subtracts the credits from what each delivery owes (`vendor-payables-store.ts` L201), and the vendor bill posts the credit as one negative **Invoice credit / discount** line to 60900 Trade discounts (contra-COGS), so Accounts payable equals the invoice (`vendor-bill-service.ts` L423–425). A credit never makes the amount owed go below zero.
4. **The system missed a credit?** On **Vendor payments → Add a credit or discount to an invoice**, pick the delivery, choose Credit / Discount / Price reduction / Other, type the amount as a positive number (*299.70*) and why. It cannot be more than what is still owed. It shows in the list under the form; it is never deleted, only **Void**ed with a reason. Each add and void is on the delivery's timeline and in the audit log (`vendor_invoice.credit_added` / `vendor_invoice.credit_voided`) (`vendor-payments/actions.ts` L870, L911; `InvoiceCreditForm.tsx`). Permission: **payables.manage**.
5. **Re-read every document.** The re-read button on the delivery (§4.15, formerly **Re-read COAs from this delivery's documents**) now reads every document the email carried: COAs, the invoice prices (lines with no cost get the invoice's price by lot id; a cost someone already typed is never changed), the invoice #, credits, and the vendor name (`invoice-adjustments-store.ts` L401; `intake/actions.ts` L1398–1399). It shows on every delivery that is not finalized, not only when a lab result is missing.
6. **The vendor is never a label.** Owner: *"i want the system to keep trying to find the name of the vendor for that manifest. its in the email and in every one of the pdfs, so i want it to be added to the table, no exceptions."* A row whose Vendor is a label (*Manifest ID*) or empty is repaired at staging, on every re-read, and on every load of Receiving (10 rows a time): the name printed on the documents (*Sold By*, *Invoice From*, *Licensee Name*, *Vendor:*), then the vendor record, the license number in the vendors list and the state licensee list, then the sender's name on the email. The repair is on the timeline as **Vendor name found** (`manifest-sibling-core.ts` L198, L215; `invoice-adjustments-store.ts` L134, L196; `intake/page.tsx` L266). Greenway's own name is never used.
7. **Banners can be closed.** Every banner and warning at the top of Receiving has an **×**. Warnings that repeat (overdue deliveries, the Needs attention count) stay closed on that computer until what they say changes (`DismissibleBanner.tsx` L18). The **Needs attention** list of emails that did not make a manifest starts **closed**; click it to open (it opens by itself from the banner link) (`DismissibleBanner.tsx` L71; `InboundAttentionPanel.tsx`).

Migration `0322_invoice_adjustments.sql` must be applied for credits to be stored (rollback `supabase/rollbacks/0322_invoice_adjustments.rollback.sql`). Before it is applied, everything else works; credits are not stored and **Add credit** says *"Credits can't be saved yet: migration 0322_invoice_adjustments.sql needs to be applied in Supabase."*

**Repairing a row staged before Phase 3.4** (the Bellevue invoice with *"Discount: Credit 1 -299.70"*, the GrowFlow delivery whose lines show *cost missing*, the row whose vendor reads *Manifest ID*): open the delivery and press **Re-read every document in this delivery's email**.

----
### 4.8 When the truck arrives: driver, vehicle and transport details

Washington transport manifests must carry the transport details (WAC 314-55-085, cited in `concierge-kb.ts` L142).

1. **Greet the driver.** Check the driver's identification against the driver name on the manifest. Check the vehicle plate against the manifest. **If they do not match, do not unload. Call the manager.**
2. **On the review screen, open the transport form** (L1157–1308) and fill or check every field:
   - **Transporter / carrier**
   - **Origin / transporter license #**
   - **Driver name**
   - **Driver license #**
   - **Vehicle description**
   - **License plate**
   - **Vehicle VIN**
   - **Expected arrival (ETA)**
   - **Departed**
   - **Arrived**: type the real arrival time.
   - **Route notes**: *"Stops, conditions, seal numbers, etc."* Write any **seal numbers** and the condition of the seals here.
3. Press **💾 Save transport details**. The fields saved are listed in `intake/actions.ts` L290–319.
4. Values that came straight from the signed transfer document show as green **from the manifest** chips. *"These values were staged straight from the signed transfer document — legally validated for CCRS, no need to re-type or re-verify them."* (`GuidedAcceptRibbon.tsx` L128).

### 4.9 Count every line (the one human job)

The screen's own words for the Qty column: *"Shipped quantity from the manifest. Your ONE human job: confirm the physical count matches before accepting. Fewer came in (for example 18 of 20)? Press Count short on the line and enter what you counted."* (`guided-accept-core.ts` L165–175). A line counted short shows **18 of 20 each** with **2 refused** under it (`[id]/page.tsx` L1172–1187).

1. **Unload onto the counting table, one line at a time.** Do not open other boxes until the current line is done.
2. **For each line, check the product name, the lot or batch number on the package, and the unit count against the Qty on screen.** Also check:
   - **Condition:** broken, crushed, leaking, opened, or a damaged tamper seal.
   - **Expiry or short date**, if printed.
   - **Labels:** the required WA labeling is present.
3. **Mark the line on form 8.1:** ✔ (count matches and condition is good), or the problem in words ("18 of 20", "2 crushed", "wrong strain").
4. **Lines that are correct need nothing on screen.** They say **Will accept**: *"Nothing to press: Finalize accepts this line unless you reject it."* (`ManifestLotDisposition.tsx` L238–243).
5. **Lines that are short are counted short; lines that are wrong are refused at the dock** (§4.11, §4.10). Do this while the driver is still here, so the product can leave on the truck.
6. **Second count: strongly recommended (D31).** The owner's rule: *"no second count required, it should be highly suggested, especially for new vendors we havent received from before."* So:
   - **First delivery from this vendor?** Treat a second count as expected. A second trained employee recounts every line and signs form 8.1. If nobody else is on shift, the manager writes "single count, first delivery, nobody available" on form 8.1.
   - **Any other delivery:** a second count is a good habit, especially for high-value lines or anything that looked short, damaged or odd on the first pass.
   - **How to tell it is a first delivery.** The app has no "new vendor" marker (gap G-21). Before the truck arrives, the manager opens **Receiving**, clicks the **All** view, and picks the vendor in the **Vendor** filter (`ReceivingFilterBar.tsx` L101–111). No earlier manifest from that vendor means it is a first delivery. With a filter on, the list reads only the newest 1,000 manifests (`intake/page.tsx` L156–160), so an old vendor coming back after a long gap may also look new. Treat it as new. Tick the box on form 8.1.
7. **Every line counted? Every problem refused?** Sign form 8.1 as the counter. The second counter signs too.

> **Partial quantities (since Phase 3.1).** A line that came up short is received at what you counted: press **Count short** on it (§4.11). Until then every line says the manifest's quantity (`intake-parser.ts` L606). Never accept a short line at the manifest quantity and "fix" it later.

### 4.10 Refusing a line at the dock

1. On the line, press **✕ Reject**.
2. Pick the **reason** (`intake-disposition-core.ts` L36–44):
   - **Short shipment — vendor forgot it / came up short**
   - **Damaged / broke in transit**
   - **Wrong product**
   - **Failed COA / quality**
   - **Expired / short-dated**
   - **Overage — more than ordered**
   - **Other (explain)**: a text box appears, *"Explain the reason…"*, and it is required (*"Please explain the 'Other' reject reason."*, L68–84).
3. Press **✕ Confirm reject** (or **cancel**). The line now shows **✕ Rejected at dock** with the reason, and an **accept instead** link in case you pressed the wrong line.
4. **Set the product aside with the driver.** Refused product goes back on the truck, and the driver takes it. Write the line, reason and quantity on the dock refusal log (form 8.2). Have the driver initial it if they will.
5. **If a line was already marked accepted earlier,** the reject box warns: *"Heads up: this line was already marked accepted. Product should be refused at the dock before you accept it — accepting first and rejecting later means it briefly entered inventory. Only continue if this is a genuine correction."* (L95–101).

**What refusing does and does not do** (help panel *"How rejecting product works (and stays compliant)"*, `[id]/page.tsx` L1492–1508):
- *"Rejecting is 'refuse at the dock' — the product leaves with the driver and never becomes your reported inventory. Nothing is destroyed."*
- *"Because refused product was never yours, you file NOTHING with CCRS. Ask the vendor to submit a CCRS manifest Update (to fix a quantity) or Delete (to remove a line) so their record matches what physically stayed."*
- *"Do NOT create a return manifest for driver-present refusals. Contingency manifests are discontinued (WSLCB, Nov 2025)."*

### 4.11 Short counts: receive part of a line ("18 of 20")

The owner asked for this: *"So we need the ability to tell the system that we are only accepting a part of the manifest and the rest was rejected. There are several instances where the vendor forgot to send an item, or it broke in transit, etc."* (`docs/ccrs-rejection-and-returns.md` L15–21), then D29: *"we need a way to accept less than what came in, please add this to the list of serious issues to fix"*, and in owner message 6: *"please begin work on phase 3, receiving: accept "18 of 20""*. Built in Fix Phase 3.1 (G-16 BUILT, F-04-1 FIXED). **It needs migration `0319_intake_counted_short.sql`.** Until it is applied, the **Count short** button is not shown (`[id]/page.tsx` L336, L1237) and the old rule applies: refuse the whole short line (step 8 below).

**When:** the count on the counting table is lower than the line's **Qty** (for example 18 cartridges arrived, the manifest says 20). Only before Finalize, while the delivery is open and the driver is still here.

1. **Recount** with a second person. Many shorts are miscounts. A short line is one of the times a second count matters most (D31).
2. **Still short? On the line, press Count short** (`ManifestLotDisposition.tsx` L71–81). A count box opens:
   - **Counted at the dock (manifest: 20)**: type what you counted, for example **18**. The box takes a plain number (whole units for an each line; up to three decimals for a weighed line).
   - **The reason for the rest**: the dock reasons, without Overage: **Short shipment — vendor forgot it / came up short**, **Damaged / broke in transit**, **Wrong product**, **Failed COA / quality**, **Expired / short-dated**, **Other (explain)** (an **Explain the reason…** box appears and is required) (`intake-count-core.ts` L50–72).
   - The help line reads *"The line goes in at your count; the rest goes back with the driver. 0 refuses the whole line. More than the manifest cannot be received (refuse it as Overage)."* (`ManifestLotDisposition.tsx` L106–109).
3. **Press Save count** (or **cancel**). The banner reads **Count saved.** and the sentence the timeline keeps, for example *"Blue Dream 1g Cart: counted 18 of 20 shipped; 2 refused at the dock (Damaged / broke in transit). The lot will be received at 18; the refused units go back with the driver and the vendor corrects their CCRS manifest (Update)."* (`[id]/page.tsx` L706–719; `intake-count-core.ts` L207–214).
4. **The line now says Accepting 18 of 20** and *"Rest refused: …"*, with **Recount** and **reject instead** (`ManifestLotDisposition.tsx` L122–141). The Qty column shows **18 of 20 each** and **2 refused**.
5. **The refused units go back with the driver.** Write the line on form 8.2 (for example *"20 · 18 · Damaged — 2 refused, 18 received"*). Ask the vendor to **Update** the line in CCRS to 18 (§4.24, form 8.3). Greenway files nothing for the refused units: they were never received.
6. **Finalize as usual (§4.17).** The delivery is a **partial** acceptance, so the note box asks *"Why is this partial? (required — audit trail)"* even if no line is refused. The bar says *"1 line was counted short at the dock and goes in at the counted quantity; the rest goes back with the driver."* (`finalize-label-core.ts` L111). At Finalize:
   - the lot goes live at **18** (the receive adjustment is +18, note *"Accepted from vendor manifest intake at the dock count: 18 of 20 shipped (Fix Phase 3.1)."*, `intake-count-core.ts` L255–258);
   - the delivery becomes **Partially Accepted**, and the timeline adds *"Received short: Blue Dream 1g Cart 18 of 20 (2 refused: Damaged / broke in transit)."* (`intake-store.ts` L1684–1699, L1932);
   - everything that reads the received quantity follows the count with no other step: the weekly CCRS **InventoryTransfer** Quantity (`ccrs-transfer-core.ts` rule 3, `ccrs-batch.ts` L312), **Inventory.csv**, the goods receipt, the vendor bill (18 × unit cost, `vendor-bill-service.ts` L237), the linked PO and the sample count.
7. **Changing your mind before Finalize:**
   - **Wrong count?** Press **Recount** and type the right number. Typing the manifest quantity (20) removes the short count: banner **Short count removed.**
   - **Counted 0?** Nothing of the line came in: Save count refuses the **whole line** at the dock with your reason (*"Counted 0 of 20 — …"*); banner **Line refused (counted 0).**
   - **Refuse the line after all?** Press **reject instead** (§4.10). A refused line goes back to the manifest quantity, so the refusal says what the vendor shipped (`intake-store.ts` L1092–1096, L1107–1131). Refusing the whole manifest does the same for every line (L1017–1027).
8. **Before migration 0319 is applied** (no Count short button): refuse the whole short line with **Short shipment — vendor forgot it / came up short**, write *"18 of 20 — refused whole line"* on form 8.2, and have the vendor re-send.

**What the screen refuses (nothing is changed):**
- *"You counted 21 but the manifest says 20. More than the manifest cannot be received: refuse the line with “Overage”, or call the manager (SOP-04 §4.11)."* **Overages are never received.** Refuse the line with **Overage — more than ordered**, or call the manager.
- *"The count matches the manifest (20). Nothing to change: Finalize accepts the full line."*
- *"This line came as whole units (20), so the count must be a whole number."* · *"Type the count as a plain number, for example 18."* · *"A count cannot be negative."*
- *"Pick why the rest was refused (a reason is required)."* · *"Please explain the ‘Other’ reason."*
- *"This line is refused at the dock. Press “accept instead” first if part of it came in."*
- *"This line is no longer waiting at the dock (it was finalized). A count can only be entered before Finalize."* / *"This delivery is already finalized. A count can only be entered before Finalize."*
- *"The line changed while you were counting (someone else saved a count, or it was finalized). Nothing was saved: reload and count again."* (two people saved at once; `intake-store.ts` L1255–1273)
- *"Migration 0319 is not applied yet, so a short count cannot be saved. Nothing was changed: refuse the whole short line for now (SOP-04 §4.11)."*
(`intake-count-core.ts` L140–203; `intake-store.ts` L1145–1291.) These show in a red **Count not saved.** banner.

**Never** accept a short line at the manifest quantity and "fix" the number later with an inventory adjustment. The weekly CCRS InventoryTransfer report sends the **received quantity**, so the state would be told 20 while the shelf holds 18. Count short **before** Finalize instead.

**Who and the record.** A manager (`inventory.manage`, D30; `intake/actions.ts` L623–640). Each save writes a timeline event (**Counted short at the dock (the rest refused)** or **Short count removed**, `manifest-event-labels-core.ts` L79–80) and an audit row `inventory_lot.dock_count_short` / `_clear` / `_refuse_whole` with the quantities before and after (`intake-store.ts` L1274–1289). The lot keeps the manifest quantity (`shipped_qty`), the reason, who counted and when (migration 0319).

### 4.12 Refusing the whole manifest

Use this when nothing on the truck should come in (for example, the wrong store, or the whole order damaged). For a mix, refuse lines instead (§4.10).

1. Below the Finalize bar, open **✕ Reject the entire manifest**.
2. Pick the **Reason**. Help text: *"Refused at the dock — nothing is destroyed or reported to CCRS."* The list:
   - **Short shipment — vendor forgot it**
   - **Damaged / broke in transit**
   - **Wrong product**
   - **Failed COA / quality**
   - **Expired / short-dated**
   - **Overage — more than ordered**
   - **Other (explain)**
3. **Details (optional / required for Other)**: explain.
4. Press **✕ Reject whole manifest** (`[id]/page.tsx` L1545–1568).
5. The banner reads *"You rejected this whole manifest at the dock."* … *"Refused product never entered inventory (nothing destroyed). No CCRS filing on our end — ask the vendor to Update or Delete their manifest."* (`finalize-banner-core.ts`).
6. **What changes in the system:**
   - Every lot is marked rejected at the dock.
   - The manifest becomes **Rejected**.
   - Its duplicate lock is released, so the vendor's corrected re-send can come in.
   - The timeline records *"…No CCRS filing; vendor to Update/Delete their manifest."* (`intake-store.ts` L983–1060).
7. Fill form 8.2 (one line: "whole manifest") and form 8.3 (vendor follow-up).

### 4.13 Trade samples and the quarterly sample cap

Lines marked **sample** are free trade samples from the processor.

- **The law** (as the code cites it): a processor may send **no more than 120 sample units per quarter** to one retailer (WAC 314-55-096(1)(f)(ii); `intake-store.ts` L1321–1350). Exactly 120 is allowed; 121 is over (`sample-intake-cap-core.ts` L146–154).
- **What happens at Finalize.**
  - If accepting this manifest would put the vendor over 120 this quarter, **and** the owner has the cap set to **Enforce limits** + **Hard block over-cap events** (Compliance → Samples, `samples/page.tsx` L283–286), Finalize is refused **before anything activates**:
    > **Accept refused — quarterly sample cap.** … *"No lots were activated and no sample event was recorded. The processor must not send more sample units this quarter, or an owner may adjust the sample-cap enforcement settings."* (`[id]/page.tsx` L750–773)
  - In **Warn only** mode, it never blocks (`intake-store.ts` L1321–1350).
- **What to do when it is refused:**
  1. Press **✉️ Notify vendor (sample delivery on hold)**. It *"Emails the processor that their delivery is on hold and asks them to hold the samples until next quarter. Cites WAC 314-55-096 — no dollar amounts or customer data. An internal copy is kept for staff."*
  2. Then **refuse the sample lines** that put them over (§4.10, reason **Other (explain)**: "over quarterly sample cap"), and press Finalize again for the rest.
  3. The result of the email shows as one of four banners (L706–722):
     - sent;
     - *"No email is on file for this vendor…"*;
     - *"Email is not configured, so no notice was sent…"*;
     - *"The notice could not be delivered…"*.
     Write it on form 8.3.
- Accepted samples are recorded automatically. Giving samples to employees is a different procedure on **Compliance → Employee samples** (30 units per employee per quarter, current paid employees only; `samples/page.tsx` L103–121).

### 4.14 Vendor inventory ids (for the weekly CCRS report)

Each week Greenway, as the receiver, must report accepted inbound lots to CCRS in an **InventoryTransfer** file. The "from" id must be **exactly the vendor's** inventory id (`ccrs-transfer-core.ts` L1–43). SOP-16 covers the upload itself; receiving's job is to make the id right.

1. On each accepted line, look at **Vendor inventory id** (`[id]/page.tsx` L1130–1164).
2. Ids that came from a Transfer Data Link / WCIA JSON, a CCRS manifest.csv, or that someone already typed are **trusted** (L55). The button says **Save**.
3. Ids read from a **PDF** may really be a batch number, so the line says **needs confirming for CCRS** and the button says **Confirm**. Compare with the vendor's manifest, correct it if needed, and press **Confirm**.
   - It is stamped as owner-entered (`intake/actions.ts` L649–656).
   - Until it is confirmed, the weekly file flags `E14_TRANSFER_VENDOR_ID_UNKNOWN`.
4. If the screen says *"Not saved: enter the vendor's id exactly as on their manifest (1-100 characters, no commas or quotes)."*, retype it without commas or quotes.

### 4.15 COAs and lab results

- **Any lab (v1.12, D159).** Every lab on a CCRS transfer is a certified lab, so a lab the system has never seen is never a reason to hold a product. Its certificate is read by the general reader (`coa-pdf-text-core.ts` `parseGeneric`): a row is read only when its mg/g is 10 × its %, and the totals are re-added. It is proven to be the same sample by ids, not by the lab's name: the PDF's WSLCB inventory id equals the lab JSON's sample id and the PDF's lab sample id is named by the lab JSON (or the transfer's certificate link names that inventory id). The lab certificate panel then shows *"New lab layout - read by the general reader. Please confirm these numbers against the PDF; the product is not held."* **Control: open the PDF and check Total THC before Finalize.** For certificates received before v1.12, press **Re-read every document in this delivery's email**.
- The **Certificates of analysis (N)** card lists COAs from the transfer file. *"Finalize downloads and keeps a copy of each on file (so you can print them for LCB enforcement) and reads the numbers into the lab results — no button needed."* (L1104+).
- **The go-live check at Finalize** blocks a lot from becoming sellable when (`lot-activation-gate-core.ts` L76–107):
  - *"Missing CCRS InventoryExternalIdentifier — every lot needs a licensee-assigned identifier before it can be reported or sold."*
  - *"Lab result is FAILED — failed cannabis may not be sold at retail (WAC 314-55-102); this lot cannot be activated."*
  - *"No lab result / COA on record — WA testing rules (WAC 314-55-102) require a passing COA before retail sale."*
  - A COA that is on record but still pending is allowed.
- **Emailed COAs are attached automatically** when the email arrives (§4.4). Read the delivery's timeline and the **COA** column (§4.6 step 6).
- **When lines still have no lab result (Phase 3.1a)**, a row above the lines table says *"N lines have no lab result yet."* and what the delivery's own lab documents hold (`[id]/page.tsx` L1003–1027). Two tools (manager, `inventory.manage`):
  1. **Re-read every document in this delivery's email** (before Phase 3.4: *Re-read COAs from this delivery's documents*; Phase 3.4 also fills missing costs, the invoice #, credits and the vendor, §4.7b). (Phase 3.3: a GrowFlow **QA Results** table is now read too, one lab result per product, §4.7a.) Reads every lab PDF on file again (with the document reader for hard layouts) and attaches what matches by lab id or by a unique name. Lines that already have a lab result are never changed. The result shows as a banner: **Documents re-read.** (before Phase 3.4: **COAs re-read.**) with the same sentence as the email, or **No COA could be read.** with the document named (`intake/actions.ts` L1371–1430). It writes the timeline event **COAs re-read from this delivery's documents** and an audit row `manifest.coa_reread`.
  2. **Attach lab result** on the line. Pick the certificate in **Choose its certificate…** (each one reads *lab id · sample name · THC · PASS/FAIL*, e.g. *"WA-260902-019 · Bucked Flower - LA Kush Cake - (g) · THC 27% · PASS"*) and press **Attach lab result**. **Check the sample name against the line before pressing.** Banner **Lab result attached.** (`intake/actions.ts` L1440–1474). It writes the timeline event **Lab result attached by hand** and the audit row `inventory_lot.coa_linked` (the same as the lot page).
  - Refusals you may see (banner **Lab result not attached.**): *"Choose a certificate for the line first."*; *"The documents read differently than when the page was opened. Reload the page and choose again."*; *"That certificate is no longer in this delivery's documents. Reload the page and choose again."*; *"That line already has a lab result (or changed meanwhile); nothing was replaced."*; *"That line is destroyed; a lab result is never attached to it."*; *"That certificate prints no lab test id; it cannot be attached safely."* (`coa-bundle-core.ts` L685–697; `coa-delivery-store.ts` L103–172).
  - **The app never guesses.** A line two certificates could fit is left for you (*"matched more than one certificate - not attached, choose by hand"*); a word that only names a kind of product (flower, pre-roll, rosin, 10pk…) never counts as a match.
- **A line still with no COA (—)** before the truck: ask the vendor to send it now. Lines without a COA are **held in quarantine** at Finalize rather than going live (§4.19).
- **A FAILED result:** refuse that line at the dock with **Failed COA / quality** (§4.10).

### 4.16 Linking the purchase order

If the delivery was ordered on a Greenway purchase order, the panel **Which order is this delivery for?** suggests matching open POs (`ManifestPoLinkPanel.tsx`).

- *"Vendors rarely put our PO number on the manifest, so nothing links automatically — confirm the right order below and the paper trail connects itself."*
- Press **Link this PO** on the right one, or **Unlink** to undo. The link is never made automatically (`intake/actions.ts` L268).
- If the delivery had no PO (a sample drop or walk-in deal), leave it unlinked.
- **Why it matters:** on Finalize, a linked PO is received automatically, and Accounts Payable can compare invoice against PO when paying (`intake-store.ts` L1936+).

### 4.17 Finalize: the one button

When every line is counted and every wrong line refused:

1. Look at the **sticky bar** at the bottom of the review screen. Its button names exactly what it will do (`finalize-label-core.ts` L87–91):
   - **✓ Accept & Finalize** (one line) or **✓ Accept All & Finalize**.
   - **✓ Accept N · Reject M & Finalize**: a mix.
   - **✓ Reject & Finalize** or **✓ Reject All & Finalize**: everything refused (red).
   - **✓ Finalize (no lines)**.
2. **Read the label against form 8.1.** The accept and reject numbers must match your sheet. If they do not, find the line before pressing.
   - When you marked some lines but not all, the bar also says *"N of those lines were not marked one by one; they are accepted because they were not rejected. Check the count."* (Phase 3.2b; `finalize-label-core.ts` L128–134). Find those lines on form 8.1 before pressing. When you marked none, every line is accepted as before.
   - **Lines that did not save at staging (Phase 3.2b).** The bar says *"N lines from the vendor's manifest did not save at staging and are not on this screen: they go back with the driver (tick the box to confirm)."* and a red box appears next to the button: **The missing lines go back with the driver**. Tick it only when the manager has decided that (§4.6). Without the tick the browser stops you, and if it gets through anyway the server refuses with *"… Nothing was finalized. Tick "The missing lines go back with the driver" and finalize again, or reject the whole delivery and call the owner."* (`intake-staging-core.ts` L115–131; `intake-store.ts` L1744–1756).
3. **The note box.**
   - If any line is refused, **counted short** (§4.11) **or did not save at staging** (§4.6), it says *"Why is this partial? (required — audit trail)"* and **must** be filled.
   - Otherwise it says *"Note (required only if this finalize ends up partial)"*.
   - Write a plain reason, for example *"2 lines refused: 1 crushed in transit, 1 short — vendor to Update."* The note is saved to the manifest's permanent timeline (L1366–1391; max 2,000 characters, `intake-disposition-core.ts` L150–168).
   - **The invoice total (v1.14, GW-095).** Type the **Total printed on the invoice**. It starts filled in when the system could read it; check it against the paper anyway. If it differs from the lines you are taking in, the bar says by how much, and you must tick *"I checked the count and the invoice"* to go on. A refused or short line is a normal reason. Anything else: call the vendor before you tick, because this is what the store will pay. The box is not there when every line is refused, a sample or free. A bill whose total does not agree waits as a draft for the owner.
4. Press the button. **One press does everything** (help panel step 6; `intake/actions.ts` L964–1100):
   1. Marks the delivery received (if it was Pending or In transit).
   2. Checks the sample cap (§4.13).
   3. Accepts every line you did not reject, runs the go-live check on each, and **activates** the clean ones. Each activation is logged as a "receive" inventory adjustment. Lots that fail the check are **held**.
   4. Marks refused lines rejected at the dock. Lines counted short go in at the count (§4.11).
   5. Stamps the received date (Pacific) and expiry rules, fill-only.
   6. Records the **goods receipt** in the books, and the **vendor bill** if anything was activated (§4.20).
   7. Archives and reads the COAs, creates product **drafts** for onboarding, writes facts to the Knowledge Base, records samples, receives the linked PO, and publishes updates to products already on the menu.
5. **Do not press twice.** Wait for the page to come back with the result banner (§4.18).
6. **What the timeline records (Phase 3.2b).** The Finalize event adds, when they apply, *"N lines that did not save at staging went back with the driver (confirmed at Finalize; never Greenway's inventory)."* and *"N lines were accepted with no decision on the line (a line not rejected is accepted)."* (`intake-store.ts` L1998).

> **Remember:** a line you did not touch is accepted. If you forgot to refuse a broken line and have already finalized, see §6 ("Refused a line too late").

### 4.18 After Finalize: the result banner

The banner at the top tells you the outcome (`finalize-banner-core.ts` L60–125):

| Banner | Meaning | Next |
|---|---|---|
| Green: *"Delivery accepted — N lots activated and on hand."* | All good | Onboarding (§4.22), labels (§4.21) |
| Gold: *"Delivery partially accepted — N lots activated and on hand."* plus *"…refused at the dock — refused product never entered inventory and is not owed for. This is a normal dock decision, not an error."* | Some refused | Vendor follow-up (§4.24) |
| … *"N lots are held in quarantine until the missing paperwork is fixed — see the Issues tab."* | Some lots failed the go-live check | §4.19 |
| *"Finalized with nothing accepted — no lot was activated, so no vendor bill was raised."* | Everything refused | Vendor follow-up |
| Orange: **Note required.** *"This intake is partial … Nothing was changed; add the note next to the Finalize button and finalize again."* | You left the note empty on a partial | Write the note; press again |
| Red: *"Something went wrong with that action."* | Any other failure (F-04-7) | See §5 |

After Finalize the lower part of the page says *"This manifest has been accepted. Lots are managed from the inventory list."* (or partially accepted / rejected). **There is no Finalize button any more.** Corrections from here are SOP-05 or SOP-15 work.

### 4.19 The Issues tab and held lots

The **Issues** tab lists what still needs attention. When clean, it says *"Nothing needs attention on this delivery. Every accepted lot passed the go-live check."* (`[id]/page.tsx` L844–847).

| Issues row | Meaning | Do this |
|---|---|---|
| **Held in quarantine — <lot>** · *"Missing: … It cannot go live until that is resolved."* | The lot was accepted but failed the go-live check (no CCRS id, no COA, or FAILED) | **Failed:** it can never be sold. Return to vendor or destroy (SOP-15). **No COA:** get the COA from the vendor. If the lab result is already imported, attach it on the lot page under **Attach a lab result** (`LotLinkPanels.tsx`; `inventory/actions.ts` L268–303). The row now says *"If the lab result is already imported, use Attach a lab result on the lot page."* (`issues-core.ts` L580; F-04-12 FIXED in Phase 1.1). **No CCRS id:** ask the vendor for a corrected manifest. |
| **Held in quarantine, now clear — <lot>** · *"Its identifier and lab result now pass the go-live check."* | The missing paper is now on file | **Manager:** **Open lot to activate it** → **Lifecycle status** → **Set status** = **Active**, write the **Reason** → **Update status**. The page runs the go-live check again and records who activated it (`issues-core.ts` L553–561; `inventory/actions.ts` L158–217). |
| **N lines have no COA / lab result** (before Finalize) | COAs missing | **Review the lines** |
| **N lines have an unmapped category** | Product type not mapped | **Open Types & Categories** |

> **Control: only set a held lot to Active when the Issues row says "now clear".** Since Phase 1.1 (G-19 built, F-04-2 FIXED) the lot page's **Lifecycle status** box runs the same go-live check as Finalize (`lot-activation-gate-core.ts`) and refuses a lot with no CCRS identifier, no COA or a FAILED result, with every reason. It asks for a reason and writes an audit row (`inventory_lot.status_changed`), shown in the lot's **Status history** (SOP-05a §4.8).

### 4.20 The Accounting tab

The **Accounting** tab shows **Books for this delivery** (`ManifestAccountingPanel.tsx`; texts from `manifest-event-labels-core.ts` L230–243):

| Line | Meaning |
|---|---|
| *"Goods receipt: recorded in the books (it may be waiting as a draft for the owner)."* | Normal |
| *"Vendor bill: not recorded yet — see the reason below."* | The books refused. The most common reason is a lot with **no unit cost**: *"Nothing was recorded. N lot(s) on this delivery have no unit cost yet… Key the unit costs, then finalize again."* (`vendor-bill-service.ts` L262–287) |
| *"…none needed — nothing was activated, so nothing is owed."* | Everything refused |
| *"…not attempted yet — it is recorded when the delivery is finalized…"* | Not finalized yet |

- **"EndProduct" (v1.13, D160).** Cultivera / WCIA transfers carry the state placeholder *EndProduct* as the category. The goods receipt and vendor bill now file those lots by their state inventory type (e.g. *Concentrate for Inhalation* + "Cartridge" in the name → cartridges). A type the books do not know still refuses with *"…a product category the books do not recognise…"*: tell the owner. The Sungrown and Bellevue deliveries finalized on 2026-11-03 show that refusal; leave them, the owner re-posts them when the books work resumes.
- **If the vendor bill was refused for missing cost, tell the owner the same day.** Note it on form 8.1.
  - There is **no screen to key a cannabis lot's cost on a finalized manifest**. The owner decided not to build one, because *"CCRS and Cultivera always carry cost"*.
  - The owner also asked that the decision be reopened if this refusal ever appears (`INTAKE_PIPELINE_ROADMAP_DECISIONS.md` L34–46; F-04-10).
- **Open Accounts Payable →** takes the manager to AP to pay the vendor (SOP-09). The owner also sees **Waiting to Post (books) →**.

### 4.21 Printing lot labels

1. On a line, press **🏷 Print 4×6 label**. It opens **Print lot label** (`/admin/inventory/lots/<id>/label`).
2. Press the print button. The browser print dialog opens; pick the **Brother QL-1110NWB** printer and the paper size Label Studio shows (D288; see `docs/brother-label-printing.md`). The page is the label's exact size with no margins (`lots/[id]/label/page.tsx` L1–63).
3. Label the case or bin before it goes to the back stock area.

### 4.22 Product Onboarding: putting new products on the menu

Finalize matches each accepted lot to the menu. Lots that match an existing product just add stock. **Lots that do not match get a DRAFT product** waiting in **Product Intake → Product Onboarding**. The page's own steps (`drafts/page.tsx` L797–815):

> 1. *"On accepting a manifest, we match each lot to the published menu by its POS key."*
> 2. *"Lots that don't match get a DRAFT product, pre-filled from the JSON + COA potency."*
> 3. *"Review the details, then Approve (validated) or Dismiss (not a new product)."*
> 4. *"If we couldn't classify a product at 90% confidence or better, the approve form asks you to pick its category or type from our own list — no product is ever guessed onto the menu."*
> 5. *"When you approve a product with a price, it is published to the website and the register automatically — no upload and no Publish click."*
> 6. *"If a product has a fact that needs a second look (or the automatic publish didn't finish), the update waits under Admin → Publish Menu and tells you exactly what to check."*

**Steps for each draft:**
1. Check the name, brand, category or type, strain, size and potency against the package in your hand.
2. If asked, **pick the category or type** from the list.
3. **Liquids** (edible liquids, tinctures, topicals):
   - If the name states no size, the form asks for **Package volume — required (the name states no size)**. Measure or read the volume from the package. It drives the 72 fl oz purchase limit (WAC 314-55-095(1)(d)(i)(E); `receiving-classification-core.ts` L178–245).
   - The form also asks **Taken into the body another way? (suppository)**: pick **No — ordinary product** or **Yes — suppository (10-unit limit)** (`drafts/page.tsx` L1984–2026). Read the package; never guess.
4. Enter the **price** (greater than $0; *"Enter a price greater than $0."*, `catalog-drafts.ts` L1348) and press **✓ Approve**. The product is live on the website and register immediately: *"Approved — it's live on the website and sellable at the register now…"* (L775).
5. **Dismiss** only if it is not a new product (for example, it should have joined an existing card; see §4.23).
6. Photos and descriptions come later in Product Enrichment (SOP-10).

**Onboard the same day as Finalize.** Activated lots of an unapproved new product are in stock but not on the menu.

### 4.23 "This product looks like more than one card on your menu"

When a delivered product could belong to more than one menu card, the system does not guess. The match page asks *"Where does this delivered product belong on your menu?"* (`merge-review-core.ts` L30–50):

- *"We didn't guess. Compare them side by side and tell us where it belongs. We'll remember your choice for every future delivery of this product — you can undo it any time."*
- **Join this card**: it joins the card you pick, now and for future deliveries.
- **Keep separate**: it stays its own card.
- **Forget my choice**: the next menu update asks again.

If one of the cards is a duplicate that should not be on the menu at all, the page tells you to open it and set Visibility to "Always hide".

### 4.24 After the truck: vendor follow-up and the weekly CCRS hand-off

1. **For every refused line or whole manifest, contact the vendor the same day.**
   - Ask them to submit a **CCRS manifest Update** (to fix a quantity) or **Delete** (to remove the line), so their CCRS record matches what physically stayed (`docs/ccrs-rejection-and-returns.md` L192–196).
   - Log it on form 8.3, and tick it off when the vendor confirms.
2. **Never create a return manifest** for product the driver took back. A return manifest applies only to product that was **already accepted** (SOP-15).
3. **CCRS confirmations** for manifests are processed Monday, Wednesday and Friday. The confirmation email comes from `info@lcb.wa.gov` with a PDF (`ccrs-rejection-and-returns.md` L158–163). If a vendor says they updated, the change may take until the next processing day.
4. **Weekly CCRS hand-off.** Every accepted lot goes on the weekly InventoryTransfer file (SOP-16). Before the weekly upload, check that every accepted lot from the week has a trusted or confirmed vendor inventory id (§4.14).
5. **File the paper.** Form 8.1 (signed), form 8.2, the driver's copy of the manifest and the invoice go in the receiving binder by date.

---

# Part 2: The monthly CCRS public records request (benchmarks)

### 4.25 What it is and why we do it

**What it is.** Once a month, Greenway asks the Washington State Liquor and Cannabis Board (WSLCB) for a copy of the state's **CCRS** (Cannabis Central Reporting System) data under the Public Records Act. It is the same data every licensee reports to the state: sales, products, inventory, lab results and transfers, for **every licensee in Washington**. The WSLCB delivers it as **one big zip file with zips nested inside it**. Greenway drops that zip on one screen, and the back office turns it into benchmarks.

There is **no API**. The state does not let one licensee pull other licensees' data from CCRS. A public records request is the only route (`docs/CCRS_DATA_ACCESS.md` L6–23, L58–68).

**Why we do it**, in the owner's words:

> *"…I want this data not for my own data, the back office has this already. This data will be used … to create state wide benchmarks on the CCRS benchmark page. It will also be used on the reports page in the local benchmarks page. It will also be used on the leads page so it can help my purchaser make better more informed decisions based on what is moving well in the state but also at our competitors stores. I want the ai to help us beat them by under cutting them or beating them in some other ways. Ideally, I will make the public records request once per month to get the previous months data. One big zip file with nested zips in it. I drag and drop or upload the full zip file, the back office via some sort of transformer, extracts what we need and then uses it in all the system I've described. I do not want to have to do a bunch of steps or validate anything."* (`docs/ROADMAP_BACKOFFICE_FIXES.md` L276–289)

**The three places the data shows up** (`discovery/ccrs/page.tsx` L309–316: *"Feeds the CCRS Benchmarks, the Leads page, and Reports → Local Benchmarks."*):

| Where | Who can open it | What it gives you |
|---|---|---|
| **CCRS Benchmarks** (Product Intake → CCRS Benchmarks, `/admin/discovery/benchmarks`) | Owner, admin, manager (`inventory.manage`, L131) | Statewide prices, $/gram, brand and strain premiums, velocity, month-over-month trends |
| **Reports → Benchmarks** (`/admin/reports/benchmarks`; the section is titled **Local benchmarks**) | Owner, admin, manager, readonly (`reports.view`, L81) | Greenway against every tracked local store: what they sell for, what they pay vendors, who they buy from |
| **Product Discovery** (the Leads page, `/admin/discovery`), **Market movers** section | Owner, admin, manager | *"Lead ideas straight from the latest monthly CCRS drop"* and a **Draft vendor leads from these suppliers** button (`MarketMoversSection.tsx` L173; `DraftSupplierOutreachButton.tsx` L42) |

**It is market data, not Greenway's books.** Greenway's own sales come from the register. The CCRS file is used to see the **market and the competitors** (`ROADMAP_BACKOFFICE_FIXES.md` L291–294). Never use benchmark numbers to correct Greenway's own sales, inventory or taxes.

**The legal limit.** The app shows this on the request screen, and it applies to everything in Part 2:

> *"Per RCW 42.56.070(8), records received through the Public Records Act may not be used for commercial purposes. Use these benchmarks for your own internal buying and pricing decisions only. This feature is fully removable."* (`discovery/ccrs/page.tsx` L278–280)

The program's records add that the owner's WSLCB enforcement officer confirmed that a retailer using the data for its own sourcing and benchmarking is acceptable (`docs/ROADMAP_DISCOVERY_CCRS_BENCHMARKS.md` L19–23). In practice:
- **Do** use the numbers to decide what to buy, from whom and at what price.
- **Do not** sell, publish, share or hand the files or the benchmarks to anyone outside Greenway. That includes vendors, other stores, marketing and social media.
- **Do not** use the data to build contact lists for marketing.

### 4.26 The monthly timeline at a glance

The owner's rule is *"once per month to get the previous months data"* (L276–289). The owner set the day and the person: *"only admin will file monthly requests, on the 10th of the month"* (D32). If the 10th falls on a weekend or holiday, file on the next business day (my reading; the portal accepts requests any day, but the records office works business days).

| When | Step | Who | Section |
|---|---|---|---|
| **The 10th** (next business day if it falls on a weekend or holiday) | File the request for **the previous calendar month** | **Admin** | §4.27 |
| The same day | Write the tracking number on form 8.4 | Admin | §4.28 |
| Within 5 business days | The WSLCB acknowledges, with the records or a time estimate (`ccrs/page.tsx` L245–248) | WSLCB | §4.28 |
| Every week until delivery | Check the portal and email; answer any WSLCB question the same day | Admin | §4.28 |
| The day the files arrive | Download each month's zip, store it untouched, log it | Admin | §4.29 |
| Before dropping | Check the competitor roster | Admin or manager | §4.30 |
| The same day or next | Drop the zip on **CCRS Benchmarks**, keep the tab open until it finishes. **One month's zip at a time** | Admin or manager | §4.31 |
| Straight after | Check the saved dataset | Admin or manager | §4.32 |
| Monthly, on the same day | Check for months older than 18 months; remove them under the retention rule | Admin (owner approves) | §4.34 |
| Through the month | Use the benchmarks for buying and pricing | Owner, manager, purchaser | §4.33 |

> **Nothing in the app reminds you.** The compliance calendar has no task for this request. Its tasks are the LIQ-1295, weekly CCRS, CCTV retention, scale calibration, badge and visitor log, and DOR excise items (`src/lib/compliance/compliance-calendar-core.ts` L86–136). This is finding **F-04-19** and gap **G-18**. Until it is built, **form 8.4 is the reminder.** Keep it at the front of the receiving binder. The admin also puts a **recurring calendar reminder on the 10th** in their own calendar (phone or email), since the app has none yet.

### 4.27 Step A: file the request with the WSLCB

The app's own instructions are under **Step 1 — Request the data from the WSLCB** on the CCRS page: *"A Public Records Act request is free, done online, and delivered electronically as raw CSV files."* (`ccrs/page.tsx` L211–214). Follow them with the corrections marked below.

**Get there.** Go to **Product Intake → CCRS Benchmarks → Manage datasets**. Or go to **Product Discovery → Request & upload data** (`discovery/page.tsx` L222–224). Or type `/admin/discovery/ccrs`. The page is titled **CCRS Benchmarks**, subtitle *"Request WA Public Records → upload the raw CCRS files → own the statewide benchmarks."* (L125–126).

**The steps:**

1. **Open the WSLCB Public Records Center:** `https://lcbwa.govqa.us/WEBAPP/_rs/` (the link on the page, L29, L222–227).
   - **First time only:** *"Create a free account (name + email) so they can deliver the files to you."* Use an email address the owner reads every day; the delivery link and any WSLCB questions come to it.
   - Write down which email the account uses on form 8.4, so the next person can find the deliveries.
2. **Start a new request.** (If the WSLCB has agreed to a recurring monthly request, see "Standing request" at the end of this section first.) The app says: *"In the description box, paste the request wording from the panel on the right and fill in your date range. Ask for the CCRS (Cannabis Central Reporting System) transactional extracts."* (L231–236).
3. **The wording.** The app's **Copy-paste request wording** panel (L272–276, text at L32–36) says:

   ```text
   Pursuant to the Public Records Act (RCW 42.56), I request an electronic copy of the
   Cannabis Central Reporting System (CCRS) transactional data for all licensees for the period
   [START DATE] through [END DATE]. Specifically, I request the CCRS Sales, Products, Inventory,
   Lab Results, and Strain data extracts in delimited (CSV) format. Please deliver electronically
   via the records portal. Thank you.
   ```

   > **This is the owner's wording (D32).** The owner uses this built-in text: *"I use the built in text provided in the ccrs benchmark page."* It is the wording that produced the April and May 2026 deliveries, so **use it word for word.** The only thing to change today is the two dates:
   > 1. **[START DATE]** = the 1st of the first month you want; **[END DATE]** = the last day of the last month you want. For last month only, for example: `October 1, 2026` through `October 31, 2026`.
   > 2. **Several months in one request is fine.** The owner confirmed that *"each month is sent as its own zip file"* (D32). For example, a catch-up request for August 1 through October 31 comes back as three zips. Each is dropped **on its own** (§4.31).
   > 3. **Do not add or remove tables.** The program's earlier caution (F-04-18) noted the text names five extracts, while the transformer reads nine tables (`ccrs-extract/run.ts` L68–80). The owner's deliveries using this text were the full extract (49 and 64 nested table zips, `ROADMAP_BACKOFFICE_FIXES.md` L208–212), so the text works. If a delivery ever comes back **without** sales tables, the drop says *"The zip produced no sales rollups…"* (`discovery/actions.ts` L831–836). Reply on the portal with the tracking number and ask for the full monthly extract including SaleHeader and SalesDetail (§6).
   >
   > **Coming (gap G-18, approved by the owner):** a **month drop-down** on this panel that picks one month or several and fills the dates into the text, so it can be copied and sent **without editing**. Until then, type the dates.

4. **Delivery.** *"Choose electronic delivery (the default). CCRS extracts are large flat files — you'll receive them as CSVs, often zipped, via a download link."* (L238–243). In practice it is one zip of roughly 0.7–1 GB (April 2026 ~713 MB, May 2026 ~990 MB; `ROADMAP_BACKOFFICE_FIXES.md` L207–209).
5. **Submit.** *"You'll get a confirmation with a tracking number. The WSLCB acknowledges within 5 business days and provides the records or a reasonable time estimate."* (L245–248). Go straight to §4.28.

**Other ways to reach the WSLCB records office.** The page lists (L261–268):
- Email: `lcbpublicrecords@lcb.wa.gov`
- Phone: **(360) 664-1769**. ⚠ **This number is out of date.** The WSLCB public records page lists **(360) 664-1753** (finding F-04-13). Call 664-1753.
- Fax: (360) 704-4940
- Mail: PO Box 43080, Olympia, WA 98504-3080

The WSLCB also publishes a paper request form, **LIQ 826**, for mail, fax or email requests. The portal is faster and keeps the history in one place, so use the portal.

**Standing request (D32).** The owner wants a standing monthly request. The legal position, from Washington's model rules: *"An agency must only provide access to public records in existence at the time of the request. An agency is not obligated to supplement responses… A requestor must make a new request to obtain subsequently created public records."* (WAC 44-14-04004(4)). So the WSLCB **may** decline a request for future months. They are not required to accept one. The procedure:
1. **Ask once.** The next time you file, add one line in the portal message or email `lcbpublicrecords@lcb.wa.gov`: *"Would the Public Records office accept a standing request for this same CCRS extract each month, for the previous calendar month?"* Write the answer and the date on form 8.4.
2. **If they say yes:** on the 10th, the admin **checks that last month's request is open or delivered** (form 8.4 part B) instead of filing a new one. Keep the reminder; the 10th is still the check date.
3. **If they say no, or do not answer:** file a new request every 10th, as above. With the month drop-down (G-18) this takes about two minutes.

### 4.28 Step B: track the request until the files arrive

1. **Log it the same day.** On form 8.4 write:
   - the month requested;
   - the date filed;
   - the **tracking number**;
   - the portal account email;
   - the exact wording used (or "same as last month").
2. **Expect the acknowledgment within 5 business days** (L245–248). It either delivers the records or gives a time estimate. Write the estimate on form 8.4.
3. **Answer WSLCB questions the same day.** The records office may ask you to clarify, or to confirm the scope. If a question goes unanswered, the request can be closed. Reply through the portal so the answer stays on the record.
4. **Check weekly** until delivery. If the estimate date passes with no delivery, call (360) 664-1753 or email `lcbpublicrecords@lcb.wa.gov` with the tracking number.
5. **The app does not track this.** The CCRS page has no field for the tracking number on a monthly zip. The saved dataset's note is set automatically to *"Monthly zip: <file name>"* (`discovery/actions.ts` L857–862). **Form 8.4 is the only record** of the request until gap G-18 is built.

### 4.29 Step C: download and store the zip, untouched

1. **Download from the delivery link** to the computer you will drop it from. A multi-month request arrives as **one zip per month** (D32). Download each one. Use a desktop or laptop, not a phone or tablet (§4.31).
2. **Do not unzip it. Do not rename the files inside it. Do not re-zip it.** The transformer wants *"the ONE big zip from the WSLCB delivery"* exactly as delivered, *"nested zips and all"* (`ccrs/page.tsx` L289; `CcrsZipUploader.tsx` L209–214).
   > **The app's Step 1, item 5 is out of date (finding F-04-14).** It says *"When the files arrive, unzip them and upload them in Step 2 below. File names usually look like Sale_*.csv, Product_*.csv…"* (L250–256). That described an older path. The real delivery is one outer zip holding per-table zips named like `<Table>_<n>.zip`; big tables are split into chunks of at most 1,000,000 rows (`ccrs-extract/zip.ts` L1–20). **Do not unzip.** Go to §4.31.
3. **Keep a copy.** Save the original zip to the owner's chosen backup location (an external drive or the owner's cloud storage). Name the folder by month, for example `CCRS PRR 2026-10`, one folder per month. Keep the backup copy **on the same 18-month schedule** as the datasets (§4.34, D33), so the raw data does not outlive the retention rule. The back office **does not keep the raw file**. It is crunched in the browser and only the small rollups are saved (`ccrs/page.tsx` L306–308). If a month ever has to be re-done (§4.34), you need the original.
4. **Write it on form 8.4:** date received, file name, file size.
5. **The file is large and contains every licensee's data.** Keep it on Greenway equipment only. Do not email it or put it in a shared chat. The legal limit in §4.25 applies to the raw file too.

### 4.30 Step D: update the competitor roster first

The zip is read against Greenway's **Competitor Roster**: the list of license numbers the benchmarks track. The page explains: *"Every license on this roster gets tracked when you upload a monthly CCRS zip. That is how the benchmarks know which sales belong to which store."* (`discovery/competitors/page.tsx` L131–135).

**Why do this first?** The roster is read **at the moment you drop the zip**. The CCRS page says *"Tracking N licensees this run."* (`ccrs/page.tsx` L296–304). A store added after the drop is not in that month's competitor numbers until the zip is dropped again.

1. On the CCRS page, under **Step 2 — Drop the monthly zip**, click the **N licensees** link. Or open `/admin/discovery/competitors`. The page is **Competitor Roster**: *"The list of licenses the CCRS benchmarks track. Add a store or a producer/processor yourself - no code changes needed."* (L86–87).
2. **Did a store open, close or change hands nearby this month?**
   - **To add one:** fill **Add a licensee**:
     - **License number**: *"6 digits (10 for a lab). Leading zeros matter - type it exactly."*
     - **Business / store name**
     - **What are they?** (**Retailer**, **Producer / Processor** or **Unclassified**)
     - **Area**, **City**, **County**, **Note**
     - Press **Add to roster** (L186–284).
   - **To stop tracking one:** use **Turn off** on its row. *"Turning a store off stops tracking it going forward but keeps its history. Nothing here is ever permanently deleted."* (L148–151).
3. **Classify every entry.** *"The state's CCRS files do not say which is which - there is no license-type column in the data - so this is the one thing the system genuinely needs you to tell it. Anything left Unclassified is still listed and counted, but stays out of both comparisons until you classify it."* (L143–147).
   - A **Retailer** is compared on shelf prices.
   - A **Producer / Processor** is used for supply-side analysis and *"deliberately kept out of retail price averages so they cannot skew them"* (L136–141).
4. **Greenway itself** is on the roster as "self" (license **413541**). The page falls back to 413541 if no self entry exists (`ccrs/page.tsx` L107). Greenway is passed separately so it is never counted as a competitor.

### 4.31 Step E: drop the zip on the CCRS Benchmarks page

**Before you start:**
- **Computer:** a desktop or laptop with a current **Chrome or Edge** browser. The transformer runs **inside your browser** and needs a browser from 2023 or later (`ccrs-extract/zip.ts` L13–14). The raw file cannot be uploaded to the server because the hosting limit is about 4.5 MB per request (L8–9).
- **Time:** plan for a long, uninterrupted session. The screen says *"Takes a few minutes for a full month."* (`CcrsZipUploader.tsx` L214). The program's records measured a real month at **about 1.5 hours** before the transformer was moved into a background worker (`ROADMAP_BACKOFFICE_FIXES.md` L558, L627). The current time has not been re-measured (finding F-04-17). **Plan for up to 1.5 hours,** and write the real time on form 8.4 so the SOP can be corrected.
- **Power and sleep:** plug the laptop in. Turn off sleep and screen lock for the session, or keep moving the mouse. **If the computer sleeps or the tab closes, the crunch stops and nothing is saved** (L240).
- **Login:** owner, admin or manager (`inventory.manage`, `ccrs/page.tsx` L59).
- **Discovery must be on.** If the page says *"Product Discovery is currently turned off. An owner/admin can turn it back on below."*, an owner or admin presses **Turn Discovery on** (L82–95). That action needs `settings.manage` and is audited as `discovery.toggle` (`discovery/actions.ts` L99–112).

**The steps:**

1. Open the CCRS page (§4.27) and scroll to **Step 2 — Drop the monthly zip**. It says: *"Drag the ONE big zip from the WSLCB delivery straight in. Everything else — unzipping, parsing, statewide benchmarks, competitor stats, market signals — happens automatically."* (L287–290).
2. Check the line under the drop box: **Tracking N licensees this run.** N should match the roster (§4.30).
3. **Drag the zip onto the box** that says **Drag & drop the monthly CCRS zip here**. Or click the box and choose the file. It accepts `.zip` only (`CcrsZipUploader.tsx` L198, L209).
4. **Watch the progress.** The box shows, in order (L222–240):
   - **Reading zip…**
   - **Crunching <file name>**, with a counter such as **12/64 table files · 48,000,000 rows scanned**
   - **Saving rollups…**
   - Throughout: *"Keep this tab open — closing it stops the crunch (nothing partial is saved)."*

   **Do not close the tab, refresh, navigate away or let the computer sleep.** You may use other programs, but leave this tab alone.
5. **The finish message** reads: *"Saved N benchmark rows, N competitor profiles and N market signals for <start> → <end>."* followed by *"Drop next month's zip here whenever it arrives."* (L146, L249).
   - Write the three numbers and the dates on form 8.4.
   - **Check the dates.** They should be the month you asked for. The period is taken from the month that most sales in the file belong to (`discovery/actions.ts` L838–841; `ccrs-extract/aggregate.ts` L2350–2371).
6. **If it fails,** the box shows the reason and *"Nothing was saved. Fix the file (it should be the original monthly delivery zip) and drop it again."* (L258–259). See §5 for each reason. **A failed drop never removes an earlier good month** (`discovery/actions.ts` L847–852).

**One month at a time (D32).** The owner: *"each month is sent as its own zip file. So I can only upload one months zip file at a time."* The drop box takes one `.zip` per run (`CcrsZipUploader.tsx` L198, L209). For a catch-up of several months:
1. Drop the **oldest** month first and wait for its finish message.
2. Check its card (§4.32), then drop the next month.
3. Each zip becomes its own card, **CCRS monthly · YYYY-MM**, named from the month most of its sales fall in (`aggregate.ts` L2347–2368; `discovery/actions.ts` L842–845).

Oldest-first is my recommendation, so the history table fills in order. The app lines months up by period either way (`market-rollups.ts` L933–945). If you drop the same month twice, the second run **replaces** the first (§4.34).

**What the transformer reads and skips.** It reads the tables in a fixed order: Licensee, Strains, ManifestHeader, TransportedItems, Product, Inventory, LabResult, SaleHeader, SalesDetail (`run.ts` L68–80). It deliberately skips grower and lab-side tables: Areas, Contacts, Harvest, Integrator, InventoryAdjustment, InventoryPlantTransfer, Plant and PlantDestructions (`parse.ts` L173–182). You do not need to remove anything from the zip.

**What gets saved.** One dataset, labelled **CCRS monthly · YYYY-MM** (`discovery/actions.ts` L842–845), with its statewide benchmarks, competitor profiles and market signals already computed. The action writes an audit row `discovery.ccrs.monthly_zip` with the file name, period, totals and any replaced dataset ids. A failure writes `discovery.ccrs.monthly_zip.error` (L875–903).

### 4.32 Step F: check the dataset that was saved

Scroll to **Step 3 — Compute benchmarks & generate leads** on the same page (L362–430). The new month is a card. Check it against this list:

| On the card | It should say | If not |
|---|---|---|
| Name | **CCRS monthly · YYYY-MM**, the month you requested | A wrong month means the WSLCB sent a different period. Check the request on form 8.4 |
| Badge | **Ready** (green) | **Error** with red *"Error: …"* text: see §5. **Uploading** that never changes: the drop was interrupted. Delete the card (§4.34) and drop again |
| Dates line | *"<start> → <end> · Uploaded <date> · Monthly zip: <file name> · benchmarks computed <date>"* | *"benchmarks not computed yet"* on a monthly card means it did not finish |
| Chips | **Sales** with a large number. **Products**, **Inventory** and **Strains** also filled. **Lab** may be 0 | **Sales 0**: the zip had no sales tables (§4.27, F-04-18) |
| Only one card for the month | Yes. Dropping a month again **replaces** the older card after the new one succeeds (`discovery/actions.ts` L847–874) | Two cards for one month: tell the owner |

**Read the numbers with the "delta" warning in mind.** A monthly extract only contains what was **touched that month**. For example, inventory lots that moved that month, not every lot in the state. So some category breakdowns are only partly attributed (`ROADMAP_BACKOFFICE_FIXES.md` L262–268). The benchmark pages show how many transactions back each number (**n**). Trust numbers with a large n.

**Write the result on form 8.4** and initial it. The month is done.

### 4.33 Step G: read and use the benchmarks

**The three buttons on the dataset card: do NOT use them on a monthly card.** The card shows **Compute benchmarks**, **Generate vendor leads** and **Enrich KB** (L404–421). They belong to the older per-file upload path. **The owner adopted the professional fix (D34): show only the buttons that work for each kind of dataset.** On monthly cards these three will be hidden (gap G-20). Until then:

| Button | What happens on a **CCRS monthly** card |
|---|---|
| **Compute benchmarks** | Refused, safely: *"This dataset came from the monthly zip transformer — its benchmarks are already computed. Re-drop the zip to recompute."* (`discovery/actions.ts` L598–609). Nothing is lost. |
| **Generate vendor leads** | Enabled, but it reads a table the monthly zip never fills, so it creates no leads (`benchmarks.ts` L410–432, L372). Finding **F-04-15**. Use **Draft vendor leads from these suppliers** on the Leads page instead (below). |
| **Enrich KB** | Same problem. It copies brand and product facts into the knowledge base from the older per-file products table (`enrich-from-discovery.ts` L134; filled only by the per-file upload, `ingest.ts` L148), so a monthly card adds nothing (F-04-15). The per-file upload already runs it by itself (`discovery/actions.ts` L549–583). |

**Statewide view: CCRS Benchmarks.**
- Open **Product Intake → CCRS Benchmarks**. Title **Statewide Benchmarks**, subtitle *"Statewide prices, $/gram, brand & strain premiums, velocity and month-over-month trends — from the monthly CCRS drop."* (`discovery/benchmarks/page.tsx` L214–215).
- Pick the month in the dataset selector. The help panel **Reading these benchmarks** (L231–244) says:
  - *"Wholesale price = what stores PAY vendors (your buying benchmark). Retail price = shelf price shoppers pay."*
  - *"Median is the typical price; p25/p75 show the normal low-to-high band. 'n' is how many transactions back the number."*
  - *"$/gram normalizes across pack sizes so types are comparable."*
  - *"Each monthly drop keeps its own rollups — the History table lines them up month over month."*
- **The AI analyst panel** on the page answers free-text questions about that month. Treat its answers as advice; check the number it cites on the page before acting.

**Local view: Reports → Benchmarks.**
- Open **Reports**, then the **Benchmarks** tab (`ReportTabs.tsx` L19). The intro is **Local competitor & area benchmarks**: *"Know exactly how you stack up against every licensed store in Port Orchard, Bremerton, Silverdale, the Key Peninsula/Gig Harbor, and Tacoma — what they sell products for, what they pay vendors, and who they source from."* (`reports/benchmarks/page.tsx` L256–265).
- For a monthly month, the page shows the dataset switcher, an AI analyst panel, the **Local benchmarks** section (*"Your neighbourhood, <month>. Start with the headline, pick a lens, then click a row for the detail behind it."*, `LocalCommandCenter.tsx` L1091–1093), and the **Verified competitor roster** (`reports/benchmarks/page.tsx` L117–135).
- Readonly logins can see this report, so the owner can share the view with an accountant or advisor **inside Greenway**. The legal limit still applies (§4.25).

**Buying view: Product Discovery → Market movers.**
- Open **Product Intake → Product Discovery**. The **Market movers** section says: *"Lead ideas straight from the latest monthly CCRS drop — the state's best-selling products and what your tracked competitors moved most. 'Price to beat' is the real 25th-percentile unit price: sell at or below it and you undercut ~75% of the observed market."* (`MarketMoversSection.tsx` L172–173). It always uses the **latest** month.
- **Draft vendor leads from these suppliers** turns the suppliers several competitors buy from into **draft** vendor leads. Re-pressing never duplicates; it says how many were new and how many were *"already in your pipeline — skipped"* (`DraftSupplierOutreachButton.tsx` L29–42). **Drafts only. Nobody is contacted and nothing is ordered.** Working those leads is SOP-09.

**How the benchmarks feed buying decisions** (SOP-09 covers the full buying procedure):
1. Before a vendor meeting, look up the product type's **wholesale median and p25** on Statewide Benchmarks. A quote above the p75 is high for the state.
2. Before pricing a new product (§4.22), look at the **retail median and $/gram** for its type, and at the local stores in Reports → Benchmarks.
3. Use **Market movers** to find what sells well that Greenway does not carry.
4. **Never** quote a competitor's figures to a vendor or customer, or publish them (§4.25).

### 4.34 Re-doing a month, removing a month, turning it off

**Re-doing a month.** Drop the same month's original zip again (§4.31). When the new run succeeds, it **replaces** the older card for that month: *"re-uploading a month REPLACES the previous upload"*, following the owner's rule *"the table should replace a duplicate with a newer uploaded version"* (`discovery/actions.ts` L847–874). If the new run fails, the old month stays. Re-drop when:
- the roster changed (§4.30) and you want the new store in that month; or
- the WSLCB sends a corrected file.

**Removing a month: the 18-month retention rule (D33).** The owner set the rule: *"delete after 18 months."* 18 months always keeps the last full year plus six months. Every recent month can be compared with the same month last year, which is what seasonal buying needs. Until the automatic purge (gap G-20) is built:
1. **When:** on the 10th, after filing (§4.26), the admin looks at the cards in **Step 3**.
2. **What is due:** a card whose month **ended more than 18 months ago**. Count from the **end of the data month**, not the upload date. Example: on 2026-11-10, **CCRS monthly · 2025-04** (ended 2025-04-30) is past 18 months (2026-10-31) and is due. **2025-05** is not due until the 2026-12 check.
3. **Hold:** if the owner wants a month kept longer (for example, a special analysis), write **HOLD** and the reason on form 8.4. Held months are not removed.
4. **Approve:** the admin tells the owner which months are due. The owner approves by initialling form 8.4. Deleting has no "are you sure?" today (F-04-16), so the person pressing must **read the card name aloud and compare it with form 8.4** before pressing the red **Delete**. Deletion removes the month **and all its benchmarks at once** (`ccrs/page.tsx` L422–425; `discovery/actions.ts` L770–788; cascade per `ingest.ts` L81). It writes an audit row `discovery.ccrs.delete`.
5. **The raw zip too:** delete that month's backup folder (§4.29) the same day, and note it on form 8.4.
6. **What deleting changes:** the month leaves the History table and the month-over-month trend, and it no longer counts in supplier "first appearance" checks (`supplier-history-core.ts` L7–28). That is why the cut-off is a fixed rule, not an ad-hoc click.

**Other deletes** (an **Error** card or a mistaken upload) follow the same read-aloud check, owner approval only.

**This rule covers only the statewide benchmark datasets.** Greenway's **own** receiving records (manifests, lots, the truck-day sheet, refusal logs) are business records kept **five years** under WAC 314-55-087(1). They are never part of the 18-month purge.

**Coming (gap G-20, approved under D33/D34):**
- A typed "are you sure?" that names the month.
- An automatic monthly purge at 18 months, with a 30-day notice on the page, a **hold** flag and an audit row.
- The month-level headline numbers optionally kept longer for long-run trends (Q-04-8).

**The older per-file upload.** Below Step 2 is **Advanced — upload individual CSV files**: *"The older per-file path… Use the zip drop above for the monthly extract."* (L321–323). **Do not use it for the monthly delivery.** It exists for targeted uploads and needs a manual **Compute benchmarks** afterwards. Its flash message *"Uploaded and ingested N rows… Now click Compute benchmarks"* (L170–175) applies only to that path.

**Turning the whole feature off.** The CCRS benchmarks are part of **Product Discovery**. The legal note says the feature *"is fully removable"* (L280), and every Discovery action checks the switch first (`discovery/actions.ts` L84–94).
- **Turning it on** is a button on the screen (**Turn Discovery on**).
- **There is no "Turn Discovery off" button anywhere in the app.** The only toggle form sends "on" (`discovery/page.tsx` L85–87; `ccrs/page.tsx` L91–93; `discovery/import/page.tsx` L59–61). Finding **F-04-20**.
- If the owner ever needs to switch it off (for example, on WSLCB advice), it currently takes a developer.

---

## 5. Messages: "If you see this message"

### 5.1 Receiving list (import errors)

These appear in red at the top of **Receiving** after a manual import (`intake/page.tsx` L228–257).

| Message | Cause | Do this |
|---|---|---|
| "Paste the vendor JSON before importing." | The JSON box was empty | Paste the JSON, press again |
| "Paste the Transfer Data Link before importing." | The link box was empty | Paste the link |
| "Couldn't fetch that link — it may have expired or be unreachable. Paste the JSON directly instead." | The link expired or the vendor's site is down | Use the JSON from the email; or ask the vendor for a fresh link |
| "That text isn't valid JSON." | Part of the text was missed when copying | Copy the whole JSON block again |
| "No line items were found in that file." | The file has no products | Ask the vendor for the full manifest |
| "Paste the CCRS manifest.csv before importing." | The CSV box was empty | Paste the full file contents |
| "That text isn't a valid CCRS manifest.csv (no item header row found)." | Not a CCRS manifest CSV, or only part of it | Paste the whole `manifest_*.csv` |
| "Choose a PDF manifest file before uploading." | No file chosen | Choose the PDF |
| "That file isn't a PDF. Upload the manifest PDF the vendor emailed." | Wrong file type | Choose the .pdf |
| "That PDF has no readable text (it looks like a scanned image). Paste the JSON/CSV manifest instead." | A scan, not a text PDF | Ask the vendor for the JSON, link or CSV |
| "Couldn't read a WA LCB shipping document from that PDF (no Manifest ID / item table found)." | Not the WA LCB Internal Shipping Document | Use another import tool |
| "Something went wrong staging the manifest." | The save failed | Try once more; then tell the owner with the time and manifest # |
| "The KB backfill couldn't run — check the server logs." | Maintenance tool failed | Owner or developer |
| "The re-run couldn't read your data — check the server logs." | Maintenance tool failed | Owner or developer |
| "🚨 N in-transit manifest(s) past ETA — follow up with the transporter." | A truck is late (L359–363) | §4.3 step 3 |
| "Duplicate manifest X from V is already in intake … not staged again." | The same manifest # and vendor is already live (`intake-store.ts` L639–665) | Use the existing row |

### 5.1a Needs attention, the mailbox check and Find an email (Phase 3.2a)

These appear in green or red at the top of **Receiving** after a mailbox button, and in the panel's health line (`intake/page.tsx` L420–432; `InboundAttentionPanel.tsx`).

| Message | Cause | Do this |
|---|---|---|
| "Every email in the mailbox is on the table (N checked)." | Nothing was missed | Nothing |
| "Pulled in N email(s) the system had missed (N made a manifest); N were already on the table." | The instant delivery had missed some; they are on the table now | Check the new rows; any that did not make a manifest are on the list |
| "N more will be pulled in by the next check (press again to do it now)." | More than 5 were missing | Press **Check the mailbox now** again |
| "N arrived in the last 15 minutes and are still being received." | Very new mail | Wait a few minutes |
| "N emails sent to your other addresses (not vendor_intake@) were skipped." (Phase 3.5) | Mail in the vendor_intake@ mailbox that was sent to another store address (alias, group or forward) | Nothing. If a vendor's manifest was in it, ask the vendor to send to vendor_intake@greenwaymarijuana.com |
| Note on a row: "not read: sent to …, not vendor_intake@ (Receiving only reads mail sent to vendor_intake@)" (Phase 3.5) | Try again on an old row that came from another address; the row is closed as ignored | Nothing |
| "No source to read: set RESEND_API_KEY or the GMAIL_WIF_* sign-in for the vendor_intake@ mailbox." | Neither mailbox sign-in is set up | Owner or developer (§6) |
| "Someone else is fetching this email right now (or it just changed). Reload the page." | Two people pressed at once | Reload; look at the row again |
| "This email is being fetched right now. Wait a few minutes and look again." | A fetch started under 6 minutes ago | Wait, then reload |
| "This row does not record where the email came from (it arrived before the mailbox check existed). Use Find an email …" | An old row | §4.4c Find an email |
| "Choose why this email is resolved." / "Say why in a few words when the reason is Other." | Resolved without a reason or note | Choose a reason; write the note |
| "Type part of the sender, the subject or the manifest number." | Find with fewer than 2 letters | Type more |
| "Apply database update 0320 (supabase/migrations/0320_inbound_email_reconcile.sql) to turn on the mailbox check, Try again and Resolved." | The database update is not applied yet | Owner (`docs/MIGRATIONS_TO_RUN.md`) |
| Health line "The mailbox check has not run yet …" | First deploy, or the cron is new | Press **Check the mailbox now** |
| Health line "The 15-minute mailbox check last ran … It should run every 15 minutes: check the cron in Vercel." | The cron stopped | Owner or developer; meanwhile press **Check the mailbox now** each morning |
| Health line "The mailbox check is failing (since …): …" | The mailbox could not be read (sign-in, Google or Resend down) | Owner or developer; an alert is sent after an hour |
| Health line "… Gmail sign-in is not set up, so only Resend's copy is compared." | Gmail sign-in missing | Owner: set it up so the check reads the mailbox itself |

### 5.2 Manifest review screen

| Message | Cause | Do this |
|---|---|---|
| "Manifest staged as a draft. Review the lines below, then accept to activate the lots." | A fresh import | Normal (§4.6) |
| "…that file carries no prices or COAs … Fill in cost and COA before accepting." | CSV or PDF import | §4.5 (no field exists; F-04-10) |
| "Duplicate row. Another row in Receiving has the same manifest # and vendor…" | The same email delivered twice | §4.7 |
| "Not saved: enter the vendor's id exactly as on their manifest (1-100 characters, no commas or quotes)." | Bad vendor id | §4.14 |
| "Please explain the 'Other' reject reason." | **Other** with no text | Type the reason |
| **Accept refused — quarterly sample cap.** "…No lots were activated and no sample event was recorded…" | Over 120 sample units this quarter with hard block on | §4.13 |
| **Note required.** "This intake is partial … add the note next to the Finalize button and finalize again." | A refused line and an empty note | §4.17 step 3 |
| "Something went wrong with that action." | Any other failure. The screen does not say which (F-04-7) | Check: a reject reason was picked; the whole-manifest reason was picked; you are logged in. Try once. Then tell the owner with the manifest # and time |
| Red banner **"N line(s) from the vendor's manifest did not save, so they are not on this screen."** + the line(s) named | A line failed to save at staging (Phase 3.2b; F-04-11) | §4.6: tell the manager; the missing lines go back with the driver, or refuse the whole delivery |
| Orange **Not finalized.** *"Type the total printed on the vendor's invoice …"* or *"The invoice total is not the same as the lines you are taking in …"* | The total is empty, or it differs and the box is not ticked | §4.17 step 3; no line was changed |
| Orange **Not finalized.** *"Some lines did not save at staging. Nothing was changed. Tick “The missing lines go back with the driver” …"* | Finalize without the tick | §4.17 step 2; nothing changed |
| "The delivery's timeline could not be read, so nothing was finalized: …" | The staging-failure check could not read | Reload and finalize again; nothing changed |
| Green / gold / grey result banners | Finalize finished | §4.18 |
| **Count saved.** / **Short count removed.** / **Line refused (counted 0).** + the timeline sentence | Save count on a line (Phase 3.1) | Normal (§4.11) |
| Red **Count not saved.** + the reason (overage, same as the manifest, not a number, no reason, finalized, changed while counting, migration 0319 not applied) | The count was refused; nothing changed | §4.11 "What the screen refuses" |
| "The dock counts could not be read (…). Quantities shown may not include a short count; Finalize will refuse until this reads." (under the lines) | The short-count read failed | Reload. If it stays, tell the owner; do not finalize |
| "The dock counts could not be read, so nothing was finalized: …" | Same, at Finalize | Reload and finalize again; nothing changed |
| "…held in quarantine until the missing paperwork is fixed — see the Issues tab." | A lot failed the go-live check | §4.19 |
| "Vendor bill: not recorded yet — see the reason below." with *"…have no unit cost yet… Key the unit costs, then finalize again."* | A lot with no cost | §4.20: tell the owner; there is no screen to key it (F-04-10) |
| "This manifest has been accepted. Lots are managed from the inventory list." | Already finalized | Corrections are SOP-05 or SOP-15 work |
| **COAs re-read.** *"COA: read N certificates from N lab documents; attached …"* | You pressed **Re-read COAs** | Check every **matched by name — verify** cell; attach the rest by hand (§4.15) |
| **No COA could be read.** *"COA: no certificate could be read from …"* or *"No lab (COA) documents are on file for this delivery."* | The lab PDF is a scan or missing | Ask the vendor for the COAs; attach on the lot page by lab test id once imported (§4.19) |
| **Lab result attached.** *"Attached WA-… ("…")."* | **Attach lab result** worked | None |
| **Lab result not attached.** + the reason | See the refusals in §4.15 | Reload and choose again, or leave it for the lot page |
| Timeline: **Lab results · some lines still need a COA (or a name match to verify)** | The email's COAs did not cover every line, or a match was by name | §4.15 |

### 5.3 CCRS Benchmarks page and the zip drop

| Message | Cause | Do this |
|---|---|---|
| "The database isn't fully set up yet. Apply migration 0079_discovery_ccrs.sql…" | A setup step is missing (`ccrs/page.tsx` L82–89) | Developer |
| "Product Discovery is currently turned off. An owner/admin can turn it back on below." | The kill-switch is off | Owner or admin presses **Turn Discovery on** (§4.31) |
| "Product Discovery is turned off." (red, from the drop) | Turned off during the run (`discovery/actions.ts` L823) | Turn it on, drop again |
| "No CCRS table zips found inside this file. Drop the FULL monthly delivery zip (it contains Licensee/Product/Inventory/SaleHeader/SalesDetail zips)." | A file that was unzipped and re-zipped, the wrong file, or a partial delivery (`run.ts` L113–116) | Drop the **original** download (§4.29). If it is the original, the WSLCB sent the wrong scope (§4.27, F-04-18) |
| "The zip produced no sales rollups. It should be the full monthly CCRS delivery (with SaleHeader and SalesDetail zips inside)." | No sales tables in the delivery (`discovery/actions.ts` L831–836) | Ask the WSLCB for the full extract with SaleHeader and SalesDetail (§4.27) |
| "The rollup payload didn't validate: …" | The browser produced unexpected data (L828) | Try again in a current Chrome or Edge. If it repeats, tell the developer with the message |
| "Could not create the dataset (database not configured)." | Server setup (L864) | Developer |
| "Nothing was saved. Fix the file (it should be the original monthly delivery zip) and drop it again." | Shown under any failure (`CcrsZipUploader.tsx` L258–259) | Read the line above it, then use this table |
| A card with **Error** and "Error: …" | Saving failed part way. Nothing partial is used; only **Ready** months are read (`ROADMAP_BACKOFFICE_FIXES.md` L556–561) | Owner deletes the Error card (§4.34) and drops again |
| "This dataset came from the monthly zip transformer — its benchmarks are already computed. Re-drop the zip to recompute." | **Compute benchmarks** pressed on a monthly card | Nothing to do (§4.33) |
| "Created 0 new vendor lead(s)…" or nothing happens | **Generate vendor leads** on a monthly card (F-04-15) | Use **Draft vendor leads from these suppliers** (§4.33) |
| "Dataset deleted." | **Delete** pressed | If it was a mistake, drop the original zip again |
| "Uploaded and ingested N rows… Now click Compute benchmarks…" | The older per-file path was used | Only for **Advanced** uploads (§4.34) |
| Reports → Benchmarks: "No CCRS dataset uploaded yet…" | No month yet (`reports/benchmarks/page.tsx` L104–112) | Finish §4.27–§4.32 |

---

## 6. Exceptions & escalation

| Situation | What to do | Who to tell |
|---|---|---|
| **The driver's ID or plate does not match the manifest** | Do not unload. Call the manager. If it cannot be resolved, refuse the whole manifest (§4.12, reason **Other (explain)**) | Manager → owner |
| **A seal is broken or the product looks tampered with** | Do not accept the affected lines. Photograph it, write the seal numbers in **Route notes**, refuse at the dock (**Damaged / broke in transit** or **Other (explain)**) | Manager, same day |
| **A short count** | §4.11: recount, then **Count short** with a reason; the rest leaves with the driver (before 0319: refuse the whole line) | Vendor via form 8.3 (CCRS Update to the count) |
| **More product than the manifest** | It cannot be received (Count short refuses a count above the manifest). Refuse the line with **Overage — more than ordered**, or call the manager | Manager |
| **A product arrived with no manifest row** (the email did not stage) | §4.4c: **Check the mailbox now**, then **Find an email** with the vendor name; a row on Needs attention → **Try again**. Still nothing: the vendor has not emailed it; ask them to send it to vendor_intake@ (a manual import, §4.5, is the last resort) | Owner (note on form 8.1) |
| **The review screen says a line did not save at staging** (red banner; or a line on the vendor's paper is not on the screen) | Do not finalize until the manager decides: the missing lines go back with the driver (tick the box at Finalize, §4.17), or refuse the whole delivery (§4.12). Write it on form 8.1 | Manager → owner, same day |
| **A whole delivery arrived with no manifest at all** | Do not accept product with no manifest. Ask the driver for the transfer document; import it (§4.5). If there is none, refuse the delivery | Manager → owner |
| **Refused a line too late** (already finalized and accepted) | The product is now Greenway inventory. **Do not** try to "un-accept" it. Returning accepted product needs a return manifest and is **SOP-15** work | Owner, same day |
| **Accepted a line with a FAILED lab result** | It is held at Finalize and cannot be sold (§4.15). Never set it Active (§4.19). Return or destroy under SOP-15 | Owner |
| **A held lot's Issues row never turns "now clear"** | Chase the vendor for the COA or the corrected manifest. Write each chase on form 8.3 | Owner after 3 business days |
| **"Something went wrong with that action."** twice | Stop. Do not keep pressing. Write the manifest #, what you pressed and the time | Owner or developer |
| **The truck is here but the manifest is still Pending** (manual import) | Normal. Finalize marks it received (§4.1) | No one |
| **The vendor bill was refused for no unit cost** | §4.20 | Owner, same day |
| **New products have no price on the product page after Approve** | Their menu update is probably held. Open **Admin ▸ Menu Imports ▸ Cutover**; under *Still to rebuild* press **Rebuild on the live menu**. An alert also arrives after an hour (D156–D158) | Owner |
| **A sample delivery is over the quarterly cap** | §4.13 | Vendor (button), owner |
| **The monthly records request has had no answer in 5 business days** | Call (360) 664-1753 or email with the tracking number (§4.28) | Owner |
| **The WSLCB delivered the wrong month or only some tables** | Do not drop it. Reply on the portal with the tracking number and ask for the full month (§4.27) | Owner |
| **The zip drop failed** | §5.3. Never unzip "to help" | Owner; developer if it repeats |
| **Someone deleted a month by mistake** | Drop the original zip again (§4.29 keeps a copy for 18 months) | Owner |
| **The WSLCB declines a standing monthly request** | File a new request every 10th (§4.27) | Admin |
| **A first delivery from a new vendor, and nobody can second-count** | Single count is allowed (D31). Write "single count, first delivery, nobody available" on form 8.1 | Manager |
| **Someone wants a copy of the CCRS data or the benchmarks** (vendor, other store, reporter) | The answer is no (§4.25) | Owner |

---

## 7. Controls & compliance (why the rules exist)

| Control | Why | Where it comes from |
|---|---|---|
| **Count every line before Finalize** | Finalize accepts every line not rejected (`intake-store.ts` L1774). The count is the only check a human does | R31 design; owner quote in §1 |
| **Refuse at the dock, never "accept then fix"** | Refused product was never Greenway's, so nothing is filed with CCRS. Accepting and adjusting misstates the weekly InventoryTransfer quantity | `docs/ccrs-rejection-and-returns.md` L15–21; `ccrs-transfer-core.ts` L33–36 |
| **A short line is received at the count, before Finalize, with a reason** | The lot, CCRS InventoryTransfer and the vendor bill all read the received quantity, so they say 18, not 20. Overages are never received. Each count is on the timeline and in the audit log (G-16 BUILT, F-04-1 FIXED, D29) | §4.11; `intake-count-core.ts` L140–203; migration 0319 checks |
| **A line that did not save at staging is seen, and Finalize asks** | A missing line was only in a server log, so a delivery could be finalized short with no record. Now it is a timeline problem event, a banner and a refused Finalize until a manager confirms the lines go back with the driver; the delivery is partial and the timeline says so (F-04-11 FIXED) | §4.6, §4.17; `intake-staging-core.ts`; `intake-store.ts` L968–987, L1744–1756 |
| **Lines with no decision are named** | Finalize accepts every line not rejected (control note F-04-3); the sticky bar and the timeline count the lines nobody marked, so a missed line is seen | §4.17; `finalize-label-core.ts` L128–134 |
| **Only managers process manifests** | Owner rule D30; matches `inventory.manage` | §2 |
| **Second count strongly recommended; expected on a first delivery** | Owner rule D31 | §4.9 |
| **Benchmark months kept 18 months, then removed on the 10th with owner approval** | Owner rule D33; a fixed schedule protects the history | §4.34 |
| **No return manifest for driver-present refusals** | Contingency manifests are discontinued (WSLCB, Nov 2025); the vendor updates or deletes their own manifest | `[id]/page.tsx` L1492–1508 |
| **A reason for every refusal and every short count; a note for every partial finalize (a short count makes it partial)** | The permanent timeline shows why stock did not arrive | `intake-disposition-core.ts` L68–84, L150–168 |
| **The go-live check** (CCRS id, lab result, not FAILED) | WAC 314-55-102: no retail sale without a passing COA | `lot-activation-gate-core.ts` L76–107 |
| **Only set a held lot Active from a "now clear" Issues row, with a reason** | The lot page's Lifecycle status runs the go-live check and writes an audit row since Phase 1.1 (F-04-2 FIXED; G-19 BUILT) | §4.19 |
| **Quarterly sample cap: 120 units per processor** | WAC 314-55-096(1)(f)(ii) | `intake-store.ts` L1321–1350 |
| **Transport details checked against the driver and vehicle** | WAC 314-55-085 transport manifest requirements | `concierge-kb.ts` L142; §4.8 |
| **Vendor inventory ids confirmed** | The weekly InventoryTransfer "from" id must match the vendor exactly | `ccrs-transfer-core.ts` L1–43 |
| **Manager login for every Receiving action** | `inventory.manage` on every action; staff cannot finalize | `intake/actions.ts`; `roles.ts` L107 |
| **Every manifest email has a row** (the 15-minute mailbox check; Needs attention until fixed or Resolved, with a reason and an audit row) | Every manifest comes by email; a missed email means a truck with nothing staged (F-04-4 FIXED, G-17 BUILT) | §4.3, §4.4a–c |
| **Duplicate dismissal is audited and is not a rejection** | One transaction and an audit row; nothing is filed | `intake/actions.ts` L547–584 |
| **Paper record of the count** (form 8.1, 8.2, 8.3) | The app does not record who physically counted | §2 |
| **PRR data for internal buying and pricing only** | RCW 42.56.070(8) commercial-use limit | `ccrs/page.tsx` L278–280; roadmap L19–23 |
| **Monthly request logged on form 8.4** | The app has no reminder and no tracking-number field (F-04-19, G-18) | §4.26, §4.28 |
| **Original zip kept untouched** | The app keeps only rollups; re-doing a month needs the original | §4.29 |
| **A benchmark month is deleted only with owner approval and a read-aloud check** | Delete has no confirmation (F-04-16; typed confirm approved, D34) | §4.34 |
| **Every benchmark action is audited** | `discovery.ccrs.monthly_zip`, `.error`, `discovery.ccrs.delete`, `discovery.toggle` | `discovery/actions.ts` L99–112, L770–788, L875–903 |

---

## 8. Checklists & forms

### 8.1 Truck-day sheet (one per manifest; the record of who counted)

```
GREENWAY — TRUCK-DAY SHEET                         Date: ____/____/______
================================================================================
BEFORE THE TRUCK (manager, from the review screen)
  Manifest # ______________   Vendor ________________________   Lines on screen: ____   Lines on vendor's paper: ____
  Red "did not save" banner? [ ] no  [ ] yes → manager decided: [ ] back with the driver  [ ] whole delivery refused
  Source: [ ] email (In transit)  [ ] manual import (Pending)  [ ] CSV/PDF only — needs COA/cost
  Review flags read?  [ ] yes   Lines with no COA (—): ____   Unmapped category: [ ] none
  PO linked?  [ ] yes  PO # ________   [ ] no PO (sample / walk-in)
  FIRST delivery from this vendor? (Receiving → All → Vendor filter, §4.9)  [ ] yes → 2nd count expected  [ ] no
  ETA ____________   Overdue calls (time · who · answer) ______________________________

ARRIVAL (§4.8)
  Driver name matches manifest?  [ ] yes  [ ] NO → manager      Plate matches? [ ] yes [ ] NO
  Arrived (time) ______   Seal #s / condition __________________________________
  Transport details saved on screen?  [ ] yes

COUNT (§4.9) — one row per manifest line, in screen order
  #  | Product / lot (as on screen)        | Qty on screen | Counted | Condition | ✔ or problem
  1  | ___________________________________ | ______        | ______  | ________  | ____________
  2  | ___________________________________ | ______        | ______  | ________  | ____________
  3  | ___________________________________ | ______        | ______  | ________  | ____________
  4  | ___________________________________ | ______        | ______  | ________  | ____________
  5  | ___________________________________ | ______        | ______  | ________  | ____________
  (continue on the back)

  Lines refused on screen (✕ Reject) ____   → each one also on form 8.2
  Counted by (print + sign): ____________________   Second count (strongly recommended, D31): ________________
  [ ] Single count only — reason (first delivery + nobody available / other): ____________________
  Manager processing this manifest (D30): ____________________

FINALIZE (manager, §4.17)
  Button read: "✓ ____________________________________ & Finalize"
  Accept / reject numbers match this sheet?  [ ] yes
  Partial note written (if any refused)?  [ ] yes   Time pressed: ______
  Result banner: [ ] green  [ ] gold (partial)  [ ] held lots ____  [ ] nothing accepted
  Vendor bill: [ ] recorded  [ ] refused — no unit cost → owner told (time) ______
  Held lot set Active from a "now clear" Issues row (lot · time · manager) __________________
  Email on Needs attention for this delivery (§4.4b) → [ ] n/a  [ ] Try again worked  [ ] Resolved (reason) ______
  Labels printed [ ]   New products onboarded (§4.22) [ ]   Manager sign: ______________
```

### 8.2 Dock refusal log (one line per refused line or whole manifest)

```
Date       | Manifest # | Vendor        | Line / product         | Qty on manifest | Qty here | Reason (as picked on screen)   | Left with driver? | Driver initials | Logged by
2026-11-02 | 0012345678 | Example Farms | Blue Dream 3.5g        | 20              | 18       | Count short: 18 in, 2 refused (Short shipment) | [x] (the 2)  | ____            | J.D.
2026-11-02 | 0012345678 | Example Farms | Gummies 10pk           | 12              | 12 (2 crushed) | Damaged / broke in transit | [x]           | ____            | J.D.
2026-11-05 | 0012349999 | Other Co      | WHOLE MANIFEST         | —               | —        | Wrong product                  | [x]               | ____            | M.L.
```

### 8.3 Vendor follow-up log (CCRS Update / Delete, sample notices, missing COAs)

```
Date opened | Manifest # | Vendor | What we asked for                                   | How (email/phone) | Vendor answer | CCRS confirmation seen (date) | Closed by
2026-11-02  | 0012345678 | ...    | CCRS manifest UPDATE: line 3 qty 20 → 18 (counted short) | email             | ...           | 2026-11-04 (Mon/Wed/Fri run)  | ____
2026-11-02  | 0012345678 | ...    | COA for lot ___ (held in quarantine)                | phone             | ...           | n/a                           | ____
2026-11-05  | 0012349999 | ...    | Sample cap notice sent? [sent / no email / not configured / failed] | button   | ...   | n/a                           | ____
```

### 8.4 Monthly CCRS records request log (the reminder until gap G-18 is built)

```
GREENWAY — MONTHLY CCRS PUBLIC RECORDS REQUEST       Month(s) requested: ____-____ to ____-____
================================================================================
ADMIN FILES ON THE 10TH OF EVERY MONTH (next business day if weekend/holiday).  Data use: internal buying & pricing ONLY
(RCW 42.56.070(8)).  Do NOT share files or benchmarks outside Greenway.

A  FILE (§4.27)      Filed by (admin) ____________   Date ____/____/______
   Standing request? Asked WSLCB on ________  Answer: [ ] yes — check only  [ ] no — file monthly
   Portal: https://lcbwa.govqa.us/WEBAPP/_rs/     Account email: ______________________
   Period asked: ____-____-01 through ____-____-____  (one month, or several — one zip per month)
   Wording: [ ] built-in text from the CCRS Benchmarks page, dates only changed (D32)
   TRACKING #: ______________________

B  TRACK (§4.28)     Acknowledged (date) ________  Estimate / due date ________
   WSLCB questions answered (date · what) ___________________________________________
   Chased (date · phone (360) 664-1753 / email lcbpublicrecords@lcb.wa.gov) _____________

C  RECEIVE (§4.29)   Received (date) ________   Zips (one per month): ________________  Sizes ______
   Backup copy saved (where) _______________________   [ ] NOT unzipped / renamed

D  ROSTER (§4.30)    Roster checked [ ]  Stores added/turned off: ______________________
   "Tracking N licensees this run": N = ____

E  DROP (§4.31)      Dropped by ____________  Computer/browser ________  Start ____  End ____
   Real time taken: ______ (tell the owner — the screen says "a few minutes")
   Finish message: ________ benchmark rows · ________ competitor profiles · ________ signals
   Period on finish message: ____-____-____ → ____-____-____

F  CHECK (§4.32)     Card "CCRS monthly · ____-____"  Badge [ ] Ready   Sales chip ________
   One card only for this month [ ]       Checked by ____________   Date ________
   (several months: drop and check one at a time, oldest first — repeat E/F per month)

G  RETENTION (§4.34, D33 — 18 months from the END of the data month)
   Months now due: ______________________   HOLD (month · reason · owner initials): ____________
   Owner approval (initials) ______   Card name read aloud & matched [ ]   Deleted by ______  Date ______
   Backup zip folder for the same month(s) deleted [ ]
```

### 8.5 Manager Finalize checklist (read before pressing the button)

```
[ ] Every line counted and marked on form 8.1 (by me or a trained employee who signed it)
[ ] Second count done — or the single-count reason written (expected on a FIRST delivery, D31)
[ ] Every short line shows "Accepting N of M" with a reason (§4.11); every broken / wrong / overage line shows "✕ Rejected at dock" with a reason
[ ] Refused product is back on the truck; form 8.2 filled
[ ] Transport details saved; driver + plate checked; seal numbers in Route notes
[ ] Vendor inventory ids: no line still says "needs confirming for CCRS" (or confirmed now)
[ ] PO linked (or there was no PO)
[ ] Sample lines: none over the quarterly cap (or the over-cap lines refused)
[ ] The button's accept / reject numbers match form 8.1; any "not marked one by one" lines found on form 8.1
[ ] No red "did not save" banner, or the manager decided and ticked "The missing lines go back with the driver"
[ ] Partial note written if anything is refused or counted short
[ ] Press ONCE. Read the banner. Write it on form 8.1.
[ ] After: Issues tab, Accounting tab, labels, Product Onboarding — same day
[ ] NEVER set a lot Active from the lot page unless its Issues row says "now clear"
```

---

## 9. Quick reference card

```
┌──────────────────────────── GREENWAY — RECEIVING (TRUCK DAY) ────────────────────────────┐
│ MORNING: Product Intake → Receiving. "Awaiting intake" from yesterday = finish it today.  │
│   Red "📭 … did not make a manifest"? Needs attention → Try again or Resolved (+ reason).  │
│   Email in the mailbox but not on the table? Find an email → Find and pull in.           │
│ TRUCK: check driver + plate against the manifest. Mismatch → don't unload, call manager.  │
│   Save transport details. Seal numbers → Route notes.                                     │
│ COA column: "matched by name — verify" = open the certificate and check it before Final. │
│   No lab result? Re-read COAs, or Choose its certificate → Attach lab result (manager).  │
│ COUNT every line: name · lot · units · condition. Mark form 8.1.                          │
│   2nd count strongly suggested — EXPECTED on a vendor's first delivery. Manager decides.  │
│ GOOD line → touch nothing ("Will accept").                                                │
│ BAD line → ✕ Reject → reason → ✕ Confirm reject → product leaves WITH THE DRIVER.         │
│   SHORT? recount → Count short → type what came → reason → Save. Rest leaves w/ driver. │
│   MORE than the manifest? never received: Reject → Overage. Never "accept then adjust".  │
│ FINALIZE once: read the button numbers vs form 8.1, write the note if partial, press.     │
│   Untouched lines are ACCEPTED. Refuse BEFORE Finalize.                                   │
│ AFTER: Issues tab (held lots) · Accounting (bill refused? tell owner) · labels · onboard. │
│ Refused product: we file NOTHING with CCRS. Vendor does Update/Delete. NO return manifest.│
│ ⚠ Lot page "Lifecycle status" skips the safety check — only from a "now clear" Issues row.│
│                                                                                           │
│ MONTHLY (ADMIN, the 10th): file CCRS records request for LAST month (built-in text) →     │
│   log tracking # on 8.4 → each month = its own zip, DON'T unzip → roster → drop ONE month │
│   at a time on CCRS Benchmarks, keep the tab                                              │
│   open (up to ~1.5 h) → card "CCRS monthly · YYYY-MM" = Ready. Internal use ONLY.         │
│   Don't press Compute / Generate vendor leads / Enrich KB / Delete on a monthly card.     │
│   Records office phone: (360) 664-1753 (the app's 664-1769 is wrong).                     │
│   Months > 18 months old (from month end): remove on the 10th, owner approves, + backup.  │
└───────────────────────────────────────────────────────────────────────────────────────────┘
```

---

## 10. Glossary

| Term | Meaning |
|---|---|
| **Manifest** | The vendor's CCRS transport record for a delivery: what was shipped, by whom, in which vehicle. |
| **Transfer Data Link** | A link in the vendor's order email to the full transfer file (products, prices, COAs). The best import (§4.5). |
| **Staging / staged** | The system has read a manifest and made a draft row with quarantined lots. Nothing is sellable yet. |
| **Quarantine** | Lot status for product that is staged, or accepted but held by the go-live check. Not sellable. |
| **Finalize** | The one button that receives, accepts, activates, refuses and books a delivery (§4.17). |
| **Will accept** | The default state of every line. Finalize accepts it unless you press **✕ Reject**. |
| **Rejected at dock / refuse at the dock** | The product left with the driver and was never Greenway's. Nothing is filed with CCRS. |
| **Partially Accepted** | Some lines accepted, others refused or held. |
| **Go-live check** | The activation gate: a CCRS identifier, a lab result on record, and not FAILED (`lot-activation-gate-core.ts`). |
| **Held lot** | An accepted lot that failed the go-live check. It shows on the Issues tab. |
| **Vendor inventory id** | The vendor's CCRS InventoryExternalIdentifier. It must match exactly on the weekly InventoryTransfer file. |
| **InventoryTransfer** | The weekly CCRS file in which the receiver reports accepted inbound lots (SOP-16). |
| **CCRS manifest Update / Delete** | What the **vendor** submits to fix or remove a line Greenway refused. |
| **Contingency manifest** | A discontinued WSLCB process (Nov 2025). Never used for refusals. |
| **Sample cap** | No more than 120 trade sample units per processor per quarter (WAC 314-55-096). |
| **Product Onboarding / draft product** | A new product made from a delivery, waiting for a manager to approve it with a price. |
| **COA** | Certificate of analysis: the lab's test report for a lot. |
| **PRR / Public Records Request** | A request under RCW 42.56 for government records. Here: the monthly CCRS extract. |
| **CCRS extract / monthly zip** | The WSLCB's statewide CCRS data for one month: one outer zip of per-table zips, UTF-16 tab-delimited. |
| **Transformer** | The back-office code that reads the zip **in your browser** and saves only rollups (`ccrs-extract/`). |
| **Rollups / benchmarks** | Summary numbers (medians, p25/p75, $/gram, velocity) per category, brand, strain and store. |
| **Competitor Roster** | The list of license numbers the benchmarks track, classified Retailer / Producer / Processor / Unclassified. |
| **p25 / median / p75 / n** | The low end of the normal band / the typical value / the high end / how many transactions back it. |
| **Delta** | A monthly extract only holds records touched that month, not the whole state master. |
| **Discovery (kill-switch)** | The Product Discovery feature switch. When off, all Discovery and CCRS benchmark actions stop. |

---

## Appendix A: Source map (verified at `main@5299660b`)

| SOP section | Code / document (read for this SOP) |
|---|---|
| 1 purpose | `docs/sop-program/00-OWNER-REQUEST-VERBATIM.md` L7, L81, L94; `docs/ccrs-rejection-and-returns.md` L13–21; `ManifestLotDisposition.tsx` L233–236; `docs/ROADMAP_BACKOFFICE_FIXES.md` L276–300; `docs/INTAKE_PIPELINE_ROADMAP_DECISIONS.md` L157 |
| 2 roles | `src/app/admin/inventory/intake/actions.ts` (all actions `inventory.manage`); `intake/page.tsx` L99; `src/lib/auth/roles.ts` L100, L107, L150, L249; `drafts/page.tsx` L252; `discovery/ccrs/page.tsx` L59; `discovery/competitors/page.tsx` L66; `discovery/benchmarks/page.tsx` L131; `reports/benchmarks/page.tsx` L81; `discovery/actions.ts` L99 |
| 3 / 4.2 screens | `src/components/admin/admin-nav-data.ts` L71–81; `intake/page.tsx` L264–357, L430–681; `EmailIntakeTable.tsx` L133–294; `receiving-tabs-core.ts` |
| 4.1 pipeline | `src/lib/inventory/manifest-pipeline-core.ts` L28–104, L190–206; `inbound-store.ts` L803–814; `intake-store.ts` L912; `guided-accept-core.ts` L65, L84 |
| 4.3 / 4.4 email | `src/app/api/webhooks/inbound-email/route.ts` L1–81, L135–160 (routing now in `inbound-ingest.ts` `routeAndStage` L63); `inbound-store.ts` L862–884; `intake/page.tsx` L164, L213–220 (commit 7cb4702c removed the old panel) |
| 4.4a step 6 vendor_intake@ only (Phase 3.5) | `inbound-reconcile-core.ts` (reconcileMailbox L709, intakeVerdict L735, gmailIntakeVerdict L758, buildReconcileQuery L772); `gmail-intake-fetch.ts` L104, L146; `inbound-reconcile-store.ts` logNotIntake L255; `inbound-ingest.ts` intakeMailbox L43 |
| 4.3 / 4.4a–c mailbox check, Needs attention (Phase 3.2a) | `inbound-reconcile-core.ts` (planReconcile L232, classifyAttention L338, autoRetryDue L388, retryEligibility L430, RESOLVE_REASONS L449, pickAlertItems L506, healthLine L639, describeRun L858); `inbound-reconcile-store.ts` (sendInboundAlert L171, pullSourceEmail L272, retryInboundEmail L318, resolveInboundEmail L403, runReconcile L463, findAndIngest L597, loadAttention L678); `gmail-intake-fetch.ts` L84, L119; `resend-receiving-fetch.ts`; `inbound-ingest.ts` L63; `api/cron/inbound-reconcile/route.ts`; `vercel.json` (schedule `7-59/15 * * * *`); `intake/actions.ts` L1493–1598; `InboundAttentionPanel.tsx`; `intake/page.tsx` L402–432, L514; `supabase/migrations/0320_inbound_email_reconcile.sql` (rollback `supabase/rollbacks/0320_inbound_email_reconcile.rollback.sql`) |
| 4.5 manual tools | `intake/page.tsx` L228–257, L497–681; `intake/actions.ts` L35–199, L663–675 |
| 4.6 review | `intake/[id]/page.tsx` L476–633, L954–973, L1028–1245; `intake-checklist-core.ts` L102–175 |
| 4.7 duplicates | `manifest-dedupe-core.ts` L24–35, L84, L110–124; `intake-store.ts` L639–665; `intake/actions.ts` L489–507, L547–584; `DismissDuplicateForm.tsx`; `InvoiceNumberCell.tsx` |
| 4.7a one delivery, one row (Phase 3.3) | `coa-bundle-core.ts` L290–396 (QA Results), L398; `pdf-transferlog-core.ts` L186, L208–221; `pdf-growflow-invoice-core.ts` L70–142; `manifest-sibling-core.ts` L83–187; `intake-store.ts` L624–733, L765–770, L817–836, L3074, L3096–3163; `inbound-dedupe-core.ts` L234; `inbound-store.ts` L546, L698, L716, L819–822, L863, L903; `intake-harden-core.ts` L229; `DismissDuplicateForm.tsx`; `supabase/migrations/0321_inbound_sibling_dismiss.sql` L51, L113, L172 (rollback `supabase/rollbacks/0321_inbound_sibling_dismiss.rollback.sql`); build log: `enrichment-identity-core.ts` L89, L107, `enrichment-identity-server.ts` L47–64, L106, L164 |
| 4.7b invoice amount, credits, vendor name (Phase 3.4) | `invoice-adjustments-core.ts` L92, L199, L278, L299; `invoice-adjustments-store.ts` L80, L134, L196, L221, L273, L327, L401; `manifest-sibling-core.ts` L198, L215; `inbound-store.ts` L726, L756, L919, L962; `intake/actions.ts` L1398–1399; `vendor-payables-store.ts` L201; `vendor-bill-service.ts` L423–425; `vendor-payments/actions.ts` L870, L911; `InvoiceCreditForm.tsx`; `EmailIntakeTable.tsx` L168, L251; `DismissibleBanner.tsx` L18, L71; `supabase/migrations/0322_invoice_adjustments.sql` (rollback `supabase/rollbacks/0322_invoice_adjustments.rollback.sql`) |
| 4.8 transport | `[id]/page.tsx` L1308–1459; `intake/actions.ts` L290–319; `GuidedAcceptRibbon.tsx` L128 |
| 4.11 short counts (Phase 3.1) | `intake-count-core.ts` (reasons L50–72, plan L140–203, notes L207–258, Qty cell L261); `intake-store.ts` `setLotDockCount` L1145–1291, `listLotShortCounts` L1299–1320, `restoreShippedQtyOnRefusal` L1107–1131 (used L1017–1027, L1092–1096), finalize L1684–1721, L1808, L1900, L1932; `finalize-label-core.ts` L76, L85, L111; `intake/actions.ts` L623–640; `ManifestLotDisposition.tsx` L71–141; `[id]/page.tsx` L238, L336, L353, L706–719, L1172–1187, L1237, L1249–1253; `manifest-event-labels-core.ts` L79–80; `supabase/migrations/0319_intake_counted_short.sql` (rollback `supabase/rollbacks/0319_intake_counted_short.rollback.sql`) |
| 4.9–4.12 count / refuse | `guided-accept-core.ts` L165–175; `ManifestLotDisposition.tsx` L158–251; `intake-disposition-core.ts` L24–84, L128–193; `intake-store.ts` L983–1097; `[id]/page.tsx` L1492–1575; `intake-parser.ts` L606 |
| 4.13 samples | `intake-store.ts` L1321–1351, L1622–1639; `sample-intake-cap-core.ts` L116, L146–154; `samples/page.tsx` L103–121, L283–286; `intake/actions.ts` L1173–1212; `[id]/page.tsx` L750–794 |
| 4.14 vendor ids | `ccrs-transfer-core.ts` L1–63; `[id]/page.tsx` L501–521, L1130–1164; `intake/actions.ts` L649–656 |
| 4.15 COAs | `lot-activation-gate-core.ts` L76–107; `[id]/page.tsx` L1135+; Phase 3.1a: `coa-bundle-core.ts` (split L120, ids L164, certificate test L205, match L366–442, fold L507, note L537, event L619, page helpers L648–703), `pdf-extract.ts` L272 `readCoaBundleFromBase64`, `inbound-store.ts` L465–640, L657–687, L812–872, `coa-delivery-store.ts` L55–190, `intake/actions.ts` L1371–1474, `[id]/page.tsx` L324–335, L689–724, L1003–1027, L1188–1226, `manifest-event-labels-core.ts` L74–77, `coa-archive.ts` L174–231, `cultivera-wcia-core.ts` L114–120 |
| 4.16 PO | `ManifestPoLinkPanel.tsx`; `intake/actions.ts` L268 |
| 4.6 / 4.17 lines that did not save; undecided lines (Phase 3.2b) | `intake-staging-core.ts` (event L33, note L68, count L78, open failures L92, refusal L108, gate L115, undecided L134); `intake-store.ts` L838, L968–1002 (stage), L1730, L1744–1756, L1998 (finalize); `finalize-label-core.ts` L73–158; `manifest-event-labels-core.ts` L84; `inbound-store.ts` L709–710, L881–882; `intake/actions.ts` L781–782, L981–1005; `[id]/page.tsx` L242, L360, L712–735, L1569–1575 |
| 4.17–4.18 finalize | `intake/actions.ts` L964–1160; `intake-store.ts` L1552–2119 (L1416 default-accept); `finalize-label-core.ts` L87–129; `finalize-banner-core.ts` L60–125; `[id]/page.tsx` L645–802, L1517–1542 |
| 4.19 held lots | `[id]/page.tsx` L419–433, L838–858; `issues-core.ts` L548–572; `inventory/[id]/page.tsx` L130–136, L763, L1497–1512; `inventory/actions.ts` L142–155, L268–303; `inventory/store.ts` L849–864; `scripts/compliance/check-activation-gate.ts` L60–100 |
| 4.20 accounting | `ManifestAccountingPanel.tsx`; `manifest-event-labels-core.ts` L230–243; `vendor-bill-service.ts` L262–287; `INTAKE_PIPELINE_ROADMAP_DECISIONS.md` L34–46 |
| 4.21 labels | `lots/[id]/label/page.tsx` L1–63 |
| 4.22–4.23 onboarding | `drafts/page.tsx` L263, L775, L797–815, L1984–2026; `src/lib/inventory/catalog-drafts.ts` L1218+, L1348–1356; `receiving-classification-core.ts` L178–245; `merge-review-core.ts` L30–50 |
| 4.24 follow-up | `docs/ccrs-rejection-and-returns.md` L158–163, L192–196 |
| 4.25 PRR purpose | `docs/CCRS_DATA_ACCESS.md` L6–23, L58–68; `ROADMAP_BACKOFFICE_FIXES.md` L196–300; `ROADMAP_DISCOVERY_CCRS_BENCHMARKS.md` L19–23; `discovery/ccrs/page.tsx` L278–280, L306–316 |
| 4.26 timeline | `compliance-calendar-core.ts` L86–136 (no PRR task) |
| 4.27–4.29 file / track / store | `discovery/ccrs/page.tsx` L29–36, L125–126, L211–280; WSLCB public records page (2026: portal, (360) 664-1753, form LIQ 826); `ccrs-extract/zip.ts` L1–20 |
| 4.30 roster | `discovery/competitors/page.tsx` L86–151, L186–284; `competitor-roster-core.ts` L69–71; `ccrs/page.tsx` L103–107, L296–304 |
| 4.31 drop | `ccrs/page.tsx` L82–95, L287–319; `CcrsZipUploader.tsx` L113–259; `ccrs-extract/run.ts` L68–80, L113–116; `parse.ts` L173–182; `aggregate.ts` L2350–2371; `discovery/actions.ts` L817–905 |
| 4.32 check | `ccrs/page.tsx` L44–56, L362–430; `market-rollups.ts` L864–906; `ROADMAP_BACKOFFICE_FIXES.md` L262–268 |
| 4.33 use | `discovery/actions.ts` L592–660, L718–765; `benchmarks.ts` L365–432; `ingest.ts` L251; `discovery/benchmarks/page.tsx` L206–250; `reports/benchmarks/page.tsx` L81–135, L254–275; `LocalCommandCenter.tsx` L1091–1093; `ReportTabs.tsx` L19; `MarketMoversSection.tsx` L172–186; `DraftSupplierOutreachButton.tsx` L1–42 |
| 4.34 redo / delete / off | `discovery/actions.ts` L84–112, L770–788, L847–874; `ccrs/page.tsx` L321–360, L422–425; `discovery/page.tsx` L85–87; `discovery/import/page.tsx` L59–61 |
| In-app SOP sheets (stale) | `src/lib/catalog/sop-core.ts` L66–96 (truck-day; stale L79, L81, L83), L125–145 (order; stale L137), L148–170 (receive; stale L158, L162); `intake/page.tsx` HelpPanel L275–287 (stale L279–282) |
| Help / concierge | `src/lib/admin/concierge-kb.ts` `product-intake` L132–148, `ccrs` L349–360; `src/lib/admin/help-content.ts` L1009–1011 |
| Tests (all in `tests/compliance/`) | `fix-p3-3-growflow-intake` (real Canna Processing PDFs in `tests/fixtures/growflow-canna/`; mutation probe `scripts/compliance/mutate-fix-p3-3.py`), `fix-p3-2b-intake-visibility` (mutation probe `scripts/compliance/mutate-fix-p3-2b.py`), `fix-p3-2a-inbound-reconcile` (mutation probe `scripts/compliance/mutate-fix-p3-2a.py`), `fix-p3-1-partial-receive` (mutation probe `scripts/compliance/mutate-fix-p3-1.py`), `fix-p3-1a-coa-bundle`, `fix-p3-1a-coa-archive` (mutation probe `scripts/compliance/mutate-fix-p3-1a.py`), `intake-partial-accept`, `otherwise-taken-receiving`, `r31-manifest-review-walk` (.tsx), `r6-2-inventory-transfer`, `manifest-dedupe`, `r36-inbound-dedupe`, `intake-transport`, `intake-checklist-core`, `r23-finalize-banner`, `sample-intake-cap`, `sample-cap-notice`, `disposition-core`, `ccrs-monthly-rollups`, `intake-roadmap-decisions` |

## Appendix B: Not built yet (interim procedures)

| Need | Today | Interim procedure in this SOP | Gap · finding |
|---|---|---|---|
| Receive part of a line ("18 of 20") — **BUILT** (Phase 3.1) | Built: **Count short** on the line; the lot goes in at the count; the rest is refused | None needed once migration 0319 is applied; before that, refuse the whole short line (§4.11 step 8) | G-16 BUILT · F-04-1 FIXED |
| See emails that failed to stage — **BUILT** (Phase 3.2a) | Built: the 15-minute mailbox check, **Needs attention** with **Try again** / **Resolved**, **Check the mailbox now**, **Find an email**, automatic retries and one alert | None needed once migration 0320 is applied; before that, missed emails are still pulled in, and a failed one is closed with a manual import (§4.5) | G-17 BUILT · F-04-4 FIXED |
| See a manifest line that did not save at staging — **BUILT** (Phase 3.2b) | Built: timeline problem event, red banner, email-row and batch sentence; Finalize refused until **The missing lines go back with the driver** is ticked | None needed (§4.6, §4.17). Superseded interim: *"A line on the paper but not on the screen means: do not finalize; tell the manager, who re-imports it with a manual tool (§4.5) or calls the owner."* | F-04-11 FIXED |
| One row per delivery; dismiss a copy under another number — **BUILT** (Phase 3.3) | Built: GrowFlow QA Results read; Transfer Log number fixed; sibling copies refused at staging or offered **⧉ Dismiss duplicate** | None needed once migration 0321 is applied; before that, a copy under another number cannot be dismissed: leave it and do not finalize it (§4.7a). Superseded: the Re-read result *"read 1 certificate from 1 lab document; attached 0 of 12 lines … 1 certificate(s) could not be read"* | F-04-22, F-04-23 FIXED |
| Read only vendor_intake@ mail — **BUILT** (Phase 3.5) | Built: the mailbox check, Find an email and Try again skip mail sent to any other store address | None needed (§4.4a step 6) | F-04-26 FIXED |
| Invoice credits, invoice amount, vendor name, closable banners — **BUILT** (Phase 3.4) | Built: credits read off the invoice and subtracted from owed and the bill; Invoice amount column; credits added by hand on Vendor payments; re-read reads every document; label vendors repaired | None needed once migration 0322 is applied; before that, a credit cannot be stored: pay the invoice's printed total by hand with **Record a non-ACH payment** or a short ACH amount and note the credit (§4.7b). | F-04-24, F-04-25 FIXED |
| Monthly PRR reminder and tracking | No calendar task; no tracking # field | Form 8.4 (§4.26–§4.28) | G-18 · F-04-19 |
| Activate a now-clear held lot safely — **BUILT** (Phase 1.1) | Built: go-live check, reason, audit row, Status history | None needed (§4.19) | G-19 · F-04-2, F-04-12 FIXED |
| Key cost / COA for a CSV or PDF import | Banner says to; no cost field. **COA part BUILT (Phase 3.1a):** emailed COAs attach automatically; **Re-read COAs** and **Attach lab result** on the receiving page | Cost: get the JSON or link; otherwise owner follow-up (§4.5, §4.20). COA: §4.15 | F-04-10 (COA part FIXED) · F-04-21 FIXED |
| Record who counted; mark a first delivery from a vendor | Not in the app | Form 8.1 signatures and the first-delivery box (§4.9) | G-21 · D30 · D31 |
| Confirm before deleting a benchmark month; 18-month retention; hide dead buttons | Deletes on one press; no purge; dead buttons shown | Read-aloud check, owner approval, monthly retention check on form 8.4 (§4.33–§4.34) | G-20 (**APPROVED**, D33/D34) · F-04-15 · F-04-16 |
| Month drop-down in the request text; reminder on the 10th; tracking-number field | Free-text dates; no reminder | Type the dates; admin's own calendar reminder; form 8.4 (§4.26–§4.28) | G-18 (**APPROVED** in part, D32) · F-04-19 |
| Turn Discovery off from the screen | No off control | Developer (§4.34) | F-04-20 |

## Appendix C: Open questions for the owner

| # | Question | Why it matters | Interim rule in this SOP |
|---|---|---|---|
| **Q-04-1** | Short lines: refuse whole, or build partial receive? | **Answered (D29):** *"we need a way to accept less than what came in, please add this to the list of serious issues to fix."* G-16 **APPROVED**; F-04-1 → **S1**. | **Built (Phase 3.1):** Count short (§4.11). |
| **Q-04-2** | Receiver-level access without a manager login? | **Answered (D30):** *"no, only managers will process manifests."* | §2. |
| **Q-04-3** | Second count required? | **Answered (D31):** not required; *"highly suggested, especially for new vendors we havent received from before."* | §4.9, form 8.1. |
| **Q-04-4** | Who files, which day, standing request, wording? | **Answered (D32):** admin only, the 10th, standing request wanted, the built-in text; month drop-down approved (G-18); each month arrives as its own zip. | §4.26–§4.31. |
| **Q-04-5** | Retention of monthly datasets? | **Answered (D33):** delete after 18 months, the professional way (G-20). | §4.34, form 8.4 part G. |
| **Q-04-6** | Delete confirmation; Generate vendor leads / Enrich KB on monthly cards? | **Answered (D34):** "are you sure" yes; buttons: the owner delegated to the professional solution, so show only working actions (G-20). | §4.33–§4.34. |
| **Q-04-7** | D30 says only managers process manifests. May a **non-manager trained employee still help with the physical count** (and sign form 8.1), with the manager deciding and finalizing? | My reading of D30; the SOP should not assume. | Yes, helpers may count; the manager decides and finalizes (§2). |
| **Q-04-8** | (Optional, part of the D33 professional design) When a month passes 18 months, keep its **one-row headline summary** (median prices, totals) for long-run trends while deleting the detail? Or delete everything? | Keeps multi-year trend lines at almost no cost; the detail is still purged. | Delete everything at 18 months (§4.34). |
| **Q-04-9** | When the admin is away on the 10th, who files? The owner, or a named manager? | D32 says "only admin". | The owner files and writes it on form 8.4. |

## Appendix D: Revision history

| Version | Date | Change | By |
|---|---|---|---|
| 1.13 draft | 2026-11-03 | Books (owner: *"please complete all task, including the bookkeeping work, if you can keep the spending on it to a minimum"*): §4.20 EndProduct bullet; F-04-30, D160. |
| 1.12 draft | 2026-11-03 | Lab-agnostic certificates (owner: *"We need our system to not care which lab it came from. Or it needs to flag it so I can confirm myself."*): §4.15 any-lab bullet; F-04-29, D159. |
| 1.11 draft | 2026-11-03 | Intake unblock (owner: *"Please clear those out and unlock the system so I can start intaking the rest of the waiting manifests."*). F-04-27, F-04-28 FIXED: copies of the live Cultivera upload never hold receiving; one alert per receiving update held over an hour. §6 row added (*New products have no price on the product page after Approve*). | Fix program |
| 1.0 draft | 2026-10-27 | First issue. Written from the code at `5299660b`, with the owner's rejection rulings (`ccrs-rejection-and-returns.md`), the R31 one-button design, the owner's CCRS transformer vision, and D28. Part 1 truck day (§4.1–§4.24); Part 2 monthly CCRS public records request (§4.25–§4.34). Adds findings F-04-1…F-04-20, gaps G-16…G-19, questions Q-04-1…Q-04-6, forms 8.1–8.5. | SOP program (for owner review) |
| 1.1 draft | 2026-10-27 | Slice SOP-05a. Owner answers D29–D34 applied: partial receive approved and S1 (§4.11; G-16); only managers process manifests (§2); second count strongly recommended, expected on a vendor's first delivery (§4.9, form 8.1; G-21); admin files on the 10th, standing request procedure with WAC 44-14-04004(4), built-in wording kept, one zip per month (§4.26–§4.31, form 8.4; G-18); 18-month retention with owner approval and backup purge (§4.34, form 8.4 part G; G-20); delete confirmation and working-buttons-only approved (§4.33; G-20). New questions Q-04-7…Q-04-9. No code was re-audited; pins still at `5299660b` (`ac251766` is docs-only). | SOP program |
| 1.3 draft | Fix phase | Phase 1.1 (owner D76). G-19 BUILT: Lifecycle status runs the go-live check before Active, asks a reason, writes an audit row and shows Status history; the "now clear" Issues row points at that gated path; the held-lot row's stale "cannot attach one yet" text replaced (F-04-12). §4.19, §7 and Appendix B updated. F-04-2, F-04-12 FIXED. | Fix program |
| 1.4 draft | Fix phase | Phase 3.1a (owner message 6: *"didn't or couldn't attach the coa lab results to the products in the receiving detail page. So I can't accept it nor move it to onboarding."*). Every emailed lab PDF is read certificate by certificate and matched by lab id, then by a unique product name (flagged verify); the outcome is said in the email result and on the timeline; each PDF is filed under its own lab results; the receiving page gains the COA cell wording, **Re-read COAs** and **Attach lab result**. §4.4, §4.6, §4.15, §5.2, §9, Appendix A, B updated. F-04-21 FIXED; F-04-10 COA part FIXED. | Fix program |
| 1.5 draft | Fix phase | Phase 3.1 (owner message 6: *"please begin work on phase 3, receiving: accept "18 of 20""*; D29). G-16 BUILT, F-04-1 FIXED: **Count short** on a line records what was counted; the lot goes in at the count and the rest is refused at the dock with a reason; counted 0 refuses the line; overages are never received; Recount / the manifest quantity removes it; a refusal puts the manifest quantity back; a short count makes the delivery partial (note required) and the timeline names it; CCRS InventoryTransfer, Inventory.csv, the goods receipt and the vendor bill read the count. Migration 0319 (manual) with rollback. § top note, §4.6, §4.9, §4.11 (rewritten; was "Short counts (interim rule)"), §4.17, §5.2, §6, §7, forms 8.2, 8.3, 8.5, §9, Appendix A–C updated. Line pins in `intake-store.ts`, `[id]/page.tsx`, `intake/actions.ts`, `ManifestLotDisposition.tsx`, `finalize-label-core.ts` and `manifest-event-labels-core.ts` re-pinned (several `[id]/page.tsx` pins were already off after 3.1a). | Fix program |
| 1.7 draft | Fix phase | Phase 3.2b (owner: *"Please proceed with the remaining receiving list … If there are other things you feel as the expert you are, add in these things as you go. Add value if you can."*). F-04-11 FIXED: a lot line that fails to save at staging is a red timeline event (**Staging · line(s) did not save**), a banner on the review screen, a sentence on the email row and in the batch import result; Finalize is refused until **The missing lines go back with the driver** is ticked, the delivery is then partial (note required) and the timeline records it. F-04-3 control note BUILT: the sticky bar names lines not marked one by one; the Finalize timeline counts lines accepted with no decision. No migration. §4.6 last paragraph rewritten (was *"If a line failed to save when the manifest was staged, the system only notes it in a server log and the line is simply missing from the screen (`intake-store.ts` L943–949; finding F-04-11). A line on the paper but not on the screen means: do not finalize; tell the manager, who re-imports it with a manual tool (§4.5) or calls the owner."*); §4.17 steps 2, 3, 6; header note; §5.2, §6, §7, forms 8.1 and 8.5, Appendix A, B updated. | Fix program |
| 1.8 draft | Fix phase | Phase 3.3 (owner: *"the growflow manifest that keeps failing, is still failing somehow … i think it would be worth adding a button to dismiss duplicate manifests that somehow make it to the table … fix once and for all this pesky intake issue."*). F-04-22 FIXED: the GrowFlow **QA Results** table is read one lab result per product (Child ID = lot id; mg/g columns as percent); the owner's Re-read result was *"COAs re-read. COA: read 1 certificate from 1 lab document; attached 0 of 12 lines without a lab result; 12 lines have no matching certificate … 1 certificate(s) could not be read."* F-04-23 FIXED: the Transfer Log no longer uses Greenway's UBI 603353555 as the manifest #; the CCRS manifest is always the main document; the GrowFlow invoice prices the lines; the same delivery under another number is refused at staging and offered **⧉ Dismiss duplicate** (migration 0321, manual, with rollback); a field label ("Manifest ID") is never a vendor. Vendors email vendor_intake@ directly. Also: the Vercel build no longer logs *"[enrichment-identity] identity read failed: TypeError: fetch failed"* per page (the read is skipped while pages are pre-rendered). New §4.7a; §4.4 steps 1 and 3 (was *"duplicate (the same manifest # and vendor is already live, so it is not staged again)"*), §4.15, Appendix A, B updated. | Fix program |
| 1.10 draft | Fix phase | Phase 3.5 (owner: *"It should only target vendor_intake@ and none of my other @greenwaymarijuana.com addresses. Right now it is trying to fetch emails from any of them."*). F-04-26 FIXED: the Gmail search names vendor_intake@; each message is checked against the To/Cc the sender wrote; mail sent to another store address (reaching the box by alias, group, catch-all or forward) is skipped, counted in the banner and never staged; the mailbox setting can only name vendor_intake. New §4.4a step 6 (old step 6 is now step 7); §5.1a two rows; Appendix A, B. No migration. | Fix program |
| 1.9 draft | Fix phase | Phase 3.4 (owner: *"this new manifest has a credit amount on it, and the system did not see it or did and disregarded it … i want the invoice amount to be shown on the receiving table. when i click the reread coa in the receiving detail page, i want it to re read every document sent in that email … i want the system to keep trying to find the name of the vendor for that manifest … i need a way to add a credit or discount to the invoice before paying for it in the vendor payments page. finally, i want to be able to dismiss the warnings and other banners at the top of the page. the emails that did not make a manifest section should be collapsed when landing on the page."*). F-04-24 FIXED: the Bellevue Cannabis Co invoice #412692 printed *"- Discount: Credit 1 -299.70 -299.70"* and *"Invoice Total: 2,675.00"* over $2,974.70 of lines; credits are now read, stored (migration 0322, manual, with rollback), shown in the new **Invoice amount** column, subtracted from what is owed and posted as a 60900 trade-discount line; **Add a credit or discount to an invoice** on Vendor payments; the re-read reads every document (costs, invoice #, credits, vendor) and the GrowFlow delivery's *cost missing* lines are filled from its invoice; a vendor shown as *Manifest ID* is found again. F-04-25 FIXED: banners have an **×**; Needs attention starts closed. New §4.7b; §4.15 updated (button was *"Re-read COAs from this delivery's documents"*); Appendix A, B updated. | Fix program |
| 1.6 draft | Fix phase | Phase 3.2a (owner: *"In addition to a notice when an email fails, please add a refetch button, or some intelligent way to manually ask the fetcher to look again … I want this table to receive every manifest, no exceptions."*). G-17 BUILT, F-04-4 FIXED: the 15-minute mailbox check compares Gmail and Resend with the table and pulls in what was missed (claimed, never twice; 15-minute grace); **Needs attention** lists every email that did not make a manifest with **Try again** (one at a time) and **Resolved** (reason, audit row); **Check the mailbox now**; **Find an email** (Gmail search, Spam and Trash included); temporary failures retried at 5 min / 30 min / 2 h / 6 h; one alert per email that needs a person and one when the check fails for an hour; a health line; a red count on every Receiving tab. Migration 0320 (manual) with rollback. §4.3 step 4 rewritten (was *"Compare the vendor emails with the list"*, the daily mailbox comparison, with *"If an email has no row, bring the manifest in by hand with a manual tool"*); new §4.4a–c and §5.1a; §4.4, §6, §7, form 8.1, §9, Appendix A, B updated. | Fix program |
| 1.2 draft | 2026-10-27 | Slice SOP-05b. Living-SOP reminder added under the title (owner decision D41: update this SOP whenever a gap it names is built). Line references re-checked after the performance merge (`main@827facb5`; register files now under `src/app/(site)/pos/`). No procedure changed. | SOP program (for owner review) |
| 1.14 draft | Fix phase | GW-095: a person types the invoice total at Finalize; a difference must be ticked; with no total the bill is never posted by itself. §4.17, §5.2 updated. No migration. | Fix program |
