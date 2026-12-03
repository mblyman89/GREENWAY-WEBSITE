# SOP Program — Owner request, recorded verbatim (Standing Rule 1)

Recorded 2026-10-27 (Pacific), Slice SOP-00. Nothing below is paraphrased.

---

> I need you to help me draft very detailed standard operating procedures for every aspect of the back office. I want a sop for running the registers that can be used for the employees to help them learn the system, but also guide them when they need help. This should be something that lives in the employee page in the back office. It should be exportable and printable. I want it to explain in detail each function, every process, every hard block, every feature that can be used and how it should be used. Include anything else you think a professional enterprise grade system would add to make it as easy and foolproof as possible. It should include clocking in, counting the till, entering the amount, closing the till at the end of the shift. What to do with the money from their till, how to balance their till, everything. I want to also make sure the closing shift and closing day reports are built and can be exported and printed. It should have a feature that requires a second person to count the till and sign off on the accuracy of the count. There should be an end of day spreadsheet that one person completes before close, and the morning employee recounts and verifies the amount before sealing the bag and putting it into the safe for depositing to the bank. I want to make sure the master till spreadsheet is built and to add to the sop the master till routine, count twice a day, once in the morning, once at night. Either morning or night employee can balance the master till using small bills from the little safe in exchange for big bills from the master. This should be exportable and printable. I want to include cleaning schedules, including dusting products and such. Checklists for daily tasks like cycle counts I initiate via the inventory audit feature. Add to the sop to utilize the creative studio to create banners, ads and marketing content, graphics for garments, etc. add to the sop product enrichment and how to do it, as well as vendor enrichment. There should be a sop for the receiving intake pipeline. There should be a sop for new hires and setting them up with access to the system. Sop for transferring product back to the vendor, sop for destroying products. Sop for Leafly integration, sop for CCRS uploads. Sop for inventory management. Sop for purchase orders and how to fetch the menu from Cultivera marketplace and growflow marketplace. Sop for online orders and how to manage them. Sop for connecting and reconnecting hardware. Sop for how to use digital content. Doing all of this should hopefully add value for my employees and myself, while at the same time giving me some peace of mind by having you go through every single pipeline and procedure auditing the code for quality and bugs and other such things. As you recon and audit to build these sop files, I want you to keep a detailed record of what you find. Does the logic look sound, are there any weaknesses, or faults, or areas that need hardening? Don't fix them yet, just identify everything as you go through it all. I want to build all of the various sop files, decide the right way to professionally and effectively store them in the employee branch of the back office for them to read or download or print. After we have audited the entire code base, we can then add in all of the sop files, and then talk strategy for patching any holes and squashing any bugs. For now, audit and recon, record the issues, and write the sop reports. This is a massive undertaking doing this, it's the absolute final task on the rap sheet. Everything is built and working great. We need procedures to follow. This is also a great opportunity to record what all is included in the greenway concierge ai service. We should be adding everything there is to know about the back office to it along the way. So keep track of what it knows and what it needs to have included still. We can work on adding in all the missing pieces. We should be adding in as many helpers as possible. Each page and function has helpers, but the global system wide helpers like the concierge might be lacking in knowledge that would be useful to have on hand. This is the best way to audit, and create accurate and full detailed procedures for us to follow. I need you to be extremely organized with this task. Maybe first, walk the file tree, understand the various branches, so you can write a proper all inclusive roadmap strategy for each sop to be created and incorporated into the employee management system. I want to work on one sop at a time. Full audit, full recon, then write up the sop, commit and push it to my GitHub. After all are safe on my repo, along with the notes, reports, documentation and other such records for the other tasks mentioned for us to strategize on once we have all sop file created. We can work on adding anything needed as a result of building these sop files, like if something isn't fully built out yet, we can discuss how we want to finish building it if we need it. Download the repo, read agents.md, the standing rules. Then begin the high level overview so you can get an idea of all the sop we will create. Gather all details you need to come back to me with a summary report about all the sop you will create, your strategy for the audit and reporting of all the things i need recorded and documented. Then a slice roadmap for how we will work through this huge list. This is a no code edits slice. Just gather everything you need to report back with a strategy for all sop files to be created and your strategy for building them all. Follow the standing rules and never guess. Thank you!

---

## Derived constraints (my reading — each traced to the words above)

| # | Constraint | Source phrase |
|---|---|---|
| C1 | SOP-00 is **docs only, no code edits** | "This is a no code edits slice." |
| C2 | Audit findings are **recorded, not fixed** until the whole program is done | "Don't fix them yet, just identify everything" |
| C3 | **One SOP per slice**: full audit → full recon → write SOP → commit + push | "I want to work on one sop at a time." |
| C4 | SOPs ultimately **live in the Employee area** of the back office, readable, downloadable, printable | "lives in the employee page … exportable and printable" |
| C5 | SOPs get **wired into the app only after** every SOP is written and safe on the repo | "After we have audited the entire code base, we can then add in all of the sop files" |
| C6 | A running **concierge coverage ledger** (what it knows / still needs) | "keep track of what it knows and what it needs to have included still" |
| C7 | SOPs describe **what exists**. Where a requested feature does not exist yet, the SOP says so and the gap goes to the ledger for a build decision | "if something isn't fully built out yet, we can discuss how we want to finish building it" |
| C8 | Never guess (Standing Rule 2): every SOP step is pinned to a file/line | "Follow the standing rules and never guess." |

---

## Owner reply after SOP-00 (recorded verbatim, Slice SOP-01, 2026-10-27 Pacific)

> Thank you. Vercel built the app no problem, all is good. For the register operations, please include every detail needed to fully explain how to ring sales and apply certain discounts. Why and how the system blocks and warns you. How to read the register screen and checkout screen and such. Everything they need to know to complete any and all sales. For the questions, Q1- no, I just want them to be available to the employees. I will have them read them, but the system doesn’t need to require anything from them. Q2- close only, and it can be any second employee. It doesn’t need to be a lead or manager. Q3- no, I just want to know when big bills leave the master till and go into the little safe. And what the small bills and coin are that came out of the little safe. Q4- purchase orders is handled via Cultivera market place, a b2b marketplace. We are migrating away from their pos service. We will do a one time migration process and then use the new system going forward. The po builder using the crawler will continue to be allowed going forward and should have a proper sop explaining how to use it, and save the data we get from it. Q5- sorry I wasn’t more clear, I am referring to the digital assets page in the mktg & adv dropdown menu. It has all of the digital assets and content from all the enrichment and other content we generate. I want there to be an sop for how to use it properly, to clean it up and keep it organized. Now that I think about it, we should add an seo sop so we can stay on top of that too. Q6- $5. It should be an admin only screen placed in the most logical place to put it for me to interact with. Just warnings for now. Who, when, how much, their reason for why it’s over/ under (should be required to be input for over/ under). Q7- yes, please keep those separate. There are “users”, and “employees” not all users are employees. All employees are users. Please proceed with the first sop. Once you have finished, report back with a summary report. Keep the work safe. Follow the standing rules. Go above and beyond, go slow so you don’t miss anything. Document everything. thank you.

### Decisions derived from the reply (each traced to the words above)

| # | Decision | Source phrase |
|---|---|---|
| D1 | **No acknowledgment gate.** SOPs are available to employees; the system requires nothing. Phase D drops the optional ack design. | "Q1- no … the system doesn’t need to require anything from them" |
| D2 | **Second-person count at till CLOSE only**, by **any** second employee (not role-restricted). | "Q2- close only, and it can be any second employee" |
| D3 | **Little safe has no tracked balance/target.** Record each master-till ↔ little-safe exchange: which big bills went OUT of the master into the little safe, and which small bills/coin came out of the little safe. | "Q3- no, I just want to know when big bills leave …" |
| D4 | **Cultivera:** POS service = one-time migration, then the new system. The **crawler PO builder stays** as an ongoing, allowed workflow; it gets its own proper SOP and its fetched data must be saved. | "Q4- … The po builder using the crawler will continue to be allowed going forward" |
| D5 | **SOP-12 = the Digital Assets page** (Mktg & Adv menu): how to use it, clean it up, keep it organized. | "Q5- … the digital assets page in the mktg & adv dropdown menu" |
| D6 | **New SOP: SEO.** | "we should add an seo sop" |
| D7 | **Over/short threshold = $5.** Warnings only (no block). New **admin-only** screen placed in the most logical spot. Shows who, when, how much, and a **required** reason whenever there is any over/short. | "Q6- $5 … admin only screen … reason … should be required" |
| D8 | **Keep the split:** register approvals use employee `job_role`; back-office permissions use the user `StaffRole`. All employees are users; not all users are employees. | "Q7- yes, please keep those separate" |
| D9 | SOP-01 must explain **every** detail of ringing every kind of sale, applying discounts, every block/warning (why + how), and how to read the register and checkout screens. | "include every detail needed to fully explain how to ring sales …" |

---

## Owner request for SOP-02 (recorded verbatim, Slice SOP-02, after SOP-01 merged as 0055f06c)

> Thank you! Please now begin the second sop, master till/ store safe. It’s probably in the code, but just in case it isn’t, there are three tills, two sales and one manager register. They are the ones with 167.5 in them. The master till has 1000. 32 tens, 64 fives, 318 ones, 95 quarters, 120 dimes, 100 nickels, and 125 pennies. If there isn’t already, there should be a page to enter the two daily counts. Make sure to record everything, document everything, pin and anchor anything. All inclusive reporting please. Follow the standing rules. Thank you!

### Facts and decisions derived (each traced to the words above)

| # | Fact / decision | Source phrase |
|---|---|---|
| D10 | **Three tills (cash drawers):** two sales registers + one manager register. Each till's float is **$167.50**. Total floats = 3 × $167.50 = **$502.50** (computed by script, `sop02/calc.py`). | "there are three tills, two sales and one manager register. They are the ones with 167.5 in them" |
| D11 | **Master till = $1,000.00**, standard composition: 32 × $10, 64 × $5, 318 × $1, 95 × 25¢, 120 × 10¢, 100 × 5¢, 125 × 1¢. Script-verified to total exactly $1,000.00 ($320 + $320 + $318 + $23.75 + $12 + $5 + $1.25). There are **no $20s or larger, no $2s and no $1 coins** in the standard master till. | "The master till has 1000. 32 tens, 64 fives, 318 ones, 95 quarters, 120 dimes, 100 nickels, and 125 pennies" |
| D12 | **Two daily counts of the master till must be enterable on a page.** If the page exists, SOP-02 documents it; if not, it is a gap (no build in the SOP program). | "If there isn’t already, there should be a page to enter the two daily counts" |
| D13 | Reporting standard for this slice: record and pin every claim to file/line, all-inclusive. | "record everything, document everything, pin and anchor anything. All inclusive reporting please" |

---

## Owner reply after SOP-02 + request for SOP-03 (recorded verbatim, Slice SOP-03, after SOP-02 merged as 3385bfa9)

> Thank you. Q02-1- yes you have that correct. Q02-2- anyone can count and record the master count. Q02-3- yes, it applies to the master as well. Q-02-4- id like the supply run screen built. A-02-5- yes correct. And I was wrong, it should be 300 in it. Please begin sop 3. In the summary report let me know what the next sop will entail. Follow the standing rules. Thank you!

### Decisions derived (each traced to the words above)

| # | Decision | Source phrase |
|---|---|---|
| D14 | **Register change swaps go till ↔ master till.** The app's "safe" on the register swap screen means the $1,000 master till (resolves Q-02-1; SOP-02 §4.11 assumption confirmed). | "Q02-1- yes you have that correct" |
| D15 | **Any employee may count and record the master till count** (resolves Q-02-2). Today recording needs `inventory.manage` (`safe/actions.ts` L41), so this becomes a permission change for the build phase (finding F-02-10 / new gap G-13). | "Q02-2- anyone can count and record the master count" |
| D16 | **The $5 threshold and required reason (D7) apply to master till counts as well** (resolves the first half of Q-02-3). **Still open:** the half carried from SOP-01, whether a reason is required for *every* over/short or only over $5. D7's words ("should be required to be input for over/ under") are read as **every** over/short until the owner says otherwise. | "Q02-3- yes, it applies to the master as well" |
| D17 | **Build the supply-run screen** (resolves Q-02-4; gap G-11 moves from AWAITING OWNER to **APPROVED, queued for build**). Per charter C5 and the record-only rule it is not built inside the SOP slices; it is queued for the build phase. | "Q-02-4- id like the supply run screen built" |
| D18 | **The system's "Manager Till" is the manager register** of D10 (resolves Q-02-5). | "A-02-5- yes correct" |
| D19 | **Correction to D10: the manager register holds $300, not $167.50.** The two sales tills stay at $167.50. Floats: 2 × $167.50 + $300.00 = **$635.00**; with the $1,000 master till, $1,635.00 (computed by script). The code already sets the Manager Till to $300 (migration 0038 L177–184), so **F-02-2 is withdrawn as a defect** (code matches the owner). Gap G-10 is closed; only the misleading code comment (F-02-9) remains. *Interpretation note:* "it should be 300 in it" is read as the manager register, the only till whose amount was in question (F-02-2). Flagged in the SOP-03 report for confirmation. | "And I was wrong, it should be 300 in it" |
| D20 | **Begin SOP-03** (End-of-Day Close & Deposit Bag). The summary report must preview the next SOP. | "Please begin sop 3. In the summary report let me know what the next sop will entail." |

---

## Owner reply after SOP-03 + request for SOP-04 (recorded verbatim, Slice SOP-04, after SOP-03 merged as 5299660b)

> Thank you! Q-03-1- only over $5. Q-03-2- the manage float should be 300. The sales registers float should be 167.5. Q-03-3- yes, that is correct. Q-03-4- no second count at night, just the recount in the morning by any employee. A-03-5- anyone can seal the bag, I am the only one to take cash to the bank. Q-03-6- yes I plan on using tamper evident pre-numbered bags. Q-03-7- warning only please. Please proceed with sop-04, receiving. Please make sure to include the monthly CCRS public record request to ingest the states data for the benchmarks. Please go slow and be meticulous, this is a major branch of my operation. I want this sop to be extremely well explained and detailed set of procedures. Go above and beyond.  Follow the standing rules. Thank you.

### Decisions derived (each traced to the words above)

| # | Decision | Source phrase |
|---|---|---|
| D21 | **A written over/short reason is required only when the difference is over $5.00** (resolves Q-03-1, and the open half of Q-02-3 / D16). This replaces the "every non-zero difference" reading recorded in D16 and used in SOP-01 §4.30, SOP-02 §4.8 and SOP-03 §4.7. Differences of $5.00 or less are still written on the slip; no reason is required. Applies to till closes and master till counts (D16). | "Q-03-1- only over $5" |
| D22 | **Confirms D19.** Manager Till (manager register) float **$300.00**; each of the two sales register floats **$167.50** (resolves Q-03-2). | "the manage float should be 300. The sales registers float should be 167.5" |
| D23 | **Overnight, last night's counted deposit sits unsealed in the store safe until the morning recount** (resolves Q-03-3; SOP-03 §4.6 confirmed). | "Q-03-3- yes, that is correct" |
| D24 | **No second count at night.** One person completes the night sheet; the **morning recount by any employee** is the second count (resolves Q-03-4; SOP-03 §4.5/§4.10 confirmed). This is the deposit count only. D2's second-person sign-off at **till close** (SOP-01) is a separate control and is unchanged. | "no second count at night, just the recount in the morning by any employee" |
| D25 | **Any employee may seal the bag. Only the owner takes cash to the bank** (resolves Q-03-5). | "anyone can seal the bag, I am the only one to take cash to the bank" |
| D26 | **Tamper-evident, pre-numbered deposit bags will be used** (resolves Q-03-6; SOP-03 §3 assumption confirmed, "plan on" means it is being adopted). | "yes I plan on using tamper evident pre-numbered bags" |
| D27 | **When the deposit-bag screen is built, an undeclared bag gives a warning only and does not block the till close** (resolves Q-03-7; G-04 requirement 6). This departs from the books-98 design (`blockCloseForUndeclaredBags`, `safe-bag-core.ts` L212–226), which blocks. | "Q-03-7- warning only please" |
| D28 | **Begin SOP-04 Receiving.** It must include the **monthly CCRS public records request** that brings the state's data in for the **benchmarks**. Standard for this slice: slow, meticulous, extremely well explained and detailed, above and beyond. Receiving is "a major branch of my operation". | "Please proceed with sop-04, receiving. Please make sure to include the monthly CCRS public record request to ingest the states data for the benchmarks. Please go slow and be meticulous, this is a major branch of my operation. I want this sop to be extremely well explained and detailed set of procedures. Go above and beyond." |

## Owner reply after SOP-04 + request for SOP-05 (recorded verbatim, Slice SOP-05a, after SOP-04 merged as ac251766)

> thank you! Q-04-1- we need a way to accept less than what came in, please add this to the list of serious issues to fix. Q04-2- no, only managers will process manifests. Q04-3- no second count required, it should be highly suggested, especially for new vendors we havent received from before. Q04-4- only admin will file monthly requests, on the 10th of the month. yes it should be a standing monthly request, and I use the built in text provided in the ccrs benchmark page. it should be updated to include the month requested with a drop down for selecting a month or several months. so I dont have to change the text before sending the request. Q04-5- delete after 18 months, I think this is long enough right? what is the enterprise grade solution for this. I want to do what the pros do. Q04-6- delete should as "are you sure", I am not sure about the generate vendor leads or enrich kb. what do you mean by this? if there is an enterprise grade professional solution, just go with it. please proceed with the next SOP, inventory management. I want you to break this one up into two slices. commit work often out of the sandbox, it is unstable. protect the work. follow the standing rules and never guess. go above and beyond. thank you.

Follow-up from the owner, sent during the same slice:

> Sorry to stop you. When making a multi month request, each month is sent as its own zip file. So I can only upload one months zip file at a time. Please continue. Follow the standing rules. Thank you.

### Decisions derived (each traced to the words above)

| # | Decision | Source phrase |
|---|---|---|
| D29 | **Receiving less than what was shipped (a partial-quantity receive) must be built, and it is on the owner's list of serious issues to fix** (resolves Q-04-1). Gap G-16 becomes **APPROVED**. Finding F-04-1 is re-rated **S2 → S1** at the owner's direction. That fits the S1 definition (data integrity): the state's CCRS record and the shelf must agree on what was received. Until it is built, SOP-04 §4.11 (refuse the whole short line) stays in force. | "Q-04-1- we need a way to accept less than what came in, please add this to the list of serious issues to fix" |
| D30 | **Only managers process manifests** (resolves Q-04-2). No receiver-level Receiving access will be built. The Receiving screens stay on `inventory.manage` (owner, admin, manager; `roles.ts` L107), which is how it works today. *My reading, to be confirmed in Q-04-7:* a manager is responsible for every manifest, and another trained employee may help with the physical count. The manager makes every decision on screen and presses Finalize. | "Q04-2- no, only managers will process manifests" |
| D31 | **A second count at the dock is not required, but it is highly suggested, especially for a vendor Greenway has not received from before** (resolves Q-04-3). SOP-04 §4.9 and form 8.1 now say "strongly recommended; expected on a first delivery from a vendor". The app has no first-delivery marker today (searched `intake`, `inventory`), so form 8.1 asks the question on paper (gap G-21). | "no second count required, it should be highly suggested, especially for new vendors we havent received from before" |
| D32 | **Monthly CCRS public records request** (resolves Q-04-4): **(a)** only the **admin** files it; **(b)** it is filed on the **10th of each month**; **(c)** the owner wants it to be a **standing monthly request**; **(d)** the owner uses the **built-in text on the CCRS Benchmarks page** (`discovery/ccrs/page.tsx` L32–36). That is the proven wording, which resolves the "April/May wording" half of F-04-18. **(e)** The text should be updated with a **month drop-down that can select one month or several**, so the request needs no editing before sending (gap G-18 → **APPROVED** for this part); **(f)** in a multi-month request, **the WSLCB sends each month as its own zip**, so zips are uploaded **one month at a time**. That fits the code: each upload is labelled `CCRS monthly · YYYY-MM` from its dominant sales month (`aggregate.ts` L2347–2368; `discovery/actions.ts` L842–845). On (c), see the note under this table. | "only admin will file monthly requests, on the 10th of the month. yes it should be a standing monthly request, and I use the built in text provided in the ccrs benchmark page. it should be updated to include the month requested with a drop down for selecting a month or several months. so I dont have to change the text before sending the request" · "When making a multi month request, each month is sent as its own zip file. So I can only upload one months zip file at a time." |
| D33 | **Benchmark datasets are kept for 18 months, then deleted. Delete them the professional way: a written retention rule, carried out automatically, with notice, a hold and an audit trail** (resolves Q-04-5). Requirements are in gap G-20 (**APPROVED**). The analysis behind it is in the note under this table. | "Q04-5- delete after 18 months, I think this is long enough right? what is the enterprise grade solution for this. I want to do what the pros do." |
| D34 | **Delete must ask "are you sure?". For Generate vendor leads and Enrich KB, the owner delegated the call: "if there is an enterprise grade professional solution, just go with it."** (resolves Q-04-6). The professional solution adopted: **(a)** a delete confirmation that names the month and is **typed**, with the delete moved to the admin tier; **(b)** **show only the buttons that work for the kind of dataset**. On a monthly-zip card, **Compute benchmarks**, **Generate vendor leads** and **Enrich KB** are hidden and replaced by a pointer to **Draft vendor leads from these suppliers**. On a legacy CSV card they stay. Gap G-20 (**APPROVED**). What the two buttons do is in the note under this table. | "delete should as \"are you sure\", I am not sure about the generate vendor leads or enrich kb. what do you mean by this? if there is an enterprise grade professional solution, just go with it." |
| D35 | **Begin SOP-05 Inventory Management, split into two slices** (SOP-05a and SOP-05b). **Commit and push work often** to protect it from the sandbox: every working step is pushed to the slice branch on GitHub before the next one starts. The standard stays: never guess, above and beyond. | "please proceed with the next SOP, inventory management. I want you to break this one up into two slices. commit work often out of the sandbox, it is unstable. protect the work. follow the standing rules and never guess. go above and beyond." |

**Note on D32 (c), the "standing request" (sourced, not guessed).** Washington's model rules on the Public Records Act say: *"An agency must only provide access to public records in existence at the time of the request. An agency is not obligated to supplement responses. Therefore, if a public record is created or comes into the possession of the agency after the request is received by the agency, it is not responsive to the request and need not be provided. A requestor must make a new request to obtain subsequently created public records."* (WAC 44-14-04004(4), https://apps.leg.wa.gov/WAC/default.aspx?cite=44-14-04004). So the WSLCB **does not have to** honor a request for future months. The professional answer makes the monthly request automatic on Greenway's side, so it costs the admin about two minutes:
1. A recurring task on the 10th.
2. The built-in text with the month already filled in by the drop-down (G-18).
3. One click to copy.
4. A tracking-number field.

SOP-04 v1.1 also tells the admin to **ask the WSLCB once** whether they will accept a recurring request. If they agree, the 10th becomes a check that the month arrived instead of a filing. Either way, the reminder and the log stay.

**Note on D33, "is 18 months long enough?" (analysis).**
- **Yes, for what the data is used for.** 18 months always holds 12 months plus 6. Every month in the most recent half-year can be compared with **the same month last year** (seasonality: holidays, 4/20, summer), and the month-over-month trend (`benchmarks-history-core.ts`) has a year and a half to draw on.
- **Cost of deleting.** A deleted month disappears from the trend lines and from the "first appearance" check in supplier history (`supplier-history-core.ts` L7–28). So the cutoff should be a firm rule, not an ad-hoc click.
- **Legal view (my reading, not legal advice).** The five-year rule in WAC 314-55-087(1) covers Greenway's **own** business records: its purchase invoices, inventory, sales and transport records (https://apps.leg.wa.gov/WAC/default.aspx?cite=314-55-087). The benchmark datasets are statewide market data obtained under the PRA, so that rule does not appear to apply to them. Greenway's own receiving records (manifests, lots, the truck-day sheet) stay five years and are **not** touched by this rule.
- **"What the pros do"** (records-management practice, built into G-20):
  1. A written retention schedule: what is kept, for how long, counted from what date (the end of the data month).
  2. Deletion that happens automatically on schedule, not by memory.
  3. Advance notice (30 days) on the page before a month is removed.
  4. A **hold** flag the owner can set to keep a month past 18 months.
  5. An audit record of every deletion (who or what, which month, when).
  6. The raw zip kept outside the app on the **same** 18-month schedule, so copies don't outlive the rule.
  7. **Recommended option, not decided (Q-04-8):** keep the tiny month-level summary (one row of headline numbers per month) longer, so long-run trend lines survive while the detail is purged.

**Note on D34, "what do Generate vendor leads and Enrich KB mean?" (verified in code).** Both buttons belong to the **old** upload path, where the separate CSV files were uploaded one by one. They read tables that only that path fills:
- **Generate vendor leads** takes the top 50 wholesale sellers from `discovery_ccrs_licensees` and adds them to the Leads page as draft vendor leads (`discovery/actions.ts` L632–653; `benchmarks.ts` L365–432). That table is filled only by **Compute benchmarks** on an old-style CSV dataset (`benchmarks.ts` L298–309). **Compute benchmarks** refuses monthly zips (`actions.ts` L598–609).
- **Enrich KB** copies brand and product facts from `discovery_ccrs_products` into the knowledge base as drafts (`enrich-from-discovery.ts` L134, L261–). That table is filled only by the old CSV upload (`ingest.ts` L148), and that upload **already runs Enrich KB by itself** (`discovery/actions.ts` L549–583).
- **The monthly zip writes neither table** (it writes benchmarks, competitor, supplier, producer, days-on-hand and market-signal tables; `market-rollups.ts`). So on a monthly card **both buttons run and do nothing.** That is finding F-04-15.
- **The working equivalent:** **Draft vendor leads from these suppliers** on the Leads page (Market movers), which reads the monthly zip's supplier data (`DraftSupplierOutreachButton.tsx` L42; `discovery/actions.ts` L663–).
- **Why the professional fix is to show only working actions:** a button that silently does nothing teaches people to distrust the screen.

### Open questions raised by slice SOP-05a (awaiting the owner's words)

Asked in `docs/sop/SOP-05a-inventory-core.md` Appendix C. Each has an interim rule in that SOP until the owner answers; none is decided here.

| # | Question (short form) | Interim rule |
|---|---|---|
| Q-05a-1 | May Greenway sell product past its expiry or best-by date? Block or warn at the register? | Expired = not for sale: pull, quarantine, owner decides (SOP-05a §4.16) |
| Q-05a-2 | Who is the recall coordinator, and the back-up? | The owner; the on-duty manager in the owner's absence |
| Q-05a-3 | May a manager key a cannabis unit cost through Bulk fill? | Owner or admin only |
| Q-05a-4 | Remove Receive, Destruction and Recall removal from the adjustment reasons, and add Theft and Seizure? | Never use those three reasons |
| Q-05a-5 | Should an 86 stay until a manager restores it? | The manager checks every 86 the same shift |

---

## Owner reply after SOP-05a + request to finish SOP-05 (recorded verbatim, slice SOP-05b, after SOP-05a merged as 85dd6654)

> Thank you. Please finish the inventory management sop. Q-05a-1- hard block edibles and liquid edibles, warnings for everything else. Q-05a-2- admin. No back up. Just my manager and I. Q-05a-3- absolutely not. That's illegal. Cost comes from the state CCRS manifest created by the vendor. Q-05a-4- remove receive, for destruction and recall, how should it work on the lot detail page when using the destructions manager page in the back office? Should the destructions page handle marking those fields automatically? Add theft and seizure. Q-05a-5- what is an 86? I forget. Do the enterprise grade solution, the professional method. We will eventually build and fix everything, so leave a reminder that I want to update the sop when necessary. I want to upgrade the concierge to use all features including future ones we will build after the sop is finished. Follow the standing rules. Thank you.

Follow-up from the owner, sent during the same slice:

> sorry to stop you. i had another agent commit, push and merge work to the repo to help make the back office more responsive. please continue. follow the standing rules. thank you.

That merge (13 `perf(admin)` commits plus a test commit, ending at `827facb5`) moved the register files to `src/app/(site)/pos/`, added 6 lines to `inventory/page.tsx` after L280, and added 20 lines to `session.ts`. Every SOP pin into those files was re-checked against the code and moved (commit 250636ae). No behaviour that an SOP describes changed: the inventory page now starts two reads earlier, and sessions are cached per request. The labels, buttons, gates and messages are unchanged.

### Decisions derived (each traced to the words above)

| # | Decision | Source phrase |
|---|---|---|
| D36 | **Expired product at the register** (resolves Q-05a-1). An expired **edible** or **liquid edible** is **hard-blocked**: it cannot be sold, and there is no override. **Every other expired product gets a warning.** Gap G-24 becomes **APPROVED**. *My reading, to be confirmed in Q-05a-6:* "edibles and liquid edibles" means the CCRS inventory types **Solid Edible** and **Liquid Edible** (`ccrs-batch-core.ts` L250, L253). The open point is whether **Tincture**, **Capsule** and low-THC beverages count too. The code puts tinctures in the liquid-edible sales-limit bucket (`sales-limits-core.ts` L364–366). Until it is built, SOP-05a §4.16 uses a paper rule that follows this decision. | "Q-05a-1- hard block edibles and liquid edibles, warnings for everything else." |
| D37 | **The recall coordinator is the admin. There is no back-up.** (resolves Q-05a-2). The recall team is the owner and the manager. Form 8.4 drops the back-up line. Releasing a recall hold and notifying the LCB are the coordinator's job. *My reading, to be confirmed in Q-05a-7:* a manager may still **place** a recall hold, because that only protects customers. | "Q-05a-2- admin. No back up. Just my manager and I." |
| D38 | **Nobody keys a cannabis unit cost, ever** (resolves Q-05a-3). **The cost comes only from the vendor's CCRS manifest.** The code already takes it from the manifest line (`line_price ÷ qty`, `intake-parser.ts` L415–420) and locks it on the lot page (`lot-edit-core.ts` L33–45: `unit_cost_minor_units` is in `LOCKED_LOT_FIELDS`, L38). **Bulk fill → Unit cost** on cannabis lots is the one place it can still be typed (`bulk-fill-core.ts` L54). Finding F-05a-11 is re-rated **S3 → S1** at the owner's direction ("That's illegal"). New gap G-27 (**APPROVED**) removes it. A cannabis lot with no cost stays blank and is corrected from the manifest, never typed. | "Q-05a-3- absolutely not. That's illegal. Cost comes from the state CCRS manifest created by the vendor." |
| D39 | **Adjustment reasons on the lot page** (resolves Q-05a-4). **Remove Receive (add). Add Theft and Seizure.** The CCRS mapping for both already exists (`ccrs-inventory-adjustment-core.ts` L87–90). The owner asked how destruction and recall should work. **Answer (verified in code, recommended, Q-05a-8):** yes, Returns & Destruction should do it automatically, and in large part it already does. Scheduling moves the lot to Quarantine (`disposition.ts` L968–974). Completing posts the CCRS **Destruction** adjustment, which is atomic and cannot go below zero (L1050, L233–282), and sets **Destroyed** when the lot is empty (L1087–1095). Each step writes an audit row (`disposition/actions.ts` L185, L226, L251). So **Destruction** and **Recall removal** come off the lot page's reason list, and the lot page gets a **Schedule destruction** link to that page instead. Three defects stand in the way and are recorded as findings: **F-05a-17**, the destruction form lists only Active lots, so a Recalled or quarantined lot cannot be chosen (`disposition/page.tsx` L107); **F-05a-18**, scheduling overwrites **Recalled** with **Quarantine**, which lifts the register hold; **F-05a-19**, Cancel always sets the lot back to **Active** (`disposition.ts` L1189–1190). Gap G-23 is **APPROVED** for the reason changes, and gap G-28 is new. | "Q-05a-4- remove receive, for destruction and recall, how should it work on the lot detail page when using the destructions manager page in the back office? Should the destructions page handle marking those fields automatically? Add theft and seizure." |
| D40 | **The 86** (resolves Q-05a-5). It is answered in plain words in SOP-05a §4.12: **"86" is restaurant slang for "take it off the menu, we're out."** At Greenway it is the register link *"Shelf is empty? Mark out of stock…"* (`(site)/pos/SaleFlow.tsx` L4277). It has three reasons: shelf empty, damaged / unsellable, and wrong listing (`stock-flag-core.ts` L31). **The owner directed the professional method:** an 86 stays until its cause is cleared. The design is in gap G-26, now **APPROVED**. | "Q-05a-5- what is an 86? I forget. Do the enterprise grade solution, the professional method." |
| D41 | **The SOPs are living documents. When the app is fixed, the SOP is updated.** Every gap names the SOP sections it changes (the gap register's **SOP** column). Building a gap now includes revising those sections, adding a revision-history row and updating the concierge entry. Every SOP carries a reminder line (charter §3 rule 9). | "We will eventually build and fix everything, so leave a reminder that I want to update the sop when necessary." |
| D42 | **The concierge is upgraded to cover every feature, including future ones, once the SOP program is finished.** This is recorded as a program requirement (charter §3 rule 10; concierge ledger). Every SOP's concierge rows are the starting content. Any feature built later is not finished until its concierge entry exists. | "I want to upgrade the concierge to use all features including future ones we will build after the sop is finished." |
| D43 | **Finish SOP-05** (slice SOP-05b: non-cannabis, merch, menu publishing, classification and sell price), following the standing rules. | "Please finish the inventory management sop." · "Follow the standing rules." |

**Note on D40, the professional 86 (the method adopted in G-26).** The code's own design note names Toast's *"Quick Edit / 86 it"* as the model (`stock-flag-core.ts` L4). The professional method is to treat an 86 as an **exception with an owner and a cause**, not as a switch. That is the same discipline as the store's other holds (recall, quarantine). Greenway's 86 does not do these four things yet:
1. **The reason decides how it comes back.** **Shelf empty** clears itself only when **new stock is received** for that product. If the books show units but the shelf is empty, that is a counting difference: it becomes a **count task** (SOP-06), and the item stays off until the count is done. **Damaged / unsellable** and **wrong listing** never clear on their own. A manager clears them after disposing of the product (SOP-15) or fixing the listing.
2. **One queue.** Every open 86 appears in one list on Inventory → Issues, with who pressed it, when and why. The manager works the list every shift.
3. **A restore needs a manager and a reason,** and it is audited. That is the same rule as the current **Restore to sale** button (`restore-to-sale-store.ts`), extended to every 86.
4. **The 86 also takes the item off the website and online ordering.** The register 86 already does this today: it sets the published menu item to unavailable.

Today the app restores an 86 automatically whenever Active units are on file (`register-availability-core.ts` L318–421, finding F-05a-9), which is why point 1 needs building.

---

## Owner reply after SOP-05b + request for SOP-06 (recorded verbatim, fix slice and slice SOP-06, after SOP-05b merged via PR #1520)

> thank you! Q-05a-6- yes, same with rso too. Q-05b-1- yes, and any other upgrade, enhancement and such needed to fully utilize non cannabis goods in the system and on the register and on the menu. Q-05b-2- owner, admin, manager. Q05b-3- owner and admin. Q05b-4- refused outright, non cannabis should also be refused outright moving them into a cannabis type. non cannabis should be allowed to have their cost modified. Q-05b-5- yes, plan on the group of smaller fixes. blocked until the manifest cost is entered. for the next round, the inventory audits is specifically meant for owner only. the cycle counts and daily checklists are for all employees, admin, manger, sales. i want a very comprehensive sop written for me for setting up and pushing audits to the cycle counts page. please proceed with the next sop. complete all work before reporting back with a summary report. same as always, record all issues for future fixing, record all missing info for the concierge to be added. go above and beyond. follow the standing rules and never guess. thank you.

Follow-up from the owner, sent before SOP-06 began:

> sorry to stop you. I had another agent do more speed optimization on the back office. it was just way too slow. so main has moved a few times again. also, your last merge to git failed compliance. before you start this new sop, please fix the issues from last slice so it can be fully merged to main. after you have fixed the issue, push and merge. then begin sop-06. follow the standing rules. thank you.

### The compliance failure, and what was done (fix slice)

- **What failed.** The CI step `verify-commit-authorship.ts` (workflow `.github/workflows/compliance-tests.yml`) rejected two SOP-05b commits, `0b934d82` and `277e2a04` (on main as `700eec8d` and `1fd6f535`). Their author was `root@172.28.19.208`, not the project identity. **Cause:** a fresh sandbox shell had no git `user.email`, so git made one up from the machine name. The content of the commits was correct; only the author stamp was wrong.
- **Why main's history was not rewritten.** The two commits are already on `main`, and ten speed-up commits by the other agent sit on top of them (`827facb5..e1fe84eb`). Rewriting them would mean force-pushing over that work. The authorship check reads only the commits a pull request adds (`git merge-base origin/main HEAD`..`HEAD`), so commits already on main are not checked again. This was confirmed by running the check locally against main (*"no new commits to check"*).
- **Prevention.** The git identity is now set (global and repository) to the project identity. Two local hooks were added in the sandbox: one refuses a commit under any other identity, and one refuses a push that carries one. A new charter rule records it (charter §3 rule 11).
- **The re-pin.** The speed-up merge moved lines in `src/lib/inventory/store.ts` (+13 lines above `createAdjustment`), `src/lib/compliance/ccrs-batch.ts` (the live-lots read is now a paged wave, L1196–1207) and `src/lib/inventory/register-sellability-store.ts` (+13). Every SOP pin into those files was re-checked against the code at `main@e1fe84eb` and moved. Pins into files the merge did not touch were left alone, after checking (for example `discovery/ccrs/page.tsx`, `noncannabis/store.ts` and the Registers page are unchanged). No behaviour an SOP describes changed.

### Decisions derived (each traced to the words above)

| # | Decision | Source phrase |
|---|---|---|
| D44 | **The expiry hard block covers Solid Edible, Liquid Edible, Tincture, Capsule and RSO** (resolves Q-05a-6). Every other expired product gets a warning (D36). **Code fact that shapes G-24:** RSO has no CCRS type of its own; it is filed as **Concentrate for Inhalation** (`fact-extraction-core.ts` L890–894) and is the store category `rso` (migration `0035_inventory_category_types.sql` L103), counted in the concentrate limit bucket (`sales-limits-core.ts` L358). A block keyed only on the CCRS type would miss RSO, so G-24 keys on the store category as well (finding F-05a-20). | "Q-05a-6- yes, same with rso too." |
| D45 | **G-29 is APPROVED and widened**: every upgrade needed so non-cannabis goods are fully used in the system, on the register and on the menu. That includes the register scan and sale decrement (F-05b-1), cost of goods on keypad sales (F-05b-15), menu presence, voids, returns and reports. **G-32 (the group of smaller fixes) is APPROVED.** | "Q-05b-1- yes, and any other upgrade, enhancement and such needed to fully utilize non cannabis goods in the system and on the register and on the menu." · "Q-05b-5- yes, plan on the group of smaller fixes." |
| D46 | **Owner, admin and manager may change a non-cannabis price and cost** (resolves Q-05b-2; G-30 APPROVED). Whether this also widens the existing **Save cost** permission (owner and admin, from the earlier decision D-R3-1 cited at `roles.ts` L144–149) is not assumed; it is asked as Q-05b-6. | "Q-05b-2- owner, admin, manager." |
| D47 | **Only the owner and the admin may Remove a merch product** (resolves Q-05b-3). The app lets a manager do it today (`merch/actions.ts` L34, `inventory.manage`), so this is finding F-05b-14 and gap G-30A. | "Q05b-3- owner and admin." |
| D48 | **A cannabis-line crossing is refused outright, in both directions, with no override** (resolves Q-05b-4; G-31 APPROVED). Cannabis never into a non-cannabis category; non-cannabis never into a cannabis category or type. **Non-cannabis cost may be modified** (unlike cannabis, D38). | "Q05b-4- refused outright, non cannabis should also be refused outright moving them into a cannabis type. non cannabis should be allowed to have their cost modified." |
| D49 | **A cannabis sell price cannot be saved on a cost-unknown lot until the manifest cost is entered** (resolves the choice in Q-05b-5; part of G-32). Nobody, the owner included, sets a price on such a lot. | "blocked until the manifest cost is entered." |
| D50 | **Inventory Audits are owner only.** | "the inventory audits is specifically meant for owner only." |
| D51 | **Cycle counts and daily checklists are for every employee: admin, manager and sales (budtender).** | "the cycle counts and daily checklists are for all employees, admin, manger, sales." |
| D52 | **SOP-06 is a very comprehensive SOP on setting up audits and pushing them to the Cycle Counts page**, written after the fix is merged, with every issue recorded for future fixing and every missing concierge item recorded, going above and beyond, never guessing. | "i want a very comprehensive sop written for me for setting up and pushing audits to the cycle counts page." · "before you start this new sop, please fix the issues from last slice" · "go above and beyond. follow the standing rules and never guess." |
| D53 | **Fix the failed compliance merge first, push and merge, then begin SOP-06.** | "before you start this new sop, please fix the issues from last slice so it can be fully merged to main. after you have fixed the issue, push and merge. then begin sop-06." |

### Applied in slice SOP-06

- **D50, D51, D52 applied** in `docs/sop/SOP-06-cycle-counts-audits-daily-checklists.md` v1.0 (verified at `main@c976c7e4`): §2 roles table, the owner-only set-up (§4.4–§4.7, §4.13–§4.19) and the every-employee count and checklists (§4.8–§4.12, §4.23, forms 8.5–8.7).
- **What could not be honoured in the app, recorded rather than guessed:** the push to the Cycle Counts page (*"i want a very comprehensive sop written for me for setting up and pushing audits to the cycle counts page"*) has no control today (F-06-1, gap G-33); SOP-06 §4.7 gives the paper interim.
- **New open questions for the owner:** Q-06-1 (auto-start counting on first entry?), Q-06-2 (may a counter press "I'm done"?), Q-06-3 (enforce a different person for the second count?), Q-06-4 (daily checklist tasks), Q-06-5 (which count schedule), Q-06-6 (cancel the old open sessions and held paper-interim audits?), Q-06-7 (+1 per scan?), Q-06-8 (standard counting hours). Listed in SOP-06 Appendix C.

---

## Owner reply after SOP-06 + request for SOP-15 (recorded verbatim, slice SOP-15, after SOP-06 merged via PR #1525)

> Thank you. Q-06-1- if you mean when I create an audit does it post to the cycle counts page automatically or by button press after creating the scoped audit? I am not sure, what is the enterprise grade approach? Please do what the pros would do. Q-06-2- yes, pressing I'm done should sent the cycle count back to the inventory audit page linking back to the one that initiated the count. It should notify me in the main /admin cockpit command center. Q-06-3- what second count? I am not sure I understand. I am the only one who will initiate a cycle count. Any employee may count inventory. Only one employee per scoped count. Q06-4-again I am not sure what is already included, if anything. Tasks should include cleaning, organizing, stocking, marketing content like website banners, flyers, newsletters, blog posts, social media posts, in store content, yard banners, inventory management like product enrichment, making sure products get heavily discounted before expiring. Plus any other small retail business daily duties that you think ought to be included as well. Use your professional expert judgement when adding value there. Q-06-5- we do a full inventory audit once per year at the end of the year. My plan for cycle counts is to issue small counts the employees can do everyday to keep inventory accurate. Something like a vendor per day, broken into chunks if a large vendor, or if small enough, to do on their own. The system should be smart enough to know that when they start the count and finish it, the sales in between should be reconciled. Or something along those lines that an enterprise grade solution would implement. I also want options for initiating intelligent cycle counts. Q-06-6- be canceled, we are not live yet. It's all test data. A-06-7- yes. Q-06-8- anytime during open hours. Please proceed with the next sop, returns and destructions. Again, make sure the ai concierge is taught all the things we will build and fix in the future, so it's preemptively prepared. We will rarely use these features, but they are necessary for our industry so we must have them and do them properly and accurately. Follow the standing rules. Thank you.

### What the professionals do (research behind D54, D58 and D61)

The owner asked twice for *"what the pros would do"* and *"something along those lines that an enterprise grade solution would implement."* Two systems were read at their vendor documentation; nothing below is from memory.

- **Oracle NetSuite, Inventory Count** (docs.oracle.com, NetSuite Online Help, section N2299731). A count is created, then **started** by a separate action, then counted, then **completed**, then approved or rejected. *"When you click Start on an Open status inventory count, NetSuite takes a snapshot of the on-hand count of the items to be counted."* *"Until an inventory count is completed, you cannot start a new inventory count for that item."* *"You cannot edit quantities or results of a count in Completed/Pending Approval status."* A rejected count returns to **Started** (counting).
- **Lightspeed Retail (R-Series), Inventory counts** (retail-support.lightspeedhq.com, article 229129948). *"Once at least one unit of an item has been counted, the QOH for the item will be recorded. When the inventory count is reconciled, differences between the recorded quantity and QOH will be taken into account."* *"Scan the same item multiple times to increase the counted quantity."* *"Sales or added inventory don't change a discrepancy."* *"If an item is partially counted, don't sell any uncounted units."*
- **The pattern both share:** (1) creating a count and releasing it to the floor are **two separate acts**; (2) the system's quantity is **snapshotted when counting starts**, not when the count is planned (Lightspeed goes further: per item, at the first unit counted); (3) the difference is *count − snapshot*, so sales and receipts after the snapshot **do not** create a false difference; (4) after the counter finishes, quantities lock and the reviewer approves or sends it back to counting; (5) one open count per item at a time.

### Decisions derived (each traced to the words above)

| # | Decision | Source phrase |
|---|---|---|
| D54 | **An audit reaches the Cycle Counts page only when the owner presses a release button after creating it** (resolves Q-06-1; G-33 **APPROVED**). This is the enterprise pattern: creating (planning) and releasing are separate acts (NetSuite *Start*), so the owner can review the scope before anyone sees it. The button is **Release to Cycle Counts**; it signs the release (who and when). The audit then shows on Cycle Counts as **ready to count**. It becomes **being counted** when the counter claims it and records the first lot (D56). The quantity snapshot is taken **per lot at the moment that lot is first counted**, not at creation and not at release (D58, Lightspeed). | "Q-06-1- … does it post to the cycle counts page automatically or by button press after creating the scoped audit? I am not sure, what is the enterprise grade approach? Please do what the pros would do." |
| D55 | **The counter's I'm done sends the count back to Inventory Audits, linked to the audit that started it, and notifies the owner in the /admin cockpit** (resolves Q-06-2; G-34 **APPROVED**). I'm done is enabled only when no lot is blank. It moves the audit to **in review**, removes it from Cycle Counts, locks the counts (NetSuite: no edits after Completed), and adds a **Needs your attention** item on the /admin cockpit (`src/app/admin/page.tsx` L249–251, built from `buildAttentionFlags`, `cockpit-core.ts` L138) that links straight to that audit's review page. The owner's **Send back to counting** reopens it (NetSuite *Reject*). | "Q-06-2- yes, pressing I'm done should sent the cycle count back to the inventory audit page linking back to the one that initiated the count. It should notify me in the main /admin cockpit command center." |
| D56 | **One employee per scoped count; the owner alone initiates; any employee may count. No second-person count.** (resolves Q-06-3). The "second count" in SOP-06 v1.0 was the app's automatic blind **recount** of a lot that is off by $50 or more (`inventory-audit-core.ts` L767–771). With one counter per count, the "ideally a different person" text is withdrawn. **Design (G-36, APPROVED):** the first employee to open a released count **claims** it (their name shows on Cycle Counts; nobody else can enter numbers); the automatic recount request becomes a **recount by the same counter before I'm done**, and if the owner wants a fresh count by someone else, the owner **sends the lot back** or plans a new audit (owner-initiated re-count). Today nothing enforces one counter: the sheet stores `counted_by` per line (`audit-hub-store.ts` L924–927) but accepts entries from anyone with `inventory.count` (finding F-06-15). | "Q-06-3- what second count? I am not sure I understand. I am the only one who will initiate a cycle count. Any employee may count inventory. Only one employee per scoped count." |
| D57 | **The daily checklists carry a full small-retail task catalog** (resolves Q-06-4; G-38 **APPROVED**): cleaning, organizing, stocking, marketing content (website banners, flyers, newsletters, blog posts, social media posts, in-store content, yard banners), inventory management (product enrichment; heavy discounts before expiry), plus professional additions chosen with expert judgement (security and cameras, ID checks, cash, compliance signage, online orders, safety, customer experience). Written into SOP-06 v1.1 forms 8.5–8.8. Every line names its SOP section, or says *owner-directed (D57)* when it is a store task no SOP covers yet. | "Tasks should include cleaning, organizing, stocking, marketing content like website banners, flyers, newsletters, blog posts, social media posts, in store content, yard banners, inventory management like product enrichment, making sure products get heavily discounted before expiring. Plus any other small retail business daily duties … Use your professional expert judgement when adding value there." |
| D58 | **Counting programme: one full wall-to-wall audit a year at year end; small daily cycle counts in between; sales during a count are reconciled automatically; intelligent generators to propose counts** (resolves Q-06-5). (a) **Annual**: a full count of every lot at the end of the year (new gap G-41). (b) **Daily**: about **one vendor per day**; a large vendor is split into chunks one employee can finish in a session; a small vendor is one count. (c) **Reconciliation** (G-35 **APPROVED**): each lot's books quantity is snapshotted when that lot is first counted, and the difference is *count − snapshot*; sales or receipts between the start and I'm done are listed per lot for the owner but do **not** change the difference (Lightspeed: *"Sales or added inventory don't change a discrepancy"*). (d) **Intelligent cycle counts** (new gap G-40): owner-selectable generators: vendor of the day (rotating), ABC value classes, exceptions (oversold, negative or zero-with-sales, recent adjustments, 86s), expiring soon, Cultivera-import flags, never counted / overdue; each proposes a scope that the owner releases (D54). (e) Q-06-5 asked which cadence: superseded by (b); the A/B/C cadences remain the risk ranking only. | "Q-06-5- we do a full inventory audit once per year at the end of the year. My plan for cycle counts is to issue small counts the employees can do everyday … a vendor per day, broken into chunks if a large vendor … The system should be smart enough to know that when they start the count and finish it, the sales in between should be reconciled … I also want options for initiating intelligent cycle counts." |
| D59 | **Cancel every old (legacy) cycle-count session and every held audit; there is no live data yet** (resolves Q-06-6; part of G-39 **APPROVED**). It is all test data, so nothing needs to be posted or preserved for the books. Cancel when G-33 adds Cancel (or as a one-time data cleanup with an audit row, at the owner's direction, during the build). | "Q-06-6- be canceled, we are not live yet. It's all test data." |
| D60 | **Each scan adds one package to the lot's count** (resolves Q-06-7; part of G-36). The counter scans every package; the count is the number of scans; typing a total stays available for a label that will not scan. | "A-06-7- yes." |
| D61 | **Counting is allowed any time during open hours** (resolves Q-06-8). This is safe **only** once G-35 is built (snapshot per lot at first count). Until then the v1.0 timing rule stays in force (count outside selling hours, never post if anything in scope sold), because today a mid-count sale is subtracted twice (F-06-7, S1). SOP-06 v1.1 §4.11 says both. | "Q-06-8- anytime during open hours." |
| D62 | **Write SOP-15 Returns to Vendor & Destruction next, following the standing rules, and teach the concierge every future build and fix ahead of time.** These features are rarely used but legally required, so the SOP and the concierge must be exact. | "Please proceed with the next sop, returns and destructions. Again, make sure the ai concierge is taught all the things we will build and fix in the future, so it's preemptively prepared. We will rarely use these features, but they are necessary for our industry so we must have them and do them properly and accurately. Follow the standing rules." |

### Applied in slice SOP-15

- **D54–D61 applied** in `docs/sop/SOP-06-cycle-counts-audits-daily-checklists.md` **v1.1**: §2 rule 3, §3, §4.7, §4.8 step 5, §4.10 step 4, §4.11, §4.12, §4.20, §4.22, §4.23, new §4.24, forms 8.5–8.7 rewritten and new form 8.8, §9, Appendices B–D. Gaps G-33, G-34, G-35, G-36, G-38, G-39 **APPROVED**; new **G-40** (intelligent cycle counts) and **G-41** (annual full count). New findings F-06-15 (one counter not enforced), F-06-16 (no cockpit item), F-06-17 (no clearance-markdown screen). Concierge ledger: SOP-06 v1.1 teaching table.
- **D62 applied** in `docs/sop/SOP-15-returns-vendor-destruction.md` v1.0 (this slice), verified at `main@b8101abb`. It covers customer-return disposition, vendor returns, scheduled destruction, recall coordination and cancel/status restore. Findings F-15-1…F-15-17 and F-15-C are in `03-FINDINGS-LEDGER.md`; there are two S1: F-15-1 (a vendor return reduces on-hand before any manifest) and F-15-6 (a Destroy return goes into an Active, sellable lot). Gaps G-42…G-49 are PROPOSED and G-28 is extended in `05-GAP-REGISTER.md`. The concierge is taught today's behaviour and the behaviour once built (D41/D42/D62) in the SOP-15 section of `04-CONCIERGE-COVERAGE-LEDGER.md`. Paper interim: forms 8.1–8.6.

### Open questions raised by slice SOP-15 (awaiting the owner's words)

Asked in `docs/sop/SOP-15-returns-vendor-destruction.md` Appendix C. Each has an interim rule in that SOP until the owner answers; none is decided here.

| # | Question (short form) | Interim rule |
|---|---|---|
| Q-15-1 | Vendor returns: should logging only reserve the units, with stock coming off at pickup? (G-42) | Log the return only on pickup day, after the manifest exists (SOP-15 §4.12) |
| Q-15-2 | Who may witness a destruction? Is a budtender acceptable? | Manager, admin or owner only; never the person doing it |
| Q-15-3 | After G-28 is built, should recall destruction be allowed in the app only once the officer, the contact date and the direction are recorded? | Keep recalled lots out of the app (SOP-15 §4.21) |
| Q-15-4 | Remove the back-office Customer return wizard, or keep it as an owner-only exception tool? (G-45) | Owner only, with a written exception reason |
| Q-15-5 | Keep the destruction hold at 72 hours? | Keep 72 hours |
| Q-15-6 | Sample-pricing rules: enforce at the register and online, or remove the panel? (G-47) | Never sell samples |

**Answered** in the owner reply below (D63–D68).

## Owner reply after SOP-15 + request for SOP-08 (recorded verbatim, slice SOP-08, after SOP-15 merged via PR #1526)

> Thank you! Q1- I would like for you to deep research the proper CCRS method and procedures. It may not be up to us, I want to follow the states requirements. Q2- anyone may witness the destruction. It has to be done on camera as well. Double check the systems procedures match the states requirements with regard to destructions protocol. Q3- let’s not worry too much about recalls. If a product needs to be returned to the vendor, we will create a transfer back to the vendor. It’s rare we have a recall, in the past, it’s been the state requiring the vendor to reach out and request we transfer the product back. In which case we initiate a transfer. Let’s treat recalls like a transfer back to the vendor for now. Q4- remove it. Q5- reduce it to the minimum required by law. Look it up in CCRS please. Q6- I’m not sure what you are referring to, maybe it’s old legacy code? Samples go through receiving, are for employees only, have maximum amounts we can take in and give out. They have a .01 cost. They can not be sold at the register, they cannot be found on the menu. They go directly to the employee samples hub where they are distributed there. At that time they are reduced from inventory. Please make sure this is the correct logic in the code. We spent a ton of time following CCRS exactly as written. So I know our samples branch is damn near perfect already. Make sure you know what you are referring to before removing any panels. CCRS is clear about the process and we built it exactly to CCRS spec. If the panel truly does nothing because our system is properly set up to handle samples, then you may turn it off. But again, make certain you have read and understood it all. This is a big deal, we must treat samples accordingly. I want to skip CCRS reporting and uploads for now. We haven’t fully finished it, and soon, it will be completely automated. Same with the Leafly integration, I want to skip it for now. It’s connected to leaflys production system, it works automatically, I have tested each feature and all works perfect. We can skip everything related to the accounting branch, and anything related to the Lyman dropdown menu. The next major sop I want to work on is new hire onboarding, system management and off boarding employees. Please proceed with this sop next. Follow the standing rules. Thank you!

### What the state requires (research behind D63–D65 and D67)

The owner asked for *"the states requirements"* and to *"look it up in CCRS"*. Every point below was read from the state's own text on 2026-10-28. Nothing is from memory.

- **Returning product to a processor.** WAC 314-55-079(11) (eff. 7/1/26): *"A cannabis retailer may transport product to other locations operated by the licensee or to return product to a cannabis processor as outlined in WAC 314-55-085."* WAC 314-55-085(1): the shipper *"shall notify the WSLCB of the type and amount … name of transporter, information about the transporting vehicle, times of departure and expected delivery. This information must be reported in the traceability system"*. 085(3): *"A complete printed transport manifest on a form provided by the WSLCB … must be kept with the product at all times."* 085(5): only the licensee, an employee or a transport licensee may carry it; drivers 21 or older; sealed, unopened, locked compartment, direct route. 085(4): transport records kept three years. WAC 314-55-087: all records are kept five years.
- **The CCRS manifest.** The LCB's Manifest User Guide (10-27-2025) says: *"Transportation of product in the state of Washington requires submission of the official transportation manifest provided by the LCB."* The file is `manifest_LicenseNumber_YYYYMMDDHHMMSS`, and *"LicenseNumber in the file name must match OriginLicenseNumber"*. So **the retailer, as the origin, uploads the manifest**. *"Upon upload of a successful manifest file, an email will be generated with an attached PDF of the Manifest Report. The sending licensee, receiving licensee … will all receive confirmation emails."* It requires the driver, the vehicle, and estimated departure and arrival times. Items must be inventory already reported to CCRS. Contingency manifests are discontinued. **The LCB text states no lead time** (no "48–72 hours") and no Monday/Wednesday/Friday human confirmation: the confirmation is the automatic email and PDF. The 48–72 hour figure is a POS vendor's practice (POSaBIT), not law.
- **How the retailer's stock decrease is reported.** The CCRS Upload User Guide (2-26) lists the InventoryAdjustment reasons as Destruction, Reconciliation, Lost, Seizure, Theft and Other (Table 5). Table 5 has **no row for a return to a vendor**. The line *"Returned to seller → Other"* that our compliance doc cites is in **Table 4, DestructionReason**, which belongs to the producers' **plant destruction** file, not the InventoryAdjustment file. **Other** with a detail is still the best-supported encoding, but no LCB text says so for a retailer. This stays open in the CCRS register as **U-72** (examiner question), alongside **U-73** (the retailer files Manifest.csv as origin; the guide's file-name rule supports it).
- **Destruction.** WAC 314-55-097 (eff. 4/12/25): waste *"must be rendered unusable before leaving the licensed premises"*, by *"grinding the waste and mixing it with other ground materials so that the resulting mixture is at least 50 percent noncannabis waste by volume"*; other methods need prior LCB approval. *"Licensees must maintain records documenting the final destination and method of all cannabis waste rendered unusable."* **The current rule has no waiting period, no notice to the LCB and no witness requirement.** (The old 72-hour notice was removed by WSR 22-14-111.) WAC 314-55-083(3)(a): cameras must cover any area where cannabis or cannabis waste is *"moved within, processed, stored, or destroyed"*, recording 24 hours at 10 fps, kept 45 days. WAC 314-55-083(4)(c): the traceability system must be kept up to date *"When a lot … of cannabis waste is to be destroyed"*; CCRS receives a **Destruction** adjustment in the weekly file.
- **Recalls.** WAC 314-55-225: an affected licensee must *"Immediately notify the local LCB enforcement officer"*, secure and isolate the product, and is *"prohibited from destroying any affected product prior to notifying the LCB and coordinating with the local LCB officer on destruction activities."* The processor *"must immediately notify all licensees that received affected product"*.
- **Trade samples.** WAC 314-55-096(1)(i): *"Trade samples may only be given to and used by licensees or current paid employees … Trade samples may not be sold, nor provided as employee compensation, incentive, or reward."* 096(1)(j): retailers track incoming and outgoing samples in the traceability system, record each employee and product type, and give no more than 30 units per employee per quarter. 096(1)(f)(ii): a processor may give a retailer no more than 120 units per quarter. The LCB CCRS FAQ: a trade sample's TotalCost is **$0.01**.

### What the samples audit found (Q-15-6, the owner's *"make certain you have read and understood it all"*)

| Owner's rule | What the code does | Verdict |
|---|---|---|
| *"Samples go through receiving"* | A manifest line flagged as a sample, or priced $0, becomes a lot with `is_sample = true` (`intake-parser.ts` L448), in Quarantine like every lot (`intake-store.ts` L876) | Correct |
| *"have maximum amounts we can take in"* | Finalize is refused if accepting would pass the processor's 120-unit quarterly cap (`intake-store.ts` L1100, L1368–1388); each accepted sample is written to the sample ledger (L1843) | Correct |
| *"and give out"* | 30 units per employee per quarter on the samples hub (`trade-samples.ts`) | Correct |
| *"They have a .01 cost"* | CCRS TotalCost for a sample is `TRADE_SAMPLE_TOTAL_COST` (`ccrs-preflight-core.ts` L182); samples are not billable (`lot-cost-classification-core.ts`) | Correct |
| *"They go directly to the employee samples hub … At that time they are reduced from inventory"* | The hub lists only `is_sample` Active lots with stock (`trade-samples.ts` L391–395); giving a sample posts a negative `employee_sample` adjustment (L335–340), sent to CCRS as **Other** (`samples/actions.ts` L37–38) | Correct |
| *"They can not be sold at the register, they cannot be found on the menu"* | **Not enforced.** No register, menu or product-onboarding code reads `is_sample`. Product Onboarding seeds a draft for every lot on the manifest (`catalog-drafts.ts` L370–373); the register's lot draw picks any Active lot with stock that has the product's key, oldest first (`sale-lot-read.ts` L47–53); the register menu and barcode index check only status and quantity (`api/pos/menu/route.ts` L188–190, L420–424). A sample lot keeps the product's SKU as its key (`intake-parser.ts` L438), so a sale of the same product can draw the sample lot. Only a review warning says samples must not be sold (`intake-review-core.ts` L120–124) | **Gap, S1** (F-15-20, G-51) |
| The **Sample-pricing rules** panel on Returns & Destruction | Saves the legacy `sample_settings` table (migration 0042). Its functions (`sample-guardrails.ts`) are called only by a self-test. It plays no part in the samples branch above | **Dead (legacy).** Safe to remove; it protects nothing today, and the real protection is G-51 |

### Decisions derived (each traced to the words above)

| # | Decision | Source phrase |
|---|---|---|
| D63 | **Vendor returns follow the state's method exactly** (resolves Q-15-1; G-42 **APPROVED**, rewritten). (1) Processor's written acceptance first. (2) **Greenway, as the origin, files the CCRS manifest** (Manifest.csv upload, driver, vehicle, departure and arrival times) and waits for the LCB's automatic success email with the manifest PDF; nothing moves before that. (3) The **printed CCRS PDF** travels with the product; only the owner, an employee 21+ or a transport licensee carries it, sealed, locked, direct (WAC 314-55-085). (4) **Logging reserves the units** (out of sale, not off on-hand); on-hand comes off and the CCRS **Other** adjustment posts only when the product **departs**. (5) The checklist's "48–72 hours" and "LCB confirms Mon/Wed/Fri" are removed: they are not LCB text (F-15-19). (6) The adjustment encoding stays **Other + detail** until the examiner answers U-72; the miscited "Returned to seller" line is corrected (F-15-18). | "Q1- I would like for you to deep research the proper CCRS method and procedures. It may not be up to us, I want to follow the states requirements." |
| D64 | **Anyone may witness a destruction, and every destruction is done on camera** (resolves Q-15-2). The witness is any second person (employee, manager, admin or owner), not the person rendering the waste. The law has no witness rule, so this is a store control. The destruction is done in a camera-covered area (WAC 314-55-083(3)(a)); the record notes the camera and the time so the footage can be found within the 45-day retention. The app's completion checks match WAC 314-55-097 (method, mix, the 50% attestation, final destination). It lacks a camera field and does not require the witness, so G-43 is **APPROVED** with "witness required (anyone)" and a camera reference added. | "Q2- anyone may witness the destruction. It has to be done on camera as well. Double check the systems procedures match the states requirements with regard to destructions protocol." |
| D65 | **A recall is handled as a transfer back to the vendor** (resolves Q-15-3). When the state has the vendor ask for the product back, Greenway initiates the vendor return (D63) with reason **Recall**. Recalled product is **never destroyed by us**. Because the law still applies, the admin (recall coordinator, D37) notes the vendor's request and tells the LCB officer (WAC 314-55-225), and the lot stays out of sale. G-28's recall-destruction design is withdrawn; G-42 keeps the recall reason. | "Q3- let's not worry too much about recalls. If a product needs to be returned to the vendor, we will create a transfer back to the vendor… Let's treat recalls like a transfer back to the vendor for now." |
| D66 | **Remove the back-office Customer return wizard** (resolves Q-15-4; G-45 **APPROVED** as removal). Customer returns go through the register's **Return an item** and the **Returns desk** only. Until it is removed, nobody uses it. | "Q4- remove it." |
| D67 | **The destruction hold is set to the legal minimum: 0 hours** (resolves Q-15-5). The current WAC has no waiting period. The setting already allows 0 (`disposition-core.ts` L33). The owner or admin sets **Hold (hours)** to **0** on Returns & Destruction. New gap **G-50**: the code default (72, L32) and the panel text change to 0 and "no legal hold". Scheduling still quarantines the lot and records the event; CCRS still receives the Destruction adjustment in that week's file. | "Q5- reduce it to the minimum required by law. Look it up in CCRS please." |
| D68 | **Samples: the owner's rules are the specification. The register and menu exclusion must be built; then the legacy panel is removed** (resolves Q-15-6). The audit (table above) found everything correct except the register and menu exclusion. New gap **G-51 (S1)**: a sample lot never gets a product draft, never enters the register's menu or barcode index, is never drawn by a sale, and never reaches the website. The **Sample-pricing rules** panel is dead legacy code; G-47 is **APPROVED** as removal, built with G-51 so the screen never suggests protection that does not exist. | "Samples go through receiving, are for employees only, have maximum amounts we can take in and give out. They have a .01 cost. They can not be sold at the register, they cannot be found on the menu… If the panel truly does nothing because our system is properly set up to handle samples, then you may turn it off." |
| D69 | **Skip SOP-16 (CCRS reporting and uploads), SOP-14 (Leafly), everything in the accounting branch, and the Lyman menu for now. The next SOP is SOP-08: new hire onboarding, system management and offboarding.** These are left out of SOPs and audits until the owner asks. | "I want to skip CCRS reporting and uploads for now… Same with the Leafly integration… We can skip everything related to the accounting branch, and anything related to the Lyman dropdown menu. The next major sop I want to work on is new hire onboarding, system management and off boarding employees." |

### Applied in slice SOP-08

- **D63–D68 applied** in `docs/sop/SOP-15-returns-vendor-destruction.md` **v1.1**. New findings F-15-18…F-15-21; gaps G-42, G-43, G-45 and G-47 **APPROVED**; new **G-50** (hold default 0) and **G-51** (samples kept off the menu and register, **S1**). No code changed.
- **D69 applied** in the roadmap (`02-SOP-CATALOG-AND-ROADMAP.md`) and `README.md`. SOP-08 is written in this slice.
- **SOP-08 written** as `docs/sop/SOP-08-onboarding-system-access-offboarding.md` **v1.0** (verified at `bad718b4`), per the request *"The next major sop I want to work on is new hire onboarding, system management and off boarding employees."* Findings F-08-1…F-08-10 and F-08-C (one **S1**: F-08-1, every new person is created Active so the Activate gate never runs); gaps G-52…G-58 PROPOSED; open questions below. The owner's books-87 rule (users separate from employees) is kept in every interim rule.

### Open questions raised by slice SOP-08

| # | Question (short form) | Interim rule |
|---|---|---|
| Q-08-1 | May we add an owner-set link between a user and an employee file (never creating an employee, books-87)? (G-53) | Keep them separate; paper handbook route; both halves of offboarding by hand |
| Q-08-2 | When an employee with a sign-in is terminated, should the app deactivate the sign-in in the same step (with a confirmation)? (G-54) | Same-day Half 2 by the owner or admin (form 8.3) |
| Q-08-3 | Visitor log: paper, or build it in the app? (G-57) | Paper form 8.5 at the back door |
| Q-08-4 | Does every budtender get a back-office sign-in, or are some PIN-only? | Every budtender gets a sign-in (SOP-08 §4.4) |
| Q-08-5 | May managers press Activate and Terminate, or only the owner and admins? | Managers may; they tell the owner the same day |

---

## Owner reply after SOP-08 + request for the SOP Library and a fix plan (recorded verbatim, after SOP-08 merged via PR #1527)

> Thank you! Q-08-1- yes, built right, professionally and of enterprise grade standards. Q-08-2- yes. Q-08-3- paper is fine for now. Q08-4- yes, everyone will get back office access. Q-08-5- I would like to modify this to be owner admin only. No manager access. I would like to take a break from the sop and audit work, we have covered the majority of what I want to have on hand as far as sops. I want you to now build for me a new page in the employee drop down menu, that has all of the current sop you have written, organized professionally. Everything about this new page should follow the apps styles fonts colors themes etc. it should be easy to find the sop I need to read. The page should be of enterprise grade quality. A professional ui and user experience. Build the page and load all the sop into it. Then stop, report back with a summary report of what was done. I want to start going through all of the audits gaps and issues it’s found. The main branches of the system have been audited now and I think it makes the most sense to stop and fix now, then use what money is left over to audit and fix things like digital content and such. Customers, loyalty, online orders are all solid right now. Worth doing the audit on them still, but probably won’t need an sop for them. Please proceed with the new page and loading all sop into it professionally. Then report back with your professional expert opinion on how we should proceed with the fixes. Should we go in the same order as we did for the sop creation? It was good ordering, priority wise in my opinion. I want your opinion too though. Maybe another area struggles more and needs more attention. Or maybe the fix we want to work on first requires fixing this other thing first. I don’t know, I’m relying on you to guide me on what’s right and professional. Follow the standing rules. Thank you. Minimal testing. I will test and inspect the new page. Thank you.

### Decisions derived (each traced to the words above)

| # | Decision | Source phrase |
|---|---|---|
| D70 | **Link a user to an employee file** (resolves Q-08-1; G-53 **APPROVED**). Built to enterprise standard: set only by the owner or an admin, audited, never creates an employee (books-87 stays). | "Q-08-1- yes, built right, professionally and of enterprise grade standards." |
| D71 | **Terminate deactivates the linked sign-in in the same step, with a confirmation** (resolves Q-08-2; G-54 **APPROVED**). | "Q-08-2- yes." |
| D72 | **The visitor log stays on paper for now** (resolves Q-08-3; SOP-08 form 8.5 is the procedure; G-57 **DEFERRED**). | "Q-08-3- paper is fine for now." |
| D73 | **Every employee gets a back-office sign-in** (resolves Q-08-4). | "Q08-4- yes, everyone will get back office access." |
| D74 | **Activate, Terminate and Rehire are owner and admin only; managers do not have them** (resolves Q-08-5; new **G-59 APPROVED**). Until built, managers never press them (SOP-08 v1.1 §2). | "Q-08-5- I would like to modify this to be owner admin only. No manager access." |
| D75 | **Pause SOP and audit writing. Build the SOP Library page in the Employee menu (all SOPs, app styles, easy to find). Then the fix phase starts; customers, loyalty and online orders are audited later but probably need no SOP; digital content is audited and fixed with the remaining budget.** | "I would like to take a break from the sop and audit work … build for me a new page in the employee drop down menu, that has all of the current sop you have written … I want to start going through all of the audits gaps and issues it's found." |

### Applied

- **D70-D74** in `docs/sop/SOP-08-onboarding-system-access-offboarding.md` **v1.1** and in `05-GAP-REGISTER.md` (G-53, G-54 APPROVED; G-57 DEFERRED; new G-59).
- **D75**: the SOP Library is built at **Employee → SOP Library** (`/admin/staffing/sop-library`); it reads `docs/sop/*.md` directly, so every SOP update appears there automatically. This delivers the reading and printing parts of **G-06**. The fix-phase recommendation is in `06-FIX-PHASE-PLAN.md`.


---

## Owner reply to the fix-phase plan (recorded verbatim, after PR #1528)

> Thank you! I agree with the order. I want to add context about the bookkeeping and accounting branch. It’s nearly built out entirely. It has not been connected to anything business related yet. I will finish it at some point, but getting the pos system built and working is far more important right now. So with that said, books accuracy does not worry me. I have other bookkeeping services I use still so we have time to finish building it. We need to protect the cannabis license first. Please complete phase 0 and phase 1 before reporting back to me with a summary report of what has been done. Follow the standing rules. Thank you!

### Decisions derived (each traced to the words above)

| # | Decision | Source phrase |
|---|---|---|
| D76 | **The fix order in `06-FIX-PHASE-PLAN.md` is approved as written.** Phase 1 (lot lifecycle, license) stays ahead of Phase 2 (cash/books). **Phase 0 and Phase 1 are done before the next report.** | "I agree with the order." · "We need to protect the cannabis license first. Please complete phase 0 and phase 1 before reporting back to me" |
| D77 | **Books accuracy is not a current worry.** The bookkeeping branch is nearly built but not yet connected to business events, and outside bookkeeping services are still in use. Fixes that only post to the books (for example G-12, G-14, G-48) stay in their planned phase and do not jump the queue. A license-protecting fix never waits on a books posting. | "books accuracy does not worry me. I have other bookkeeping services I use still so we have time to finish building it." |

### Applied

- **D76** in `06-FIX-PHASE-PLAN.md` (status → approved; progress table).
- **D77** in `06-FIX-PHASE-PLAN.md` §2 note.

## Owner message 4 (recorded verbatim, fix phase, after Phase 1)

> Thank you. for completeness, please build the photo upload (G-43), as well as a video upload just in case. please also build the printable vendor-return packet (G-42). then i want you to move on to phase 2, Cash, in SOP order 01 → 02 → 03: per-drawer figure, then second-person count, then over/short warnings; post drops, then deposit-to-bank books, then deposit bag screen and end-of-day sheet. please complete the full phase before reporting back with a summary report of what was built. i have already applied all migrations. i am testing and inspecting the work now. please go above and beyond for me. follow the standing rules and never guess. thank you.

The list in this message ends at *"deposit bag screen and end-of-day sheet"*. The plan's Phase 2 table (`06-FIX-PHASE-PLAN.md` §3, rows 2.1–2.8) also has row 2.7 *"Master till items: denomination log, mix standard, printable sheet, supply run, any-employee count"* and row 2.8 *"Returns in the books and excise Box 1"*. Those words are the plan's, not the owner's.

## Owner message 5 (recorded verbatim, during Phase 2.7c)

> Please finish phase 2. My list must have gotten cut off so I was worried you were off doing something random. Please finish phase 2. Then report back with a full summary report of everything that has been done. Also, since I have your attention now, pr #1547 failed to build in vercel. It’s the only one to out of phase 2s work. Please make sure to go back and fix it too. The error was npm run build exited with 1. Please finish phase 2. Thank you!

### Decisions derived (each traced to the words above)

| # | Decision | Source phrase |
|---|---|---|
| D78 | **Phase 2 is the whole plan table, rows 2.1–2.8**, including 2.7 (master till items) and 2.8 (returns in the books, excise Box 1). The owner's list in message 4 was cut short, not a narrower scope. | "Please finish phase 2. My list must have gotten cut off" |
| D79 | **A failed Vercel deployment on a Phase 2 merge is fixed as part of Phase 2**, and reported. | "pr #1547 failed to build in vercel … Please make sure to go back and fix it too." |
| D80 | **Report after Phase 2 with a full summary of everything done.** | "Then report back with a full summary report of everything that has been done." |

### Correction (rule: quote the owner verbatim)

Progress rows for Phase 2.7a and 2.7b quoted *"Master till items: …"* as **owner message 4**. Those are the plan's words (row 2.7), not the owner's. Fix Phase 2.7c corrected each one to cite *plan row 2.7* (`06-FIX-PHASE-PLAN.md` §7 rows 2.7a and 2.7b; `03-FINDINGS-LEDGER.md` F-00-7 and F-01-8; `05-GAP-REGISTER.md` G-02; SOP-01 revision 1.8; SOP-02 revisions 1.6 and 1.7).

## Owner message 8 (recorded verbatim, Fix Phase 6 / Fix E: answers to the shift-end and end-of-day strategy paper)

> Thank you. I didn't even have to tell you what I needed your help with fixing, incredible!! You nailed it exactly, this is the exact thing I was going to have you fix for me! Please read my answers, I posted them with the questions. Complete all tasks, then report back with a summary report. Follow the standing rules. Go above and beyond. Thank you!

Answers, written under the questions in the strategy paper (verbatim):

> **Q-E-1:** I have 2 cashiers on shift at all times. 2 in the morning, 2 at night. Sometimes I have a 3rd cashier on busier days. We will have 3 registers with 6 removable inserts. 8am to 4pm and 3pm to 11pm.
>
> **Q-E-2:** No solo closer or opener.
>
> **Q-E-3:** I have plenty of registers and inserts, so option b if not obvious at this point.
>
> **Q-E-4:** Please change it to assembled and verified at night, and blind counted in the morning.
>
> **Q-E-5:** Yes please do this.
>
> **Q-E-6:** Block. I don't want to clock out on the register change out step. A lot of times they count out early to let the new employee add their till ahead of their shift, so they can finish other tasks if needed before they clock out. Anyone can clock in and out on a locked register so we can use that for now.
>
> **Q-E-7:** Warn please
>
> **Q-E-8:** I think either is fine. I don't want to make it too difficult or time consuming to get out of there on time. So I think it can be done by either the night manager or morning manager. But don't build it this way just because I say to. I want your professional opinion on this one. I don't know what the enterprise grade solution to this one is. We are a small store, but this software could be used by someone much bigger that I, so I want to build it like dutchie, or AIQ, or any of the other massive players in the retail pos space. We are competing for the best pos ever built. So let's keep up with that strategy and build this one like the big boys would.
>
> **Q-E-9:** There is always a lead or manager at open and close.
>
> **Q-E-10:** The tip jar is pooled for the morning crew, and pooled for the night crew. At shift change the tips are counted and evenly distributed to the two employees. This is the amount to be reported on everyone's own close till summary report. I want everyone to be completely accountable for their register.

### Decisions derived (each traced to the words above)

| # | Decision | Source phrase |
|---|---|---|
| D81 | **Option B: cashier-accountable inserts.** Each cashier counts in their own insert at the start of their shift and closes it (blind, plus the D2 second count) at the end. One cashier, one insert, one session. Two shifts a day (8am–4pm, 3pm–11pm), 2 cashiers each and sometimes a 3rd; 3 registers, 6 inserts. | Q-E-1 *"We will have 3 registers with 6 removable inserts. 8am to 4pm and 3pm to 11pm."*; Q-E-3 *"option b if not obvious at this point."* |
| D82 | **The night deposit is assembled and verified, not counted by denomination.** The closer pulls each till's takings and drops, checks each stack against its line on the Deposit bags screen and ticks it; the bag total is the expected deposit. The morning blind recount by a different employee (D24) is the independent count. Counting by denomination stays available when a stack does not match. | Q-E-4 *"Please change it to assembled and verified at night, and blind counted in the morning."* |
| D83 | **Verify till is retired.** The morning blind recount of the bag is the verify. The old button is removed; a stale post is refused and audited (`till.verify_retired`). Past verified drawers keep their history. | Q-E-5 *"Yes please do this."* |
| D84 | **Clock-out is blocked while the employee still owns an open drawer, and closing a drawer never clocks anyone out.** A cashier may close early so the next cashier can count in, then finish other work and clock out later. Clock in and out happens on the locked register screen. Manager edits of a punch are not blocked. | Q-E-6 *"Block. I don't want to clock out on the register change out step. A lot of times they count out early … Anyone can clock in and out on a locked register"* |
| D85 | **Count-in float check warns, never blocks.** A count-in that differs from the register's standard float shows the difference, is saved, and is audited (`drawer.float_warning`). | Q-E-7 *"Warn please"* |
| D86 | **No solo close or open.** The D2 second count at close stays required; no "awaiting second count" path is built. | Q-E-2 *"No solo closer or opener."* |
| D87 | **Reconcile timing (professional call, as asked).** Either the night or the morning manager may reconcile. The window closes when the bag is sealed: sealing **warns** (never blocks) and audits `deposit_bag.sealed_unreconciled` when a drawer in the bag is still unreconciled. The EOD report reads *"Closed — N drawers awaiting manager reconcile"* until every drawer is reconciled, then *"Final"*. This is the pattern the large POS vendors use (blind close at the till, then an asynchronous manager review with a deadline), so the night crew is not held back and nothing is skipped. | Q-E-8 *"either the night manager or morning manager. But don't build it this way just because I say to. I want your professional opinion … build this one like the big boys would."* |
| D88 | **A lead or manager is always present at open and close**, so the manager-only EOD report and reconcile always have someone to do them. No new permission is needed. | Q-E-9 *"There is always a lead or manager at open and close."* |
| D89 | **Crew tip pool, split evenly.** Each crew (morning, night) pools tips. At close the cashier enters the crew pool and the number of people; the app splits it in whole cents (rounding down; any leftover cents stay in the jar for the next split) and stores **that cashier's share** as their own tips on their own close summary. "My own tips" stays available. | Q-E-10 *"evenly distributed to the two employees. This is the amount to be reported on everyone's own close till summary report. I want everyone to be completely accountable for their register."* |
| D90 | **Shift change on Option B.** The outgoing cashier closes early (blind + second count, D2), the incoming cashier counts in a fresh insert on the same register. One open drawer per register is already enforced, so the two never overlap on one register. | Q-E-1, Q-E-3, Q-E-6 *"they count out early to let the new employee add their till ahead of their shift"* |

### Applied

Fix Phase 6 / Fix E (gaps G-61 to G-66): SOP-01 v1.10 and SOP-03 v1.6, the concierge KB, and the ledgers 03/04/05/06. No migration.

G-71c (D102, D104): migration `0332_money_path_smoke_test.sql` (manual; rollback; PG check `scripts/recon/money-smoke-0332-pg-check.sql` proves the grants, that nothing is left, and reproduces R-RET failing at the return step with 42501) adds `platform_money_smoke_test()`: as the server, a test till open, register sale, stock decrement, draft ledger entry, customer return, cash drop and till close, always rolled back. Pure `money-smoke-core.ts` (33 self-tests) explains a failed step in staff words with the fix; folded into the same daily platform-health report and email (no new cron).

G-71d (D102, D104): migration `0333_platform_error_events.sql` (manual; rollback; PG check `scripts/recon/platform-errors-0333-pg-check.sql` proves append-only grants, RLS, constraints, the spike count and the alert claim) adds the append-only `platform_error_events`. `src/instrumentation.ts` `onRequestError` records unhandled server errors; a tap on the service-role client's fetch (`src/lib/supabase/db-error-tap.ts`, on top of the L-27 floor) records 42501 / missing-object refusals even when the code handled them (the R-RET blind spot). Pure `platform-errors-core.ts` (47 self-tests): staff are emailed and pushed on the first permission refusal, the third missing object or the fifth crash in 10 minutes, once per kind per hour; messages scrubbed; the 24-hour digest joins the daily platform-health email (no new cron).

### Numbering note

Owner messages 6 and 7 are cited throughout the SOPs and ledgers (Phase 2.1b/2.8b/2.9 and the receiving work) but were never copied into this file. This message is therefore recorded as **owner message 8**, so that no existing citation changes meaning.

## Owner message 9 (recorded verbatim, Fix Phase 6F: tip accountability and the return policy)

> Thank you. Before we move on. I want to make sure the tip logic is what I'm expecting. The tips are pooled between the two cashiers, each register has a tip jar at it. So when a cashier closes out their till, I want them to record their share of the tips in that form like it was before. Is that still the case here? All the other logic regarding tips is probably correct, I haven't looked yet. I just want to make sure the cashier is accountable for their tips too. We are a cash only business, so pooled tips won't show up in the system until they are reported. The last thing I need your help with is changing the policy for allowing customer returns. Right now we require they be a loyalty member. But after discussing the matter with my team, it would be better if this were changed to allow anyone to return products so long as they have the original packaging and the receipt to go with it and it falls within the 7 day return period. But because we are an enterprise grade platform, we shouldn't just change the behavior in code, we should allow it to be a setting in the register activity page, so we can toggle it on and off if we want to. I also want to have a setting for choosing a return window as well as the types of products we allow to be returned. That way everything can be adjusted if needed. Please complete these tasks then return with a summary report please. Follow the standing rules. Thank you!

### Decisions derived (each traced to the words above)

| # | Decision | Source phrase |
|---|---|---|
| D91 | **Each cashier records their own tip share on their own close (unchanged).** The iPad close form still offers "Crew tip pool" (type the whole jar and the number of people; the server stores this cashier's share, D89) and "My own tips". | *"when a cashier closes out their till, I want them to record their share of the tips in that form like it was before"* |
| D92 | **The tips box is now required on the iPad close.** Blank blocks the close; a typed 0 is a real counted-zero jar. Before this, blank was allowed and saved as "not recorded". The back-office close keeps blank for the case where the cashier is not present to count their jar, and that close shows tips "not recorded". | *"I just want to make sure the cashier is accountable for their tips too. We are a cash only business, so pooled tips won't show up in the system until they are reported."* |
| D93 | **Anyone may return by default; "Loyalty members only" is a toggle.** The setting is at Register Activity → Return policy. Off (the default) means anyone with the original receipt may return. On restores the old loyalty-member gate. | *"allow anyone to return products so long as they have the original packaging and the receipt … we should allow it to be a setting in the register activity page, so we can toggle it on and off"* |
| D94 | **The return window is a setting:** whole days, 1 to 60, default 7. Purchase day = day 0, Pacific calendar days. It replaces the hard-coded 15 days. | *"it falls within the 7 day return period … a setting for choosing a return window"* |
| D95 | **Returnable product types are a setting.** Every category is listed; unticked types are refused at the register and at the returns desk, and the reason is shown. Sales recorded before categories were stamped on each line are not blocked. | *"as well as the types of products we allow to be returned"* |
| D96 | **The receipt and the original packaging stay mandatory and are not settings.** The receipt number is how the sale is found. WAC 314-55-079(12) requires the original packaging with the lot ID legible. A manager PIN still approves every return. | *"so long as they have the original packaging and the receipt to go with it"* |

### Applied

Fix Phase 6F (gaps G-67, G-68): a new settings page at `/admin/registers/return-policy` (a site_settings row; no migration). It feeds the returns desk, the iPad returns lookup, the printed receipt policy, the FAQ and the concierge KB. The iPad tips box is now required. Docs updated: SOP-01, SOP-15, and the ledgers 04/05/06.

## Owner message 10 (recorded verbatim, R-RET: customer returns stopped working after Fix Phase 6F)

> i need your help fixing the customer returns feature. it is not working for me anymore. we recently modified the logic so that anyone can make a return rather than just loyalty members. however, i can not return a sale on the register nor in the back office returns page. the back office keeps saying "⚠ No completed sales matched. Only completed orders can be returned.". the front register says, "the return was not saved and nothing was changed: permission denied for function record_customer_return." please look into why this is not working anymore and apply the fixes necessary to get it working again. for added context, the sale i am trying to return was made a few minutes prior to making the return. clone a copy of the repo, read agents.md, the standing rules, and then proceed with the enhancements and hardening. follow the standing rules. thank you. I have another agent finishing up a small slice, so please complete all work, but do not push or merge to the repo until i tell you it is safe to do so. complete all work, then stop and let me know what was wrong, what was done, and what i need to do to get it working again. i have rebuilt the register after updating the repo on my laptop, so the front register is up to date. thank you.

### Decisions derived (each traced to the words above)

| # | Decision | Source phrase |
|---|---|---|
| D97 | **The register failure is a database grant, not the 6F policy.** Supabase stopped giving new objects automatic grants on 2026-10-30 (discussion #45329). Migration 0308 revoked EXECUTE on `record_customer_return` from everyone and never granted the server role (`service_role`), so every return is refused. Migration **0330** grants the server role (only) on every function a migration revoked, catches up anything else in `public` the server cannot reach (the append-only ledgers only ever get select + insert), and sets default privileges for later objects. Nothing is opened to `anon` or `authenticated`. Grants only, so it can be run before the code is deployed. | *"the front register says, "the return was not saved and nothing was changed: permission denied for function record_customer_return.""* |
| D98 | **The back-office search finds a sale by what is on the receipt.** Register sales are saved as "Walk-in" with a GWY- number that is not printed, so searching by name or receipt found nothing. The search now takes the 8-character receipt number, the fun name, the GWY- order number, the loyalty member's name (from the member record) or phone. When nothing matches, the message says what was searched and what to type; a receipt that was found but is not completed says so. | *"the back office keeps saying "⚠ No completed sales matched. Only completed orders can be returned." … the sale i am trying to return was made a few minutes prior"* |
| D99 | **A permission error is explained in plain words.** Any "permission denied" from the database on the return, hold, vendor-return and non-cannabis paths now names the object and says to run 0330 in the Supabase SQL editor. A guard test fails the build if a later migration revokes a function without granting the server role, or creates a table without a server grant. | *"apply the fixes necessary to get it working again … proceed with the enhancements and hardening"* |

### Applied

R-RET (gaps G-69, G-70; findings F-15-22, F-15-23): migration `0330_service_role_grants.sql` (manual, rollback shipped, PG check `scripts/recon/service-role-grants-0330-pg-check.sql`), `rpc-fallback-core.ts` permission-denied explanation, `return-search-core.ts` (pure) + `searchReturnableOrderLines` in `disposition.ts`, the wizard's search box and message, test `tests/compliance/r-ret-service-role-grants.test.ts`. Docs: MIGRATIONS_TO_RUN, SOP-15 v1.14, concierge KB, ledgers 03/04/05/06. Not pushed until the owner says it is safe (*"do not push or merge to the repo until i tell you it is safe to do so"*).

## Owner message 11 (recorded verbatim, R-RET merge and platform-change monitoring)

> thank you. please push and merge the slice so I can inspect and test the new update. I am guessing this has raised a good gap that we should monitor. should we be monitoring supabase and vercel for issues like this that could cause real issues due to us not knowing about it until we run into the problem in production. how does an enterprise grade solution make certain that things like this cant or wont cause disruptions to business. please merge, then let me know your professional expert opinion on how we can stay ahead of these things in the future. follow the standing rules. thank you.

### Decisions derived

| # | Decision | Source phrase |
|---|---|---|
| D100 | **R-RET is cleared to push and rebase-merge.** | *"please push and merge the slice so I can inspect and test the new update"* |
| D101 | **Platform-change monitoring is an open gap (G-71, PROPOSED, not built).** The owner asked for an expert opinion first; the recommendation (vendor changelog watch, a daily database-grants health check, a production smoke test of the money paths, version pinning and a pre-deadline review) is given in the reply to this message. Nothing is built until the owner picks from it. | *"should we be monitoring supabase and vercel for issues like this … let me know your professional expert opinion on how we can stay ahead of these things in the future"* |

## Owner message 12 (recorded verbatim, build the platform early-warning items 1-4)

> Thank you. Let’s build 1-4 first. I see real value in all of them. Let’s do two rounds of building, two slices each round. Push and merge each slice individually. Update the standing rules so we don’t rely on the database to do things for us and we are more deliberate about how we communicate with the database. Follow the standing rules. Thank you!

### Decisions derived

| # | Decision | Source phrase |
|---|---|---|
| D102 | **G-71 is approved and split into four slices built in two rounds.** Round 1: G-71a daily database health check (item 1) and G-71b platform-changes register with a monthly review (item 2). Round 2: G-71c daily money-path smoke test (item 3) and G-71d error alerting (item 4). Item 5 (version pinning) is not in scope yet. | *"Let’s build 1-4 first. I see real value in all of them. Let’s do two rounds of building, two slices each round."* |
| D103 | **Each slice is its own PR, pushed and rebase-merged on its own** once CI is green, then production is verified. | *"Push and merge each slice individually."* |
| D104 | **New standing rule: the code never relies on database defaults.** Every migration writes out its grants (service_role yes, anon/authenticated only when meant), every table and function the code uses is listed in a generated contract that CI checks against the migrations, and every database call reads and explains its error. Written as AGENTS.md rule 15 in G-71b. | *"Update the standing rules so we don’t rely on the database to do things for us and we are more deliberate about how we communicate with the database."* |

### Applied

G-71a (D102, D104): generated DB contract (`src/lib/platform/db-contract.generated.json`, built by `scripts/platform/build-db-contract.ts`, checked by `tests/compliance/g71a-db-contract.test.ts`), pure `db-contract-core.ts` (34 self-tests), migration `0331_platform_health.sql` (manual; rollback; PG check `scripts/recon/platform-health-0331-pg-check.sql`), daily cron `/api/cron/platform-health`, page Admin → Platform health. Found while building: 0330's default privileges would have given the server UPDATE/DELETE on the new append-only log; 0331 takes them back explicitly (the D104 lesson).

G-71b (D102, D104): platform changes register `src/lib/platform/platform-changes.ts` (10 researched vendor changes with links, deadlines, impact and action; 36 self-tests) mirrored in `docs/PLATFORM-CHANGES.md`; the daily platform-health cron also sends the monthly review (once per Pacific month) and 30/7/1-day and overdue warnings, each claimed in `compliance_reminder_log`; the register on Admin → Platform health. AGENTS.md gains **standing rule 15** (be deliberate with the database: explicit grants and revokes, PG checks prove grants, the DB contract, read and classify every error) quoting the owner's words, and **standing rule 16** (monthly platform review). Open now: `supabase-js-node20` is action-needed (CI still runs Node 20; item 5). No migration.

## Owner message 13 (recorded verbatim, R-RET-2: the second item of a sale could not be returned; plain-English errors; item 5 and Node.js 20)

> thank you. is this everything from the original list? all of this is built except for item 5?
> 1: Daily database health check plus email alert, Small; no new services, Any repeat of this incident, caught the morning it happens
> 2: Platform-changes list plus monthly vendor review in the standing rules, Docs only, Known deadlines arriving unnoticed
> 3: Daily test run of sale, return and till, Medium, Any break in the money paths, from any cause
> 4: Error alerting (free tier or log forwarding), Small, Problems that only show up under real use
> 5: Locked versions plus upgrade pull requests through CI, Small, Surprise breakage from library updates.
> I want to build item 5 if you think, in your expert professional opinion, that we should include it too. what should we do about the node.js 20 and supabase ending support for it. is this important? before we build item 5 or the deal with the node.js 20 issue. we need to go back to the returns. my test sale was two products in one sale. my first test return was to return one of the two items. that worked. so then I tried to return the second item from that sale, and it rejected it. it gave me the error, "refund exceeds what the customer paid for the returned quantity (max 0.00) reduce the refund." please look into this issue and fix it for me so I can make any refund necessary. please make the errors be more plain english. I dont ever understand what the error actually is telling me. follow the standing rules. thank you.

(The owner attached a photo of the register's Return screen: **OG Kush (1g) $18.70, "1 of 2 returnable (1 already returned)"**, Wrong item, Restock, both attestations ticked, and the red message *"Refund exceeds what the customer paid for the returned quantity (max 0.00). Reduce the refund."*)

### Decisions derived

| # | Decision | Source phrase |
|---|---|---|
| D105 | **Returns come first; item 5 and the Node.js 20 move wait.** R-RET-2 is its own slice, pushed and merged before anything else. The owner gets an expert opinion on item 5 and on Node.js 20 in the reply, and neither is built until the owner says so. | *"before we build item 5 or the deal with the node.js 20 issue. we need to go back to the returns."* |
| D106 | **Every unit of a sale line can be refunded, one return at a time.** The refund limit is the SMALLER of what the customer paid for the units coming back now and what is still unrefunded on the whole line. The old limit (this return's price minus every earlier refund on the line) gave the second unit of a 2-unit line a limit of $0.00. The same fix applies to Other Inventory (non-cannabis) returns. The protection stays: a refund can never be more than the customer paid. | *"so then I tried to return the second item from that sale, and it rejected it … (max 0.00) … fix it for me so I can make any refund necessary."* |
| D107 | **Return and database errors are written in plain English.** Each message says what happened and what to do, with amounts in dollars and no system words (COMPLETED, line, integer cents, constraint, permission denied). Database errors are translated by code (duplicate, missing record, value not allowed, blank field, wrong format, busy, timeout, network, and our own functions' reasons without the function name). | *"please make the errors be more plain english. I dont ever understand what the error actually is telling me."* |

### Applied

R-RET-2 (D105–D107; gap G-72, finding F-15-24): `refundCeilingMinor`, `refundTooHighMessage` and `dollars` in `src/lib/inventory/disposition-core.ts` (pure; self-tests replay the owner's case), used by `createCustomerReturn` (`disposition.ts`, register + Returns desk + back office) and `createNonCannabisReturn` (`noncannabis/returns.ts`). Plain-English messages in `disposition-core.ts`, `pos/returns-core.ts`, `pos/returns-store.ts`, `disposition.ts`, `noncannabis/returns.ts`; `plainDbError` in `src/lib/db/rpc-fallback-core.ts` behind `dbErrorForStaff` (every caller benefits) and a plainer permission message. Test `tests/compliance/r-ret2-refund-ceiling.test.ts`. Docs: SOP-15 v1.15 §5.1, SOP-01 §4.23 and its message table, concierge KB, ledgers 03/05/06. No migration and no iPad rebuild (the register calls the server for returns).

## Owner message 14 (recorded verbatim, G-71e: item 5, locked versions plus upgrade pull requests through CI, and the Node.js fixes)

> Thank you. Please now complete item 5 to close all gaps. Fit inside this slice the node.js fixes too please.

(Item 5 of owner message 13's list: *"5: Locked versions plus upgrade pull requests through CI, Small, Surprise breakage from library updates."* "The node.js fixes" are the ones described in the R-RET-2 reply: move CI off Node 20, pin the Node version in package.json, and close the `supabase-js-node20` register entry.)

### Decisions derived

| # | Decision | Source phrase |
|---|---|---|
| D108 | **Item 5 and the Node.js move ship as one slice, G-71e**, with its own PR, CI green, rebase-merge and production check. | *"Please now complete item 5 to close all gaps. Fit inside this slice the node.js fixes too please."* |
| D109 | **Every dependency is locked to one exact version.** Both package.json files (site and merch-site) lose every `^`/`~` range and name the version the lockfile already installs, so nothing moved when they were locked. `.npmrc` `save-exact=true` keeps new installs exact. A guard test fails a PR on a range or on package.json/lockfile disagreement. | *"Locked versions"* |
| D110 | **Production and CI run Node 24, pinned in the repo.** `engines.node` is `24.x` in both package files (Vercel reads it and it overrides Project Settings); every CI job reads its Node from that field (`node-version-file: package.json`), so the two can no longer differ. 24 rather than 26: 24 has been LTS since 2025-10-28 (maintenance until 2028-04-30) and 26 became LTS only on 2026-10-28; the move to 26 is on the register as its own future slice. `@types/node` moves 20 → 24 to describe the runtime. CI actions move to actions/checkout v7.0.1 and actions/setup-node v7.1.0, pinned to commit SHAs. | *"Fit inside this slice the node.js fixes too"* |
| D111 | **Upgrades arrive as pull requests and pass the whole CI gate before they can merge.** Dependabot opens them (npm for `/` and `/merch-site` weekly, minor and patch grouped, majors separate, 7-day cooldown; GitHub Actions monthly). Dependabot's commits are authored by `dependabot[bot]`, which CI's authorship check refuses and Vercel will not deploy, so the agent reads the release notes, re-authors the PR as Greenway Dev, waits for green, rebase-merges and checks production (standing rule 17). Nothing is merged automatically. | *"upgrade pull requests through CI"* |

### Applied

G-71e (D108–D111; gap G-71, item 5): exact versions in `package.json` and `merch-site/package.json` (27 + 8 ranges removed: each now names the version the lockfile already installed, except `@types/node` ^20 → 24.19.2; the only lockfile changes are `@types/node` and its `undici-types`, plus merch-site optional wasm entries npm 11 records), `engines.node` `24.x`, `.npmrc` `save-exact=true` (both dirs); `.github/workflows/compliance-tests.yml` on actions/checkout v7.0.1 and actions/setup-node v7.1.0 by SHA with `node-version-file: package.json` (3 jobs); `.github/dependabot.yml`; pure `src/lib/platform/version-pins-core.ts` (self-tests registered at floor 50) and `tests/compliance/g71e-version-pins.test.ts` run against the real files; platform register: `supabase-js-node20`, `vercel-node20`, `github-actions-node20` → done, new `npm-12-install-scripts` and `nodejs-24-eol` (watch); AGENTS.md **standing rule 17**. Verified locally on Node 24.22.2 / npm 11.19.1: lockfile refresh moved only @types/node and undici-types; merch-site `npm ci`, tsc, self-test and `next build` pass. No migration, no iPad rebuild.

## Owner message 15 (recorded verbatim, G-73: Dependabot pull requests failing on author; drag-and-drop customer import from Cultivera)

> thank you. I have enabled dependabot in github. 8 of my pull requests fail because of the author. can you fix that now that the dependabot is enabled? I also need you to help me extract the data from this customers csv file taken from cultivera to upload to our new system. the upload process in place currently does not work, and I would much rather just drag and drop the file in then paste the spreadsheet into the box. follow the standing rules. thank you.

(Attached: `82BB4F__November-01-2026_Customers.xlsx`, the Cultivera customer export, 16,586 rows, 26 columns; and a screenshot of 8 open Dependabot PRs, #1595–#1602. By the time work began Dependabot had opened 22, #1595–#1617; one, #1605, it had already closed itself.)

### Decisions derived

| # | Decision | Source phrase |
|---|---|---|
| D112 | **Dependabot PRs are taken by standing rule 17, not by loosening the author check.** Each one is re-authored as Greenway Dev on top of main, passes the whole CI gate, is rebase-merged and checked in production. A PR whose changes are already on main is closed with that reason. A PR CI fails for a real reason (a major version that breaks the build or tests) is not merged; it stays open for its own slice. | *"8 of my pull requests fail because of the author. can you fix that"*, *"follow the standing rules"* |
| D113 | **The customer import is a drop zone, not a paste box.** Drop the Cultivera export exactly as exported (.xlsx, or .csv); it is read in the browser, previewed in plain English, and saved only when Import is pressed, in batches with a progress bar and a Continue button. Re-importing updates by Customer ID and never duplicates. | *"I would much rather just drag and drop the file in then paste the spreadsheet into the box"* |
| D114 | **Bad source data is blanked and counted, never stored as if true (rule 3).** Exact repeat rows merge; phones that are not 10 digits, emails with no valid address, birthdays shared by 10+ customers (11/11/1999 ×414) or impossible ones are left blank and counted in the preview; rows with no name, phone or email are left out and listed by Customer ID. Two Cultivera customers who share a phone stay two customers. | *"help me extract the data from this customers csv file … to upload to our new system"*, *"the upload process in place currently does not work"* |

### Applied

G-73 (D112–D114): see the G-73 section of `05-GAP-REGISTER.md` and the G-73 row of `06-FIX-PHASE-PLAN.md`.

## Owner message 16 (recorded verbatim, G-74: back to Greenway Dev pull requests for upgrades; Phase 7.1 Returns & Destruction)

> Let’s start fixing the issues. I don’t understand why our pull requests have to be merged by the dependabot. The previous 1600 pr’s didn’t need the bot. The only reason we needed it was to modify the one file you didn’t have access to modify. That’s done now though. Can we go back to the old way of merging pr’s? Please proceed with two slices of the most important areas. Follow the standing rules. Thank you.

### Decisions derived

| # | Decision | Source phrase |
|---|---|---|
| D115 | **Dependabot is removed; upgrades go back to the old way.** `.github/dependabot.yml` is deleted, so Dependabot opens no more version pull requests and nothing has to be re-authored. Every pull request, upgrades included, is opened by the agent as Greenway Dev, passes the full CI gate, is rebase-merged and checked in production (rules 6, 7, 13). The locked versions of G-71e stay. | *"Can we go back to the old way of merging pr’s?"*, *"The only reason we needed it was to modify the one file you didn’t have access to modify. That’s done now though."* |
| D116 | **Upgrades are found by a script, not a bot.** `scripts/deps/upgrade-plan.ts` reads both package files and the npm registry and prints which pinned packages have a newer patch, minor or major release; the monthly platform review (rule 16) runs it and takes patch and minor upgrades as one Greenway Dev PR, each major in its own slice. A test fails the PR if a Dependabot config file comes back. The 6 open Dependabot PRs (#1596, #1597, #1599–#1602) are closed with the reason; their majors are listed in the plan for their own slices. | *"I don’t understand why our pull requests have to be merged by the dependabot."* |
| D117 | **The second slice is Fix Phase 7.1, the next step in the agreed plan:** Returns & Destruction readable errors, housekeeping, the destruction hold at the legal minimum and the removal of the back-office customer-return wizard (G-46, G-49, G-50, G-45; D66, D67 already approved). It goes first because the wizard is the only remaining way to refund a customer that skips the store return policy and takes a typed refund amount (F-15-8, S2). | *"Please proceed with two slices of the most important areas."* |

### Applied

G-74 (D115, D116): merged as #1620; see the G-74 section of `05-GAP-REGISTER.md` and the G-74 row of `06-FIX-PHASE-PLAN.md`. Phase 7.1 (D117): the 7.1 row of `06-FIX-PHASE-PLAN.md`; G-45, G-46, G-49, G-50 BUILT in `05-GAP-REGISTER.md`; F-15-8, F-15-10, F-15-13, F-15-17, F-15-18 FIXED in `03-FINDINGS-LEDGER.md`; SOP-15 v1.16. Migration 0334 (destruction hold 72 → 0) is for the owner to run (`docs/MIGRATIONS_TO_RUN.md`). G-70 (back-office receipt search) is superseded by D66 and went with the wizard.

## Owner report R-CART-1 (recorded verbatim, 2026-11-01, first trading day: "variantId must be a UUID" register exceptions)

> "i need your help looking into something i am not sure is an issue and we need to fix it, or if its fine. today is the first day we are using this new software platform. in the employee drop down in the back office, the exceptions page, there is several of these messages. what should we do about it. i have another agent working on the repo, so please complete all task, ready them for merging, then stop and wait for me to tell you when it is safe to merge to git. clone the repo, read agents.md, the standing rules, then proceed with the fix. here is the back office message, 
> "Open exceptions
> 31 open
> cart adjustment
> 11/1/2026 8:01 AM PT · Sales Register 1 · Zachary Smith
> 9189126a-429c-445d-b94f-cdbc1495953c
> Invalid cart adjustment: variantId must be a UUID.
>
> Inspect payload
> Resolution note (what you did, at least 5 characters)
> e.g. Intook UPID WA-1234 in Medical, customer re-rang at Register 1
>
> Resolve
> cart adjustment
> 11/1/2026 8:03 AM PT · Sales Register 1 · Zachary Smith
> cac8db46-80eb-4dae-9833-5c78ec8e8060
> Invalid cart adjustment: variantId must be a UUID.
>
> Inspect payload
> Resolution note (what you did, at least 5 characters)
> e.g. Intook UPID WA-1234 in Medical, customer re-rang at Register 1"

### Decisions derived

| # | Decision | Source phrase |
|---|---|---|
| R-CART-1a | **It is a bug, and only in the minus / remove tracker.** The register sends the item's MENU variant id (`menu_variants.source_variant_id`, text: `<lot>-onboarded`, `<item>-default`, `pos-custom-<uid>`, the Cultivera `<item>-<hash>`), never a UUID, so the S3 tracker refused every minus (−) and remove (✕) with an item. Sales, payments, inventory and CCRS were never affected (`order_items.variant_id` is text and the sale validator has no such check). The tracker now accepts any real menu id. | *"i am not sure is an issue and we need to fix it, or if its fine"* |
| R-CART-1b | **The stranded rows are recorded, not just closed.** The owner asked for the tracker (Register round S3) so minus / remove use cannot be abused unseen; resolving the 31 rows by hand would leave a hole in the first day. One button on Register exceptions records every row that failed for exactly this reason into Reports → Register Adjustments and resolves it with a fixed note; anything else stays open for a person. | *"what should we do about it"* |
| R-CART-1c | **Ready, not merged.** Another agent is working on the repo; the PR is left green and open until the owner says it is safe to merge. | *"complete all task, ready them for merging, then stop and wait for me to tell you when it is safe to merge to git"* |

### Applied

R-CART-1: see the R-CART-1 section of `05-GAP-REGISTER.md` and the R-CART-1 row of `06-FIX-PHASE-PLAN.md`.

## Owner message 17 (recorded verbatim, G-75: customer search at the register; Total Spent and Last Purchase Date from the customer spreadsheet)

> thank you. we need to go back to the customer list we just uploaded. i am having a hard time searching for customers on the front register. i can find them in the back office. i need a way to search for customers better as well. find all matches even if we spell the name partially, or use their last name or phone number, etc. we need the search lookup to be very powerful so it can find anyone. the spreadsheet i uploaded has spent and last purchase date, which our system did not pick up and save from the spreadsheet. please look at the .csv file i gave you earlier so you can see the data in their we need. please fix this so we get all data from the spreadsheet and we have powerful lookup features to go along with it. follow the standing rules. thank you.

### Decisions derived

| # | Decision | Source phrase |
|---|---|---|
| D118 | **One customer search, used everywhere.** The register, the back-office customer list and every customer picker use the same search (`searchCustomers`, pure rules in `customer-search-core.ts`). Every word typed must match somewhere, in any order and any part: first name, last name, email, phone digits (any format, any part) or the Cultivera Customer ID. Results are ranked best match first, then most recent buyer. When nothing matches, the closest spellings are offered (typo search, migration 0335). The register shows up to 25 results as you type, each with the full name, the last 4 phone digits, last purchase, total spent, medical and Customer ID, so two customers with the same name can be told apart; it still never receives a full phone, email or birthday. Root cause: the register matched the whole typed text against one column at a time ("bill mcclendon" matched nothing), showed only 8 results sorted by visits in this system (imported customers had none), and showed only "Bill M." | *"i am having a hard time searching for customers on the front register"*, *"find all matches even if we spell the name partially, or use their last name or phone number, etc."*, *"very powerful so it can find anyone"* |
| D119 | **Total Spent and Last Purchase Date are shown, not just stored.** The import already saved both (5,411 customers with spend and a last purchase, in `imported_spend_minor_units` and `last_purchase_at`), but the screens showed only spending and visits in this system. Now the customer list, the profile and the register show **Total spent** = spend at Greenway + old POS spend (with the split), and **Last purchase** = the later of the last visit here and the old POS date, marked "old POS" when it came from the spreadsheet. Both can be sorted. | *"the spreadsheet i uploaded has spent and last purchase date, which our system did not pick up"* |
| D120 | **Every column with real data is saved.** Of the 26 columns in the export, two with data were not saved: **Date Created** (every row) and **Tax Designations** (6 Veterans). Migration 0335 adds `imported_created_at` and `tax_designations`; the profile shows them as "Customer since" and a Tax designation badge. The other columns are empty for every customer (licence, address, city, zip, groups) or the same for every customer (Active = Y, the N flags), so there is nothing else to keep (rule 3: nothing is made up). After 0335 runs, the owner drops the same file again; it updates the same customers by Customer ID and fills in the two new fields. | *"please fix this so we get all data from the spreadsheet"* |

### Applied

G-75 (D118–D120): merged as #1624; see the G-75 section of `05-GAP-REGISTER.md` and the G-75 row of `06-FIX-PHASE-PLAN.md`. Migration 0335 is for the owner to run (`docs/MIGRATIONS_TO_RUN.md`), then re-drop the customer file.

## Owner request R-DRAWER-1 (recorded verbatim: open the cash drawer with or without a printed receipt)

> "i need your help modifying a behavior on the front register. i want to build a setting in the register activity page of the back office that gives me the option of popping the cash drawer with a receipt or with out the receipt printed. most of my customers do not want a receipt and this new method should make for a more efficient process. please clone the repo, read agents.md, the standing rules, then proceed with the enhancement. i have another agent working, so please complete all tasks and prepare the work to be merged when i say it is safe to do so. do not push to git yet, just get all tasks done. report back with a summary report of what was done and what i should expect to see. if i need to rebuild the front registers, let me know. thank you."

Follow-up (merge approval, verbatim):

> "is this pr still open? do we need to merge this slice? please check, if so, please merge now."

### Decisions derived

| # | Decision | Source phrase |
|---|---|---|
| R-DRAWER-1a | **A setting with two choices, on Register Activity.** New page Register Activity → **Cash drawer & receipt** (`/admin/registers/cash-drawer`, settings.manage, audited `pos.drawer_on_sale_saved`). *Open the drawer with a printed receipt* (today's behaviour, the default) or *Open the drawer without a receipt*. Stored as the `site_settings` row `pos_drawer_on_sale`; no migration. | *"a setting in the register activity page of the back office that gives me the option of popping the cash drawer with a receipt or with out the receipt printed"* |
| R-DRAWER-1b | **Without a receipt, the drawer opens by itself on a cash sale.** When Sale complete appears for a sale with cash, the register sends a drawer-only job to the paired Star printer (the native `openDrawer` No sale already uses on the iPad); nothing prints. **Print receipt** stays for a customer who asks and then prints without opening the drawer again. If the drawer does not answer, an **Open drawer** button retries, and Print receipt opens it as before. | *"most of my customers do not want a receipt and this new method should make for a more efficient process"* |
| R-DRAWER-1c | **The drawer opens at most once per sale, in both modes.** Tapping Print receipt again only reprints (closes F-01-6: extra drawer openings went around No sale). A sale put all on the employee pay-later tab never opens the drawer. No sale (manager PIN) is unchanged. | Standing rule: harden the control while building |
| R-DRAWER-1d | **Not printing is lawful.** RCW 69.50.535(1)(a) governs what the receipt shows when one is given (the 37% excise itemised); WAC 314-55 has no duty to hand every buyer a printed receipt; tax stays separately stated on the record (RCW 82.08.050). The sale is recorded and reported exactly as before; MORE → Reprint last receipt and Email receipt still work. | Grounding (rule: verified fact) |
| R-DRAWER-1e | **Held, then merged on the owner's word.** Built while another agent worked; merged only after the owner said *"please merge now"*. | *"do not push to git yet"*; *"if so, please merge now"* |

### Applied

R-DRAWER-1: merged as #1628; see the R-DRAWER-1 section of `05-GAP-REGISTER.md`, the R-DRAWER-1 row of `06-FIX-PHASE-PLAN.md`, F-01-6 and F-01-7 in `03-FINDINGS-LEDGER.md`, and SOP-01 v1.13 (§4.16).

## Owner interrupt, 2026-11-01 (recorded verbatim, CVL: Cultivera loyalty earned / spent / current per customer)

> sorry to stop you. I dont normally do this, but I need you to add to the fetcher to specifically target the customer page and click through every single customer. cultivera, naturally, does not provide the total loyalty earned, spent, or current amount in the downloadable spreadsheet. which means I need you to add to this fetcher the ability to slowly crawl through each customer record and pull out this info and automatically apply the data to the customers in our back office. I have uploaded the spreadsheet from cultivera, now we just need the detail. please continue. follow the standing rules. thank you.

> here is a copy of the customers spreadsheet. the url for finding customer details in cultiveras back office is, https://wa.cultiverapos.com/cbo/#/crm/customers/2322/1/detail please continue.

### Decisions derived

| # | Decision | Source phrase |
|---|---|---|
| CVL-D1 | **Current balance comes from each customer's Cultivera record**, never from adding up history. Measured: the history does not reconcile (customer 2322: history 577.23, record 509.13), so a derived number would be a guess. Differences are shown on the preview, never "fixed". | "pull out this info" |
| CVL-D2 | **Slow on purpose:** one customer record per second (configurable), resumable, read-only, and never at the same time as the other Cultivera fetches. | "slowly crawl through each customer record" |
| CVL-D3 | **Applied automatically after a preview** (standing rule: crawler output is a draft). The balance enters our loyalty ledger once per customer as an opening adjustment (nearest whole point, no signup bonus); exact decimals, earned and spent are stored beside it. Matching is by Customer ID (= Cultivera's internal id). | "automatically apply the data to the customers in our back office" |

### Applied

CVL (CVL-D1–D3): merged as #1630. Migration 0336 is for the owner to run (`docs/MIGRATIONS_TO_RUN.md`).

## Owner request, 2026-11-01 (recorded verbatim, CVB: Cultivera benchmark)

The full request is quoted in `docs/roadmap/CVB-CULTIVERA-BENCHMARK.md` section 1 (the login line is redacted from the repository). The follow-up:

> please continue working on the remaining tasks. please complete 2 more slices before stopping and reporting back with a summary report. I have another agent working on the repo and will be merging soon. it is working on inventory issues that are causing us to not be able to ring them up. so please complete all work, commit it out of the sandbox, use the shared root workspace folder to keep work safe. follow the standing rules. thank you.

### Decisions derived

| # | Decision | Source phrase |
|---|---|---|
| CVB-D1 | **The payback ledger starts at the two stated figures.** Build cost $40,000.00, and $5,500.00 saved on 2026-11-01, seeded once. Every later credit is its own append-only row with its basis; nothing is edited. | "Total build was 40k"; "We just now today from switching saved 5500" |
| CVB-D2 | **Outperformance is measured, never assumed.** A period is credited only for the positive amount by which our pre-tax figure beat Cultivera's own figure for the comparable period, once per period and metric. | "a total build cost amount that goes down as our system outperforms theirs" |
| CVB-D3 | **The history is kept byte for byte in a private bucket**, with sha256 provenance per file and append-only run records. These are KEPT by the factory reset. | "retain Cultivera historical data safely in our system" |
| CVB-D4 | **Owner-only**: permission `cultivera.benchmark: ["owner"]`, and every table is service_role only. | "This will be owner only access" |
| CVB-D5 | **Pushed, never merged by this agent.** Each slice is a branch with an open PR, with patches copied to `/workspace/cvb-safe/`. | "do not merge them until I tell you it is safe"; "use the shared root workspace folder to keep work safe" |

### Follow-up (verbatim, after #1633 / #1634)

> Please merge now. Then proceed with the next two slices. Complete all work, commit to the shared root workspace folder. Wait to merge until I say it's safe to do so. Follow the standing rules. Thank you.

#1633 and #1634 were merged on that instruction. The next two slices are CVB-5 (Admin → Cultivera Archive) and CVB-6 (Reports → Cultivera Benchmark tab). Both are pushed with open PRs and are NOT merged, with patches in `/workspace/cvb-safe/`.

| # | Decision | Source phrase |
|---|---|---|
| CVB-D6 | **The archive is a checked copy, never an overwrite.** Each file from the crawler is checked against the manifest (bytes + sha256) and stored with `upsert:false`. If a stored object's size differs from the manifest, the archive stops and says so. The manifest's own bytes are stored as `manifest.json`, and their sha256 is registered. If the page's time limit is reached, it reports how far it got; pressing Archive again carries on. | "retain Cultivera historical data safely in our system" |
| CVB-D7 | **Cultivera's daily figures are read back from our bucket, not from the crawler.** Each file is checked against the registered sha256 before it is used, so the benchmark keeps working after the Cultivera account is closed. | "my account is set to deactivate soon" |
| CVB-D8 | **The archive page sits in the owner's Lyman menu** with the other owner-only pages. Its page and all four server actions are gated on `cultivera.benchmark` and audited. | "Add a new page in the admin"; "This will be owner only access" |
| CVB-D9 | **Cultivera's own formulas are measured, not assumed.** On every compare, the page re-checks Cultivera's daily rows for the compared days (NetSales = Gross − Discounts, GrossProfit = Gross − Cost, NetProfit = Net − Cost; 1 cent of slack). One of our derived metrics is shown only when Cultivera's rows prove the same formula; otherwise it reads "not comparable" with the reason. | "compare how well we're doing with our system vs Cultivera"; standing rule: never guess |
| CVB-D10 | **Our side is pre-tax, on completed orders, by Pacific completed_at day, starting at the cut-over date** (gl_conversion_config, 0186). Our cost is the sale's own cost entry in the books (order:<id>#cogs). If any order in the period has no single cost entry, cost and profit are unknown, never a partial sum. Returns are not compared, because Cultivera's valuation of a return was never measured. | standing rules (cents, Pacific, never guess) |
| CVB-D11 | **The build cost goes down two ways, both owner-pressed, and both insert-only and audited.** (1) "Record a saving": the owner's amount, keyed by date + cents + note, so a double press is stored once. (2) "Credit this period": the server recomputes the credit for a closed, complete period: the positive gross-profit difference against Cultivera's same calendar days one year earlier. Nothing about the amount comes from the form. A day can never be credited twice, even under a different period. The tab is owner-only and sits before ACH Payments. | "Total build was 40k ... saved 5500 ... every time we outperform Cultivera it should go down"; "This will be owner only access" |

## Owner request, 2026-11-01 (recorded verbatim, SHIFT-END: one-person till close, second count in the office, clock-out fix)

> I need your help fixing an issue with the shift end, till end features. I thought we fixed it in pr #1567, but it is still not working the way it is suppose to. The register is requires a second count with a second pin before it lets me close out the register. The register should have the employee count out the drawer, entering the bill quantities, then tips, then end, that's it. The register is now ready to take on a new employee. The second count happens in the office on the computer via the back office app. This process needs to be smooth and simple so the transition from one cash drawer to the next is quick and seamless. The clock out feature is not working either. Please work on these issues and get them fixed for me please. Clone the repo, read agents.md, the standing rules, then proceed to fix all issues. Report back with a summary report and what's left, what I need to do, and anything else important. Follow the standing rules. Thank you.

Follow-ups (verbatim; the login line is redacted from the repository):

> Sorry to stop you. I set up a read only user for you to login to supabase and get what you need to build it right the first time without guessing. Username: [redacted] Password: [redacted] Please continue. Follow the standing rules. Thank you.

> please open the browser and I will log you in.

> please continue. follow the standing rules. thank you.

### What production showed (read-only, before the fix)

- `time_punches`: four open clock-ins (all `source = register`), and **no clock-out has ever been recorded**.
- `pos_sale_events`: four `punch` events, all intent `in`. The per-device sequence numbers have no gaps, so no clock-out punch ever left an iPad: it was stopped on the register before it was queued (the D84 open-drawer guard, shown only as a dismissable banner), or the cashier never found the clock option. A refusal by the server would also have been invisible (it became a sync `exception` that the register treats as delivered).
- `audit_logs`: no `timeclock.*` row from the register at all.
- The two closed drawers awaiting reconcile had their second count done on the iPad by the same manager.

### Decisions derived

| # | Decision | Source phrase |
|---|---|---|
| D121 | **The iPad close is one person, one screen: count the bills, enter tips, enter your own PIN, Close drawer.** No second PIN at the till. The register is ready for the next cashier at once. Supersedes D2 / D86 / D90 **at the till** (the second count itself is kept, see D122). An old register build that still sends a second PIN is accepted and the extra fields are ignored, so no iPad is locked out during the update. Closing still never clocks anyone out (D84 stands). | *"The register should have the employee count out the drawer, entering the bill quantities, then tips, then end, that's it. The register is now ready to take on a new employee."* |
| D122 | **The second count is done in the back office, on the office computer**, on the drawer's card under Register Activity → Needs attention. Any employee except the closer (D2's "any second employee" still holds), by their own PIN (throttled pad), counting blind: the closer's count and the expected cash are hidden until it is saved. A difference is a warning only; over / short uses the closer's count. Uses the 0314 columns; no migration. | *"The second count happens in the office on the computer via the back office app."* |
| D123 | **Reconcile waits for the second count** (professional call, flagged to the owner). Moving the second count off the iPad must not mean it quietly stops happening; making it the step before reconcile keeps "two people count every drawer" without slowing the drawer change. A reconcile without it is refused and audited (`drawer.reconcile_refused`, `second_count_missing`). The owner can ask for this to be a warning instead. | *"This process needs to be smooth and simple so the transition from one cash drawer to the next is quick and seamless."* |
| D124 | **Clock in / out on the register is answered by the server directly** (`/api/pos/clock`) and the real answer is shown: "<name>: clocked OUT at 4:46 PM" or "NOT clocked in or out" with the reason. The lock screen has a large ⏱️ Clock in / Clock out button and does not go through unlock (owner Q-E-6: anyone can clock in and out on a locked register). Every punch and refusal is audited (`timeclock.in`, `timeclock.out`, `timeclock.refused`). Only a lost connection on the home screen falls back to the offline queue. | *"The clock out feature is not working either."* |

## Owner requests, 2026-11-02 (recorded verbatim, DRAWER GUARDS: confirm a $0 close, hold when the counts disagree, correct a reconciled drawer)

The investigation request that came first (read-only; nothing was changed):

> Thank you. That's working much better now! Please log back in to supabase and observe to till close out process. The second count gave me a strange message about the till being off by the amount I counted the second time. Please look at the data and let me know if you find any anomalies. Follow the standing rules. Thank you.

The build request:

> Thank you. Please build 1-3 now. Today was the first day we actually used this new system. And there were many bugs and wrinkles. I have now squashed and ironed nearly all of them now. So today's data is going to be wonky. Hopefully going forward, as we find less and less issues, we will start to record more accurate data. I am not ready to finish the books yet as much as I want them built. We have to make certain the business can operate first. I have other means to account for it. Complete all work before reporting back with a summary report. Let me know what was done, and what I need to do. Follow the standing rules. Thank you!

### What production showed (read-only, 2026-11-01 business day)

- SR2 evening drawer `631967ef`: closed on the iPad at **$0.00** (every denomination 0, tips pool $180 / 2). The office second count (a different employee) was **$2,678.10**. Expected was $2,778.00. It was reconciled against the $0.00, so it shows **short $2,778.00** (reason "not sure"). The ledger refused the post (`TILL_CLOSE_BELOW_FLOAT`). On the second count it is **short $99.90**. This is the "strange message": the second-count banner compared the second count with the $0.00 close.
- SR2 day drawer `3e4404bf`: close and second count both $2,220.00, expected $4,073.00 (short $1,853.00). No drops were recorded all day. This needs the owner's own check; the software counted correctly.
- SR1 drawers: short $49.90 and short $1.30.
- All four clock-outs were punched at 23:09 on one iPad, so two of the day-shift timesheets are long by about 7 and 6.5 hours (owner to edit).

### Decisions derived

| # | Decision | Source phrase |
|---|---|---|
| D125 | **A $0.00 close must be confirmed.** When no bills or coins are entered, the iPad shows "No bills or coins entered. The count is $0.00." and a tick box "The drawer is really empty". Close drawer stays off until it is ticked. The server refuses a $0.00 close without the flag (`confirmEmpty`) and says so in plain words, nothing saved. The same rule applies to the back-office close form. A real empty drawer (all cash dropped) can still close; the tick is audited (`confirmedEmpty`). | *"Please build 1-3 now."*, item 1: "Stop accidental $0 closes" |
| D126 | **Reconcile is held when the closer's count and the second count are more than $5.00 apart** (the same $5 line as D7). The manager chooses the count the drawer is reconciled on: the second count, the closer's count, or their own recount (typed). They must write why. Over / short is worked out from the chosen count, and the closer's original figure is kept in the drawer's notes and the audit log (`drawer.count_basis_chosen`). Compare-and-set on the original count. Equal counts, including two $0.00 counts, are not held. This refines D122 ("over / short uses the closer's count"): it still does when the counts agree within $5.00. | item 2: "Catch big differences before reconcile" |
| D127 | **Owner and admin can correct a reconciled drawer** on its till summary page (Register Activity → Cash drawer reports → the drawer). They use the second count or type the right figure, with a required reason. Over / short is worked out again against the expected figure the reconcile stored. The old and new figures are appended to the drawer's notes, the over/short reason becomes "Corrected: … (was: …)", and both are audited (`drawer.reconcile_corrected`, `drawer.reconcile_correction_refused`). **The books are not touched** (owner: "I am not ready to finish the books yet"). A drawer that already has a ledger entry, or whose cash is in a sealed deposit bag, is refused. If either cannot be read, it is also refused (never guessed). No migration. | item 3: "Correct a reconciled drawer" |
| D128 | **Item 4 (posting templates / finishing the books) is deferred** at the owner's word. Nothing in the books changed in this work. | *"I am not ready to finish the books yet as much as I want them built. We have to make certain the business can operate first. I have other means to account for it."* |

## Owner requests, 2026-11-02 (recorded verbatim, CLOSE-DRAWER OPEN FOR THE BLIND COUNT, CLOCK-OUT AFTER THE BLIND COUNT)

> Thank you! I have two more requests now. Please complete both for me. Follow the standing rules. Thank you.
> - [ ] For close drawer step, drawer should pop if given the employee assigned that tills pin. Should be logged in the audit log and give me warning if being used more than once per shift. Is there a smart way to keep this button, close drawer, safe from abuse? I need the drawer to pop for the first blind count.
> - [ ] Clock out allowed after first blind count, not after second count closing the till.

### What production showed (read-only)

- The clock-out guard (D84) already blocked only a drawer with status `open`; a drawer closed on the iPad and waiting for its office second count did not block. So the second count was never what held anyone.
- What did: on 2026-11-01 Michael Lyman closed his own SR2 drawer at 10:52:17 PM and his clock-out was refused at 10:52:48 PM with *"You still have an open drawer on Sales Register 1"*. He had counted in SR1 at 4:45 PM for Daylin Cole, who rang all 38 of its sales; SR1 was closed at 11:06 PM, and every clock-out then happened at 11:09 PM. The guard tied a drawer to whoever counted it in (`drawer_sessions.opened_by`), not to the person working it.
- The iPad already had a way to open the drawer without printing (`openCashDrawer`, the Star plugin in the packaged app, used by R-DRAWER-1); the close screen did not use it.

### Decisions derived

| # | Decision | Source phrase |
|---|---|---|
| D129 | **The till is assigned to the cashier working it**: the employee who rang the most sales on it since it was counted in (a tie goes to the latest), or, before its first sale, the person who counted it in. A manager ringing one sale to help out does not take a drawer over. Used for opening the drawer at close (D130) and for the clock-out guard (D132). No migration: worked out from `pos_sale_events`. | *"the employee assigned that tills pin"* |
| D130 | **The close screen opens the drawer for the blind count**: Step 1 is the cashier's PIN and **Open drawer to count**. The server checks the PIN is the assigned cashier's (D129), writes `drawer.popped_for_count` to the Security Log, and only then does the iPad kick the drawer (without paper on the iPad app; a short slip elsewhere). Any other PIN is refused and audited (`drawer.pop_refused`); a manager who must get in uses No sale (reason and manager PIN) as before. The server never returns an expected figure, so the count stays blind. | *"For close drawer step, drawer should pop if given the employee assigned that tills pin. Should be logged in the audit log ... I need the drawer to pop for the first blind count."* |
| D131 | **Kept safe from abuse (professional call)**: the PIN must be the assigned cashier's and the request must come from this register's paired iPad (two factors); it only works on an open drawer on that register; the **first open per drawer is free**, every further open needs a typed reason, is still allowed (a drawer can shut mid-count) and is a warning (`drawer.pop_repeat_warning`). The owner is also warned when a drawer opened for the count is **not closed within 15 minutes**, or is **closed by someone else**: the two ways the button could be used as a free No sale. A failed history read refuses rather than handing out a free open. Warnings are on Register Activity → **Over / short warnings**, section **Drawer opened for the count** (owner and admin, `registers.warnings`). | *"give me warning if being used more than once per shift. Is there a smart way to keep this button, close drawer, safe from abuse?"* |
| D132 | **Clock-out is allowed as soon as your own blind count is done.** Only a drawer still `open` holds you; the office second count and reconcile are never waited for. The guard looks at the drawer you are working (D129), so counting a drawer in for someone else no longer holds you on the clock once they are selling on it. The refusal now says *"You do not wait for the office second count (owner rule D132)."*; the close success line says *"you can clock out now"*. D84 otherwise stands: closing does not clock you out. | *"Clock out allowed after first blind count, not after second count closing the till."* |

## Owner request, 2026-11-02 (recorded verbatim, CVB-7: the Cultivera harvest stopped at stage 4 of 8)

> Thank you. The crawler has gotten stuck on step 4 of 8. This is the message I get, " Harvest 20261102T013302Z-a0b9e827
> Stopped with a problem: shifts/list: Count 1662 but 0 unique rows. 4 of 8 stages, 16 datasets, 73,870 rows. Press Continue to retry the rest.
> Dates covered: 2015-01-01 to 2026-11-01 (Pacific)."
> I still have access to the back office, so something else has stopped it. My crawler fetching customer loyalty points finished a few minutes ago successfully. Please login to Cultivera and make sure the fetch logic is correct for the remaining pieces. Follow the standing rules. Thank you!

### What the live back office showed (read-only, 2026-11-02)

- `shifts/list` answered `{"Count":1662,"Data":[]}` for every page size (5 to 1,000), with or without a sort. The back office's own grid (cbo-app.bundle.js) spreads Kendo's `...options` into the body (`skip`, `take`, `page`, `pageSize`, `sort`) beside `Page`. With those keys present, 1,000 + 662 rows came back, 1,662 unique. The 2026-11-01 note "1,000 works" was wrong.
- Every other list was then re-read live. `products` (Count 17,605) also came back empty with the Page body; its grid sends Skip/Take flat, which returns all rows. `customers/customer-loyalty-point-adjustment` answered HTTP 500 without CustomerId/FromDate/ToDate, or with any sort; null filters and no sort return all 25. `activity` (Count 139,335) serves at most 1,000 rows per call and ignores Skip, so every page was the newest 1,000. Month windows add up to the all-time Count. A month holds up to about 5,200 rows and a day at most about 225.
- A one-day `activity` call is a 24-hour filter, so on the fall-back day (25 hours) it misses 11 PM to midnight. On 2024-11-03 it missed two rows: a $65.00 sale and Register 1's close. On 2025-11-02 it missed one. The month Count caught it (5,734 against 5,732), and the harvest stopped instead of saving a short month.
- These were checked unchanged: the other 29 lists (first and last page, distinct keys), orders (monthly windows, no overlap between pages), both cycle counts (items = header ItemCounts), and valuation snapshots (126, rows = Count).

### Decisions derived

| # | Decision | Source phrase |
|---|---|---|
| CVB-D12 | **Each list is requested exactly as the back office's own screen requests it** (read from cbo-app.bundle.js and confirmed live): shifts with the Kendo keys, products flat, and loyalty adjustments with the three filters and no sort. Nothing is inferred from a neighbour endpoint. | "make sure the fetch logic is correct for the remaining pieces"; never guess |
| CVB-D13 | **A list that ignores Skip is read in date windows, never paged.** Activity is read by Pacific month; a month the server holds more than one call's rows for is read day by day. Each day call covers that day and the next, and only rows whose own Pacific wall-clock day is in the month are kept (de-duplicated by Id), so the fall-back hour is never lost. Every window is Count-verified, a day the server still truncates stops the harvest loudly, and the windows must equal the all-time Count. Nothing is silently short. | "Leave nothing out"; Pacific time |
| CVB-D14 | **The stopped harvest is continued, not restarted.** The 16 finished datasets and 4 finished stages are kept. Pressing Continue on the Cultivera Archive page resumes at shifts with the fixed requests (after the crawler is redeployed with this fix). | "Press Continue to retry the rest" |

## Owner request, 2026-11-02 (recorded verbatim, D133–D136: harden the registers and the promotions, easier promotion building, daily-deal button, wording warnings)

> thank you. I want to enhance and harden the ipad registers and the promotions logic to protect against this in the future. for the promotions page, its great, but it feels complicated and not as straight forward as I would like. there are many different sections, and it is not clear if I need the top one set in addition to the ones below or if I need to do something is some specific way. please make building promotions a bit easier. add more helpers and hover helpers maybe, or give clear explanations for what each section does. for our routine daily deals, I want a button that I can push that will set it up automatically for me. except for thursday, that one is a manual processes. we will test it out this coming thursday. we have not properly set it up yet. I also want to be warned if the text we use is misleading or unlawful or inappropriate, etc. not block, just warn and suggest. complete all tasks before returning back with a summary report of what was done, what i need to do and anything important i need to know about. push and merge the work when you are finished. after you have finished the tasks requested, log back into supabase for me and look for the loyalty points program data. it is suppose to be 150 points buys you 10% off, or 300 points buys 25% off. you earn 1 point for every dollar spent before tax. right now, i am told that the loyalty discount is using the maximum number of points. the example i was given, someone had used their loyalty points on a 120 dollar purchase, they had a ton of points, when we ent to apply them, the system wanted to give them 65 dollars off, over 54% off, which is probably the max the system allows, so it capped it there. i need you to help me set up or fix the loyalty points program logic so it behaves properly. thats a read only strategy round, after the code edits are in and merged. follow the standing rules. thank you!

### What production showed (read-only, 2026-11-02)

- On Monday 2026-11-02 a register applied **Sunday's** buy-3-pay-for-2. The register works from the menu bundle it downloaded, and that bundle carried the deal that was live when it was downloaded; nothing checked the day again, and the server took the sale as rung.
- The live daily-deal rows did not match the standard week: Monday 20% (standard 25%, without RSO in the order); Tuesday an either/or 20% or 4-for-3 (standard 1+ items 20%, 4+ items 25%); Wednesday an empty spend-tier config (so only the 20% fallback) with a start date of 2026-10-21 and RSO excluded; Friday weight tiers with an extra *everything (storewide)* target; Saturday **0%** with an empty config; every row priority 0.
- Thursday has not been set up properly: it is a 25% percent deal on 1937, Constellation, Blue Roots, Blaze and American Hash Makers. PERMA's brand on the menu is **Sunny Smokes**.
- The never-discount list is empty.

### Decisions derived

| # | Decision | Source phrase |
|---|---|---|
| D133 | **The register never applies another day's deals.** Each promotion in the bundle carries the Pacific weekday it is for; the register re-checks the day every 30 seconds and drops any deal for a different day (the register then says *Today's deals are not loaded on this register yet, so no daily deal is being applied* until it has today's), refreshes its bundle as soon as the day turns, and stamps each sale with the deal day used. The server compares every synced sale with the schedule at the time of the sale and writes a `register.promo_day_mismatch` audit row when they differ; it never refuses the sale (the money was taken). | *"harden the ipad registers and the promotions logic to protect against this in the future"* |
| D134 | **Set up our daily deals button** on Promotions: it compares Monday, Tuesday, Wednesday, Friday, Saturday and Sunday with the standard week and shows every change before you press it; pressing it saves and publishes each day (each one through the same pre-publish check as Publish; a day that fails the check is skipped and named). The owner's own titles, descriptions, bonus notes and product/brand exclusions are kept. Thursday is never touched (manual each week). Pressing it again when everything matches changes nothing. | *"for our routine daily deals, I want a button that I can push that will set it up automatically for me. except for thursday, that one is a manual processes."* |
| D135 | **Wording check: warn and suggest, never block.** As you type, the promotion form checks the title, description and bonus note for wording Washington does not allow in cannabis advertising (free / giveaway, minors, health or safety claims, over-consumption, alcohol or tobacco references, superlatives and guarantees, vendor-paid wording, "unlimited") and for text that does not match the deal (a percent, dollar amount, bundle, weekday, product type, brand or "storewide" the deal does not give). Each heads-up says why and suggests wording. The list of promotions shows a heads-up count. Saving and publishing are never stopped by it. Professional call, not legal advice. | *"I also want to be warned if the text we use is misleading or unlawful or inappropriate, etc. not block, just warn and suggest."* |
| D136 | **Building a promotion is explained step by step**: a *Which sections do I need?* table (for each kind of deal, which boxes to fill and which are ignored), numbered steps marked *(always)* or *(optional)*, and a hover hint (ⓘ) on every field. Old help text that was wrong (either/or "saves less") was corrected: the either/or gives the customer the better option. | *"it is not clear if I need the top one set in addition to the ones below … add more helpers and hover helpers maybe, or give clear explanations for what each section does."* |

## Owner request, 2026-11-02 (recorded verbatim, D137–D141: loyalty rewards 150 pts = 10% off and 300 pts = 25% off, $0.10-per-point retired everywhere, badges are names only and renameable)

> thank you. yes, one redemption per sale, and works exactly as you described in the proposed fix. no dollar cap on the 25% off. bronze and gold stay as names only, everything else about them can be retired. i would like the ability to change their names though now that i think of it, please build that in somewhere practical for me. the $0.10-per-point should be retired and the website, register, receipts, back office, all places should be updated to reflect this retirement. please make sure to go above and beyond, by this i mean, if i failed to mention something, or if there is something important that you the expert professional would also do, please use your executive decision making powers i am granting you to make improvements and enhancements that add value beyond what i am asking for. follow the standing rules. thank you.

The *proposed fix* the owner approved (from the read-only loyalty report of the same day): the register shows **Use 150 pts – 10% off** and **Use 300 pts – 25% off**, only the ones the balance covers; the percent comes off pre-tax; exactly 150 or 300 points are deducted; per item the customer gets the better of the day's deal or the reward, never both; the legal floors still apply; back-office codes follow the same rules.

### What production showed (read-only, 2026-11-02)

- `loyalty_config`: `points_per_dollar` 1, `point_value_minor` **10** ($0.10 per point), `min_redeem_points` 150.
- `loyalty_tiers`: **Bronze** (min 150 lifetime points, `discount_bps` 1000) and **Gold** (min 300, `discount_bps` 2500). The tiers were standing member discounts, which is not what the owner meant by "150 points buys you 10% off".
- The register's **Redeem** button spent the **whole balance** at $0.10 per point, capped only by what the cart could absorb above the legal floors. The owner's example: a member with a large balance on a ~$120 sale ($87.83 pre-tax) was offered **$65 off (about 54%)**. Under the approved rule the most is 25% (about $21.96 pre-tax), for exactly 300 points. The test member had 2,472 points.
- 0 reward codes outstanding; 0 orders priced at a tier; one earlier sale used a points code of **465 points ($46.50)** under the old rule.

### Decisions derived

| # | Decision | Source phrase |
|---|---|---|
| D137 | **Two fixed rewards: 150 points = 10% off, 300 points = 25% off.** The register shows *Use 150 pts – 10% off* / *Use 300 pts – 25% off*, only the ones the balance covers. Exactly 150 or 300 points are deducted, never the whole balance. The percent comes off each item's regular price (so the same percent off pre-tax); per item the customer gets the better of the day's deal or the reward, never both; no item goes below its legal floor (1¢, acquisition cost). **One reward per sale, no dollar cap.** If the day's deals already match or beat the reward on every item, the reward is refused and no points are used. Back-office reward codes (customer profile, order page) follow the same rules. An old register app that does not send a reward choice is given the best reward the balance covers, never the whole balance. | *"yes, one redemption per sale, and works exactly as you described in the proposed fix. no dollar cap on the 25% off."* |
| D138 | **The $0.10-per-point cash value is retired everywhere.** Points have no cash value: the website loyalty page and program terms, the cart estimator, the register (balance line, buttons, rail, payment screen), receipts (*Reward used: 25% off (300 pts)*), the back office (Loyalty Program, customer profile, order page, customer insights, reports and CSV, the loyalty advisor, the concierge and the website AI) show rewards, not dollars. The menu bundle no longer carries a point value. The old database columns stay and are ignored (no migration). | *"the $0.10-per-point should be retired and the website, register, receipts, back office, all places should be updated to reflect this retirement."* |
| D139 | **Bronze and Gold are names only, and the owner can rename them.** They give no discount and set no reward; they are badges by lifetime points (Bronze 150+, Gold 300+). CRM → Loyalty Program → **Member badge names**: type a new name and save. Names are 1–40 characters, no `<` `>` or control characters, and no two badges share a name (case-insensitive). Each rename is audited (`loyalty.tier.rename`, before and after) and the website, customer profiles and register pick it up. Adding, deleting and the percent fields are gone. | *"bronze and gold stay as names only, everything else about them can be retired. i would like the ability to change their names though … please build that in somewhere practical for me."* |
| D140 | **Rewards never touch never-discount items**, at the register and in the back office, the same as promotions. **Old-style points codes** (from the retired $0.10 program) are refused with instructions: cancel it on the customer's profile (the points go back), then use a 10% or 25% reward. | professional call, *"if i failed to mention something … use your executive decision making powers"* |
| D141 | **Value-adds (owner's grant of executive judgement):** a **full void returns the reward's points** (once, conditional update; partial returns do not); **Cancel & return points** on any open reward code on the customer profile (audited `loyalty.reward_code.cancel`); a register reward removed before the sale is released, and only codes the register or order page issued are cancelled automatically (a code the customer brought stays theirs); **every reward used is audited** (`loyalty.reward_used`); the Loyalty Program page, the loyalty report and the customer insights show who can use a reward now, rewards used (10% / 25%) and the amount taken off, instead of a dollar liability; the advisor's ground truth states the new rules. | *"please make sure to go above and beyond"* |

## Owner request, 2026-11-03 (recorded verbatim, D142–D150: offline mode verified, iPad lockdown, setup checklist, status-bar collision, "am I on the newest version?" on the lock screen)

> Thank you. The next thing I need you to do now is log back in to supabase, and make certain that offline mode is working properly as intended and if there is any weaknesses we need to harden or any gaps we should fill. Is this something you can check more reliably via database query? If so please query the database and make certain offline mode is perfect. Let me know what I need to do on the iPad to make the settings perfect for this to work. Add it to the back office, a checklist or todo list or some enterprise grade method for making this simple, that we can use to make sure the settings are correct. Add to this how I can pin the app so nothing else can open, so it can't be closed. The iPad top menu bar with the time and such, collides with our apps top menu bar. This round is meant to make the iPad connection as perfect as possible and add settings and task lists to the back office register activity screen the ability to set the correct settings and such to make the iPad behavior set in stone and something only I can undo. Please go above and beyond. Follow the standing rules. Thank you!

> Sorry to stop you. I saw you mention that I hadn't applied the new register rebuild. I thought I had done that by downloading the current repo to my desktop and then using Xcode to rebuild them. Can you add into this slices work a way for me to see or validate in some way I am on the latest version for my iPad registers? So I don't rebuild them thinking it worked when I really missed a step somewhere and didn't actually update the registers. I use the iPad app specifically. I will never use the browser register. Please add to the lock screen of the app something bold that says I am running the newest version and all is good. Please continue. Follow the standing rules. Thank you.

### What production showed (read-only, 2026-11-03 ~04:21 UTC)

- `pos_devices`: **Register 1** and **Register 2** active and heart-beating, 0 rejected rows each. A third device, **"Test iPad"**, is still **active** and was last seen 2026-11-01: a paired key nobody is using (stale-device gap).
- `pos_sale_events`: 861 processed, 37 exceptions (all resolved), `recovery_attempts` max 0. No sequence gaps and no duplicate client ids, so the queue/ack/idempotency path is sound.
- Sync timing: p95 about 15 seconds from sale to server, none more than 2 minutes late. **Real offline operation has never been exercised in production**: every sale reached the server within seconds.
- `promoDayKey` (added D133) is present on **0 of the 80 sales since D133**, so **both iPads still run a pre-D133 bundle** even though the owner rebuilt in Xcode. Mac/Xcode builds were stamped `dev`, and the stale-build check ignored `dev`, so nothing told the owner. The usual miss is pressing Run in Xcode without first running `npm run register:build:ios` (which builds the web bundle and copies it into the Xcode project).
- `audit_logs.user_agent` for register actions shows a desktop-Mac string (WKWebView), so it cannot identify the app build.
- Offline PIN unlock is online-only (GW-007, unchanged); pairing credentials live in the app's local storage.

### Decisions derived

| # | Decision | Source phrase |
|---|---|---|
| D142 | **Offline mode verified by query; the gaps found are fixed or listed.** Queue, acks, idempotency and exception handling are sound (above). The weak points were all visibility: the back office could not see an iPad's version, unsent sales, Guided Access, power or settings. Fixed by D143–D149. Documented, not changed: PIN unlock still needs the internet (GW-007) and pairing stays in app storage. | *"make certain that offline mode is working properly as intended and if there is any weaknesses we need to harden or any gaps we should fill ... please query the database"* |
| D143 | **Bold "newest version" banner on the lock screen.** Every build carries a fingerprint (sha-256) of the register source (`RegisterShell.tsx` and every local file it imports, plus the native/config files). Vite stamps it into the iPad bundle, Next stamps the same value into the server, `/api/pos/version` returns it. The lock screen shows **green "NEWEST VERSION — ALL GOOD"**, **red "NOT THE NEWEST VERSION — REBUILD THIS IPAD"**, or **grey "THIS APP CANNOT VERIFY ITS VERSION"**; offline it shows the last confirmation time. The preflight prints *"this build will be <code>"*, and the back office shows the server's code. | *"Please add to the lock screen of the app something bold that says I am running the newest version and all is good."* |
| D144 | **Status bar no longer collides with the register header.** The native app hides the iPad status bar (Info.plist `UIStatusBarHidden`, `prefersStatusBarHidden` on the bridge view controller, Capacitor `SystemBars.hidden`). Second line of defence: every full-screen register surface pads by the safe-area inset. | *"The iPad top menu bar with the time and such, collides with our apps top menu bar."* |
| D145 | **Each iPad reports its health.** Every heartbeat and flush sends app fingerprint, build, unsent-sale count and oldest age, rejected rows, menu age, storage readiness and native status (Guided Access, Low Power Mode, charging, battery, keep-awake, iPadOS, free disk) from a new native `GreenwayDevice` plugin. Stored per device as a `site_settings` row (`pos_device_health:<id>`, throttled to one write per 5 minutes unless something changes). | *"make the iPad connection as perfect as possible"* |
| D146 | **Owner-only lockdown policy.** New permission `registers.lockdown` (owner only). Register Activity → **iPad setup & lockdown**: keep the screen awake (default on); what happens when Guided Access is off: nothing / warn (default: bold red lock-screen notice) / block (refuse PIN unlock); days before an active device is flagged stale (default 3). Registers pick it up on the next heartbeat. Audited `pos.ipad_lockdown_saved`. | *"make the iPad behavior set in stone and something only I can undo"* |
| D147 | **Per-iPad setup checklist with live verification.** 18 items in five groups (pin the app, iPad settings, app build, power/network/accessories, offline drill) with exact taps. Items the iPad can measure (Guided Access, keep-awake, Low Power off, newest version, charging, no unsent sales) show the device's live answer; a tick the device disproves turns red and does not count. Only the owner ticks; each tick audited `pos.ipad_checklist_checked/unchecked`. | *"a checklist or todo list or some enterprise grade method for making this simple, that we can use to make sure the settings are correct"* |
| D148 | **Pinning the app = Guided Access with an owner-only passcode.** Steps on the page and in the checklist; Face ID/Touch ID for ending it off; Screen Time restrictions block deleting or installing apps. The lock screen warns (or blocks, per D146) when Guided Access is off. | *"Add to this how I can pin the app so nothing else can open, so it can't be closed."* |
| D149 | **Stale devices are flagged.** An active device with no contact for the policy's days is shown in red with "revoke it on POS devices". Today that is the **Test iPad**. | professional call, *"Please go above and beyond"* |
| D150 | **Value-adds:** the preflight refuses to build without a fingerprint and prints it; the confirmation is remembered on the iPad only for the same build; the back office summary says how many iPads need a rebuild; the offline drill is in the checklist; the app itself keeps the screen awake when the policy says so. | *"Please go above and beyond"* |

## Owner requests, 2026-11-02 / 2026-11-03 (recorded verbatim, CVB-8: Cultivera history in our reports and forecasts, cockpit taxes, sales by hour, Leafly tile)

> Thank you, that worked. Now that we have everything, would it be smart to backfill our reports so we can see our historical data in our reports and forecasts and such. Is this something an enterprise grade platform would offer or do for a migrating customer? Please deep research this. Then recon our reports. If we are to add the data to our reports, I want the Cultivera data to be clearly marked somehow so I know which systems data we are using as a forecast or comparison. Please clone a fresh copy of the repo, the. Complete all tasks before returning back with a summary report. Follow the standing rules. Thank you.

> Thank you. I agree with your plan, I want to build all of what you have laid out as recommendations. I want to add to this as well a slight enhancement to the main dashboard cockpit. I want to see excise tax, sales tax, and after tax sales figures. Also, the sales by hour section is broke. Please also repurpose the menu upload tile to be a Leafly dedicated tile for a quick look at connection status, last sync, etc. the menu upload is a one time thing and is done now so we need to retire the page at some point. Please prob the sandbox one time, if it is working, proceed, if not, stop. Because the sandbox is unstable, commit work out of it often to keep the work safe. Push and merge to the repo often to keep the work safe. Follow the standing rules. Thank you.

### What the research and the live back office showed (read-only, 2026-11-02 PST)

- **Enterprise practice.** Lightspeed X-Series does not bulk-import sales from a previous POS; its demand forecasting wants 6 weeks of recent sales and 2 years for seasonality. Paid importers (Hyperspace) tag imported sales with a "Historical" employee/payment because imports change inventory and are hard to remove. Cova recommends a clean cut-off with side-by-side reporting rather than moving transactions. Dutchie tells stores to archive the old system's reports before leaving. KORONA lists three options and recommends summary-level history (1 to 2 years) when transactions cannot be imported. Shopify-style imports keep the original dates and are reconciled to the cent. Sources are listed in docs/roadmap/CVB-CULTIVERA-BENCHMARK.md section 9.
- **Cultivera.** `reports/daily-sales` has 790 days (2024-08-30 to 2026-10-31) of dollar figures but no order or unit counts. The `orders` grid (archived as `orders.YYYY-MM.jsonl.gz`) has per-order `Total` (tax-inclusive, after discount), `Units`, `IsCompleted` and `CreatedAtStr` (Pacific wall clock).
- **Reconciliation, to the cent.** On days without returns, the sum of `Total` over completed orders equals Cultivera's `NetSales + Taxes`: 2026-10-31 = $8,886.34 (192 orders, 404 units); 2025-03-15 = $9,106.35. Days with returns differ (2025-12-24: $8,300.28 against $8,319.28; 2024-11-03: $15,341.12 against $15,448.36), so those days are flagged, never silently used as matching.
- **Our reports.** The Forecast, Overview and Sales tabs read only our `orders`. Forecast and Overview revenue is the order total (tax-inclusive), the same basis as Cultivera's completed-order totals. Only the Cultivera Benchmark tab reads Cultivera data.
- **Dashboard.** "Sales by hour (today)" drew every bar at its 3 px minimum: each bar's height is a percentage of a flex column that has no height of its own, so the browser treats the percentage as auto. Reproduced in a headless browser with the same CSS, and fixed the same way. The "Last POS import" tile still points at the one-time menu upload page.

### Decisions derived

| # | Decision | Source phrase |
|---|---|---|
| CVB-D15 | **Cultivera history is kept separately, never mixed into our books.** A new table `cultivera_history_days` (0338) holds one row per Pacific day: Cultivera's completed-order revenue (tax-inclusive, after discount, in cents), completed orders and units, built from the archived `orders` parts (sha256-checked bucket copy) and cross-checked against Cultivera's own daily report (`NetSales + Taxes`). A day that does not match (usually a return day) is stored with the difference and flagged. Nothing is written to orders, inventory or the general ledger. Owner-only, kept by the factory reset. Built by **Build report history** on the Cultivera Archive page (audited). | "backfill our reports so we can see our historical data"; never guess |
| CVB-D16 | **Forecast data source switch.** Reports → Forecast gets "Data source": **Greenway only** (default), **Greenway + Cultivera history**, **Cultivera only**. Cultivera days are used only before the cut-over date, never on a day we have our own figures. The two Cultivera options are owner-only (`cultivera.benchmark`). Cultivera actuals draw as their own line, labelled with a gold **"Cultivera (imported)"** badge, with a dashed line at the cut-over, and a note says which system fed the forecast. The AI insights are told the source. | "I want the Cultivera data to be clearly marked somehow so I know which systems data we are using as a forecast or comparison" |
| CVB-D17 | **"Same period last year" on Overview and Sales.** An optional comparison of revenue, orders and units with the same calendar days one year earlier. Each figure says which system it came from (**Greenway** or **Cultivera (imported)**), and a period that spans both is shown split, never blended silently. The Cultivera part is owner-only. | same |
| CVB-D18 | **Cockpit taxes.** The dashboard's today block adds **Excise tax**, **Sales tax** and **After-tax sales** (what the store keeps: the pre-tax base). They are computed by the same engine as Reports → Tax (`getWaTaxReport`: 37% excise on cannabis lines, 9.3% combined sales tax, medical exemptions honoured), on completed orders today. | "I want to see excise tax, sales tax, and after tax sales figures" |
| CVB-D19 | **Sales by hour fixed.** The bars now sit in a fixed-height track so their percentage heights work. Only the hours from opening to closing (or to the last sale) are drawn, and each bar shows its amount and order count on hover. | "the sales by hour section is broke" |
| CVB-D20 | **Leafly tile replaces the menu-upload tile.** The dashboard's "Last POS import" tile becomes **Leafly**: the same connection verdict as the Leafly page (connected / waiting / failed / not connected), when Leafly last received the menu, and the last automatic check. It links to the Leafly page for those allowed to open it. It never fails the dashboard: an unreadable history shows "Cannot check". | "repurpose the menu upload tile to be a Leafly dedicated tile for a quick look at connection status, last sync, etc." |
| CVB-D21 | **The menu upload page is retired later, not now.** It is listed on the roadmap (CVB-12): remove every link to `/admin/menu-imports`, keep the import history readable, and then remove the page. | "we need to retire the page at some point" |
| CVB-D22 | **Ship in small merged slices.** Each slice is committed, pushed, rebase-merged and checked on Vercel before the next starts, because the sandbox is unstable. | "commit work out of it often ... Push and merge to the repo often" |

## Owner request, 2026-11-03 (recorded verbatim, D151–D155: drawer close slip to leave with the till, read-only view of the second count)

> Thank you. That is working great now. I need your help enhancing the end drawer feature on the iPad register. I want it to print a short receipt with the employee name and register number and other such important details so they can leave it with the till for the second counter to know who's till they are counting. The Second counter should have an option to see the numbers they input after submitting their count. I want to be able to see the table with the numbers in it again. Read only. I have another agent working, so complete all tasks, commit them out of the sandbox to keep the work safe, then wait to merge until I say it is safe to do so. Follow the standing rules. Thank you!

### What production showed (read-only, 2026-11-03 ~07:10 UTC)

- `drawer_counts`: 8 `open`, 8 `close` and 6 `second` rows. Every drawer with a second count has exactly one `second` row holding the full bill-by-bill breakdown. **The numbers the second counter typed are already saved, so no migration is needed**: only a read path and a screen.
- Two drawers were closed and waiting for a second count at the time (Sales Register 2 closed 07:09 UTC, Sales Register 1 closed 07:04 UTC). The register names in use are **"Sales Register 1"** and **"Sales Register 2"**.
- Today a non-manager loses sight of a drawer as soon as their second count saves (the card disappears), so there was no way to look at what they typed.
- The close is blind (D121) and the second count is blind (D122/D123). Nothing printed at the till may carry the counted or expected amount.

### Decisions derived

| # | Decision | Source phrase |
|---|---|---|
| D151 | **The till API returns the slip details on close.** `/api/pos/till` `close` now also returns `closeSlip`: drawer id, register name, who closed it, who counted it in, business day, opened and closed times, the iPad's name. **No money**: no counted total, no expected, no tips, no over/short. A failed lookup never fails a close that already saved. | *"print a short receipt with the employee name and register number and other such important details"* |
| D152 | **The iPad prints a DRAWER CLOSED slip right after a close.** Banner **"DRAWER CLOSED — LEAVE WITH THE TILL"**, the register name and the employee's name in large print, then register, closed by, opened by (when a different person), business day, drawer opened and closed times, iPad and a short **drawer ref** (the first 8 characters of the drawer id), and a line telling the second counter to count by themselves and enter their own PIN on Register Activity, with blanks for their name and time. New print kind `drawer_close`; the printer refuses one that would open the drawer (it was already opened and audited for the count, D130). If the printer fails, the close still stands and the banner says to use **MORE ▸ Reprint drawer close slip** (marked "REPRINT"). If the server sends no details (old server), the iPad prints from what it knows. | *"so they can leave it with the till for the second counter to know who's till they are counting"* |
| D153 | **The slip shows no amounts, by design.** A slip saying how much was counted would give the second counter the number to hit, and the second count would no longer be independent. A test fails the build if a `$` amount ever appears on the slip. | professional call, protecting D121–D123 (blind close and blind second count) |
| D154 | **The second counter can see the numbers they entered again, read only.** After **Save second count**, Register Activity shows **"See the numbers you entered"**, open: every bill and coin ($100 down to 1¢) with quantity, amount and total, as plain text (no boxes, no buttons). The drawer stays visible to non-managers as a **"Second count saved"** card with the same read-only table until a manager reconciles. Managers see a **"Second count table"** on the reconcile card, and the till summary (history) shows it too. Only the second count's own table is shown: never the closer's count or expected cash. A wrong count is still corrected the existing way (D126/D127), never by editing this table. | *"The Second counter should have an option to see the numbers they input after submitting their count. I want to be able to see the table with the numbers in it again. Read only."* |
| D155 | **Value-adds:** the drawer ref is printed on the slip and shown on every second-count card, so paper can be matched to screen; the slip reprints from MORE; the post-save URL only accepts a real drawer id. **Not merged until the owner says it is safe** (another agent is working). The register fingerprint changes, so **both iPads need a rebuild after merge** (the lock screen will say so). | *"complete all tasks, commit them out of the sandbox to keep the work safe, then wait to merge until I say it is safe to do so"* |

## Owner request, 2026-11-03 (recorded verbatim, D156–D160: manifest intake unblock round — duplicate Cultivera uploads, lab-agnostic COAs, books product line)

> Sorry to stop you. It is likely we will continue getting coas from labs we have never heard of. We need our system to not care which lab it came from. Or it needs to flag it so I can confirm myself. But anything that came from CCRS, used a real legit lab. So we can't block products just because we haven't seen that lab yet. Please continue. Thank you.

> Thank you. Yes please build everything you recommended in one round, broken up into manageable slices. Push and merge work often to protect the work. For the Cultivera menus, that was my fault, I thought the button didn't work and so I must have pushed it two more times. Please clear those out and unlock the system so I can start intaking the rest of the waiting manifests. You don't need to build anything for the Cultivera menu upload page, we will retire it soon, we only needed it the one time and we now have all data from Cultivera, so it'll never get used again. Everything else recommended, please build. Follow the standing rules. Thank you!

> Sorry to stop you. Please confirm for me to give me peace of mind, you are clearing the two unpublished Cultivera menus and not publishing the latest version? We have had sales for the past two days now, so I just want to make sure nothing done here is going to mess anything up inventory numbers wise. Please continue. Thank you.

> I'm done. Let me know when it's safe to resume sales on the register please. Thank you.

> thank you. please proceed with all fixes. for number 4, the unposted bills, it is fine that they dont post to the books yet. we have not finished the books yet, and I dont have the resources to finish it. the remaining credits I have left need to be used to solve real problems like blocking sales and other such important things. please complete all task, including the bookkeeping work, if you can keep the spending on it to a minimum. we havent abandoned it, so I want to make sure it is in good shape when we come back to it later. follow the standing rules. thank you.

### What production showed (read-only, 2026-11-03)

- Manifest #12075358321394116 (Edgemont Group dba Sungrown, 32 lots, all new products) showed no price on the product page and *"Partly read … 1 check(s) disagree"* on its COAs.
- **No price:** on 2026-11-01 07:25–07:27 UTC the Cultivera upload was pressed six times with the identical file pair (same `products_file_hash` / `inventories_file_hash`). The 4th copy (import `a474040b`) was published; copies 5 and 6 (menu versions `e1fc37c3`, `2d63d20e`) were created after it, so migration 0236's archive (older staged rows only) never touched them. They stayed `staged`, the cutover guard read them as "Cultivera not published yet", and 34 receiving updates for 3 deliveries (Edgemont, plus the migrated Botanical Arts and Dope Synergy manifests) were held for two days. Nothing alerted.
- **COA:** all 31 certificates are from Medicine Creek Analytics, a lab the readers did not know (test type `Cannabinoid`, analytes `Δ9 THC`, `Δ9 THC-A`, `Activated Total THC`). The state sample id in the lab JSON (`sample.id` 12074675516159269) equals the id in the COA file name and the *External Inv ID* on the PDF, but the identity check only knew two labs' URL patterns.
- **Books:** WCIA-format deliveries store `inventory_category` = `EndProduct` as the lot category, which the receipt/bill category table does not know, so the whole delivery's receipt and vendor bill were refused (Edgemont; Bellevue Cannabis Company is the same).

### Decisions derived

| # | Decision | Source phrase |
|---|---|---|
| D156 | **The two duplicate Cultivera uploads were retired by an owner-approved data operation, not published.** `menu_versions` `e1fc37c3…` and `2d63d20e…` set `archived` with `archived_reason` `duplicate_of_published:c1523a47…`, one `audit_logs` row each (`menu_version.duplicate_upload_retired`). The owner then pressed **Rebuild on the live menu**; the three deliveries published on top of the live menu. Verified after: the old live version archived, nothing staged, every product's stock equal to or 1 lower than the old live menu's last number (the 3 lower = the one sale at 19:20 UTC, after the publish), none higher, none missing; 32 Edgemont products live, all priced. | *"Please clear those out and unlock the system"*; *"you are clearing the two unpublished Cultivera menus and not publishing the latest version?"* |
| D157 | **A copy of an upload that is already live never blocks receiving again.** The guard ignores a staged real upload whose products AND inventories file hashes both equal a published real upload's (re-pressing the same export). A missing import row or hash keeps the old rule (blocks). No change to the upload page (it is being retired). | *"I thought the button didn't work and so I must have pushed it two more times"*; *"You don't need to build anything for the Cultivera menu upload page"* |
| D158 | **A receiving update held for more than an hour sends one alert** (email + phone, through the cutover watch every 5 minutes), linking the cutover page, so a silent two-day hold cannot happen again. | professional call: the hold was invisible for two days |
| D159 | **A lab the system has never seen is read, proven by ids, and flagged for the owner to confirm. It never blocks a product.** The lab JSON reader accepts other spellings (Greek Δ, *Activated Total THC*, *Total Cannabinoid*, test type *Cannabinoid*, `sample.source_id`). A general PDF reader reads any lab's potency table, accepting a row only when its mg/g is 10 × its % (no guessing), and re-adds the totals. Identity is proven by ids, never by the lab's name or host: the PDF's 16+ digit WSLCB inventory id equals the lab JSON's sample id AND the PDF's lab sample id is named by the lab JSON; or, with no readable PDF, the transfer's certificate link names that inventory id. Every certificate the general reader reads shows *"New lab layout … Please confirm these numbers against the PDF; the product is not held."* A certificate for a different sample is still caught. | *"We need our system to not care which lab it came from. Or it needs to flag it so I can confirm myself."*; *"we can't block products just because we haven't seen that lab yet"* |
| D160 | **A WCIA delivery's lots are filed in the books by their state inventory type when the category is the placeholder "EndProduct".** Only when the category itself is not recognised; never into the three non-cannabis accounts; an inventory type the table does not know still refuses; blank stays an honest unknown. Both refused deliveries (Edgemont/Sungrown 12075358321394116, 32 lots; Bellevue 01M624SC4JCCB917, 27 lots) now map lot by lot (measured: 15 cartridge, 9 disposable, 10 concentrate, 9 preroll, 8 preroll pack, 3 blunt, 4 flower, 1 solid edible). They are already finalized, so they are **not re-posted now** (owner: the books are paused); re-posting them is the first item when the books work resumes. No D161–D163: the unposted-migrated-bills slice was dropped by the owner. | *"please complete all task, including the bookkeeping work, if you can keep the spending on it to a minimum"*; *"it is fine that they dont post to the books yet"* |


## Owner request, 2026-11-04 (recorded verbatim, D161–D168: offline PIN unlock and an outage-proof register)

> thank you. please now build for me something that allows my employees to unlock the ipad registers in offline mode. we cant ring a sale if we cant get past the pin unlock page. if there are other features that we need or should have so that we have an exceptional system that works no matter the situation. use every enterprise grade solution to make this the most robust, hardened feature possible. I have another agent working right now, so complete all work, commit it out of the sandbox to keep it safe, then wait to merge it until I tell you it is safe to do so. go above and beyond for me. follow the standing rules. thank you.

> Sorry to stop you. It’s safe to merge work now. Please finish and merge all work when you are done. Thank you.

### What production showed (read-only, 2026-11-04)

- Unlock was server-only: the lock screen answered *"Offline — unlock requires a connection in this build."* (GW-007, open since the first audit). A register that idled to the lock screen during an outage could not ring a sale although the offline sale queue works.
- 11 active employees have a clock PIN (10 managers, 1 sales); 3 POS device rows. PINs are stored as scrypt hashes, which cannot be turned into an offline check without the PIN, so an iPad can only learn a check at the moment the person proves the PIN online.
- No `pos_offline_unlock_policy` row exists, so the defaults below apply until the owner saves the card.
- The `pos_sale_events` event_type CHECK is exactly the 0301 list, so a new audit event type needs migration 0339.
- The price-override window refused as soon as the iPad was offline, before any fallback could run (found and fixed in this round).

### Decisions derived

| # | Decision | Source phrase |
|---|---|---|
| D161 | **A locked register unlocks with a staff PIN when the internet or the server is down.** The iPad keeps, per employee, a one-way verifier: HMAC-SHA256 of a device key over PBKDF2-SHA256(PIN, device salt, 600,000 rounds) and the employee id. The PIN is never stored. The device key is derived on the server from a secret, the device id and the owner's reset epoch, so a verifier is useless on any other iPad. The vault is a this-device-only, never-synced keychain item, erased on unpair. | *"allows my employees to unlock the ipad registers in offline mode"* |
| D162 | **Arming happens only at an online PIN proof** (unlock, lock-screen clock, approval). Every 10 minutes online the iPad fetches the staff roster (names, roles, a PIN stamp; never a PIN, hash or verifier) and drops anyone missing, deactivated or whose PIN changed. Only a fully parsed 200 may purge; an error never erases the vault. | *"the most robust, hardened feature possible"* |
| D163 | **Offline is a fallback, never a bypass.** It is tried only when the request throws, times out (8 s) or the server answers 5xx. A 4xx answer (wrong PIN, inactive, handbook, register not assigned) is final. | *"enterprise grade"* |
| D164 | **Anti-guessing and time limits.** 5 wrong offline PINs pause the pad (30 s doubling to 15 min); 25 in a row erase the vault. A clock moved earlier than the last server contact stops offline unlock. Owner limits: longest offline stretch (default 168 h, 4–720) and how recent an online unlock must be (default 30 days, 1–90). | *"works no matter the situation"* |
| D165 | **Offline also covers the other PIN gates needed to keep selling:** lock-screen clock in/out (the iPad asks in or out), and manager/lead approval of price override and no sale (owner can turn approvals off). Drawer count-in, drops, swaps, closes, voids, returns, employee purchases, loyalty redemption and the day report stay online-only (they move money or read server records). | *"other features that we need or should have"* |
| D166 | **Every offline PIN use is audited and re-judged.** It is queued as an `offline_auth` event (migration 0339) and re-checked at sync: unknown or inactive employee, approver no longer a manager/lead, or a key from before an owner reset goes to Exceptions. | *"enterprise grade"* |
| D167 | **Owner-only control and an emergency reset.** Register Activity → iPad setup & lockdown → Offline unlock (`registers.lockdown`, audited): on/off, the two limits, offline approvals, and **Reset offline PINs** (typed RESET) which bumps the epoch so every iPad erases every verifier at its next check-in. A failed settings read never moves the epoch backward. | *"something only I can undo"* (D142 standard) |
| D168 | **Visible readiness.** The lock screen shows *Offline unlock ready: N people*; each iPad's health report carries offline readiness (armed count, approvers, failures, wipes, key) and the iPad setup page judges it; the checklist gains a device-verified **Offline PIN unlock drill passed (D161)**. | *"works no matter the situation"* |


## Owner request, 2026-11-04 (recorded verbatim, D169: vendor-menu descriptions save; D170: the offline backlog)

> Please add all of these things to the todo list so we can be fully operational while internet is down. It’s fine if online orders don’t make it to the registers. Everything else should work though. But before we work on that, I need your help with an issue I’m having with saving the descriptions from fetched menus for purchase orders via the web crawler. Please log in to supabase again, and look at the recent activity from those tests I did earlier today. I can fetch the menu items, and I can save the images. It fails to save the descriptions, it says so under the save all assets button. Please help me fix this so I can start attaching descriptions to my products. Follow the standing rules. Thank you!

### What production showed (read-only, 2026-11-04)

- `audit_logs` `cultivera.kb.strains_saved` (01:09 and 01:11 UTC, snapshot `f3f5e79b…`): 19 images saved, **descriptionsSaved 0, kbWriteFailed 19**, reason *"The Knowledge Base write did not complete."* `cultivera.media.bulk_saved`: 20 images. So images landed and every description write was refused.
- Vendor-menu KB identities are built as brand, product and variant joined with the character U+0000 (`kbIdentityForItem` in the Cultivera, GrowFlow and LeafLink link cores) and that value was sent as `kb_products.pos_product_key`.
- A live probe showed PostgreSQL refuses it: *"22P05 unsupported Unicode escape sequence: \u0000 cannot be converted to text"*. The upsert failed, its error was discarded, and the button could only say the write did not complete.
- The same key made every `media_usages` row for `kb_product` / `cultivera_strain` fail silently (0 such rows in production).
- Ruled out: table grants, the actor's staff row, the unique index (brand_slug, product_slug, variant_label). Crawler rows (218) already have a NULL key; real POS keys are digits.

### Decisions derived

| # | Decision | Source phrase |
|---|---|---|
| D169 | **A vendor-menu description is saved into the Knowledge Base.** A menu identity is not a POS key: `pos_product_key` keeps an existing key, else stores a real key, else NULL. The row is still found by brand + product + variant. Every free-text field is cleaned of U+0000 before writing. The media usage ledger stores menu identities as `brand/product/variant`. A refused Knowledge Base write now shows the database's own reason under the button (code and message), never only *"did not complete"*. Re-running **Save all assets** is safe: images de-duplicate, and descriptions fill empty slots only (curated text is kept). | *"It fails to save the descriptions, it says so under the save all assets button. Please help me fix this so I can start attaching descriptions to my products."* |
| D170 | **The register must work fully offline except online/pickup orders.** Every action still marked online-only is logged as a build item in `todo.md` (section *OFFLINE BACKLOG*), each with the reason it needs the server today. | *"Please add all of these things to the todo list so we can be fully operational while internet is down. It’s fine if online orders don’t make it to the registers. Everything else should work though."* |


## Owner requests, 2026-11-04 (recorded verbatim, D171–D176: the offline backlog built)

> Thank you. I will test that now while you finish all remaining offline mode tasks. Is it possible to include online orders and pickup orders to the offline mode? Would that require buying a data plan for the iPads or something? If it's possible to have those included, please do so, or explain to me how enterprise grade solutions deal with this. I want to make sure we are fully hardened and prepared for any situation. In the summary report, please give me a terminal command for generating the hash key for the vercel env variable value. Break it up into manageable slices, push and merge work often to keep it safe from the unstable sandbox. Follow the standing rules. Thank you!

> Sorry to stop you. I forgot to answer your question. Please add customer loyalty to the iPad. Our data is safe. I want all features unlocked. Please continue. Thank you!

> Please continue. Follow the standing rules. Thank you.

### Decisions derived

| # | Decision | Source phrase |
|---|---|---|
| D171 | **Every register action works offline except new online orders**, built in slices O1–O15 (PRs #1663–#1674): drawers, approvals, scan unlock, voids, returns, employee purchases, loyalty, out-of-stock flags, emailed receipts, Fix & sell, lot details, a provisional X and already-downloaded pickup orders. Each is queued and re-judged by the server at sync; anything refused lands on Exceptions. | *"finish all remaining offline mode tasks"* |
| D172 | **New online orders need store backup internet, not iPad data plans.** A website order lives on the server and cannot reach an iPad with no internet. The enterprise answer is a dual-WAN router with cellular failover (Peplink / Cradlepoint on a Verizon or T-Mobile business line, or Starlink); a phone hotspot is the stopgap. What software can do is done: the pickup book is cached encrypted and orders already waiting can be handed over offline (O14); a pickup closed offline after an online cancellation is audited `order.pickup_closed_before_sync`. | *"Would that require buying a data plan for the iPads or something? … explain to me how enterprise grade solutions deal with this."* |
| D173 | **Loyalty on the iPad.** The member book (names, points, tier, medical flag) is cached on the iPad, encrypted as patient-class data, for offline lookup, scan-attach, history and 150/300-point rewards limited to the saved balance and re-judged at sync. | *"Please add customer loyalty to the iPad. Our data is safe. I want all features unlocked."* |
| D174 | **Offline voids and returns only for this iPad's own sales**, from an encrypted sale book, with a manager/lead PIN. One queued `reversal` event (migration 0341) is replayed through the online void/return machinery as of when the cash moved, tied to the exact sale uuid, with the approver re-checked and the refund required to match. | *"I want to make sure we are fully hardened and prepared for any situation."* |
| D175 | **Long-outage warnings.** Offline, the banner shows the saved menu's age (after 2 h or an earlier day) and warns 24 h before offline PIN unlock stops; the sale book is size-capped; an outage drill is in SOP-01 §4.32. | *"fully hardened and prepared for any situation"* |
| D176 | **POS_OFFLINE_SECRET** (Vercel env) is generated with `openssl rand -base64 48`. Changing it later resets every iPad's offline PINs. | *"please give me a terminal command for generating the hash key for the vercel env variable value"* |


## Owner requests, 2026-11-05 (recorded verbatim, D177: Label Studio)

> I need your help enhancing the label printer features we have currently to better suit our needs. We use the rollo x1040 wireless label printer. Right now the system only uses it in receiving, for printing a label from the manifest. It is a very simple and basic feature, and I want to now create a much better version of it now that I know what I need. The printer is meant to add barcodes to products that have damaged barcodes, or don't scan, or were sent with the wrong barcode on it, or it's for glass and non cannabis goods that don't have barcodes. I want a much fancier, far more professional label builder experience. I need to be able to select from the various size labels, not just rollo but any vendors sizes. I need to be able to switch between 1D and 2D barcodes (qr codes) and the info I want on the label. This should be connected to receiving as it already is, and should be available in the product detail pages for both cannabis and non cannabis inventory. Please go above and beyond when building this. It needs to be exceptional, professional, enterprise grade, easy to use. Clone the repo, read agents.md, the standing rules, then proceed with building everything needed to make this a fantastic experience. Follow the standing rules. Thank you!

> Please continue. Follow the standing rules. Thank you!

### Decisions derived

| # | Decision | Source phrase |
|---|---|---|
| D177 | **One Label Studio replaces the fixed 4×6 lot label**, built in slices S1–S6 (PRs #1676–#1680 and the S6 PR). S1 is a cited stock catalogue (Rollo, OnlineLabels, Zebra, DYMO, custom) with a fit check against the Rollo X1040's 1.57″–4.1″ / 203 dpi limits. S2 is Code 128, QR and UPC/EAN drawn natively, proven to decode with zxing-cpp at printer dpi. S3 is a field picker and layout engine with scan-readiness warnings. S4 is the studio UI (to-scale preview, batch copies, one label per page). S5 adds entry points from receiving manifests, lot and product pages, Other Inventory items, drafts and keyed-in invoices. S6 adds saved store designs with a default per kind, and an append-only print history (migration 0342). Cannabis labels go beside the producer's label, never over it (WAC 314-55-105). | *"I need to be able to select from the various size labels, not just rollo but any vendors sizes. I need to be able to switch between 1D and 2D barcodes (qr codes) and the info I want on the label. This should be connected to receiving as it already is, and should be available in the product detail pages for both cannabis and non cannabis inventory."* / *"enterprise grade, easy to use"* |


## Owner requests, 2026-11-05 (recorded verbatim, D178–D185: the self-healing partner round)

> Thank you. I had to rush to deploy this system so I didn’t have to pay Cultivera another year. My employees, and myself for that matter, is still learning how to use the system properly as intended. So mistakes are going to happen while we work through this part. I need a system that is much smarter, or much more determined to help me out and do things for me. I am not a pro or an expert, and I am now alone in the realm of self servicing systems. We have a crazy powerful system, and someone half blind flying it. All I know is, if product left the shop and money was given to me in exchange, there can be no manual exceptions. I want you to deal with it. You know more than I do, you can prob and query unlike I can. Is there a way to give the system access to supabase so I can ask the system to help me fix things, or tell the system how I want it to fix it for me? If you can manage the exception for me, can’t the system too?  When it comes to paying the correct amount of taxes, or reporting the right numbers to CCRS, my input doesn’t matter. The numbers and data need to make it to CCRS and I need to pay the correct amount in taxes. I need to report the correct numbers. Everything else regarding enhancing the system to gently require correct behavior is absolutely warranted and wanted. Don’t let us push a button twice by accident, make it blatantly obvious a button is working or thinking. Disable it while it thinks. Give more precise direction when it comes to cash procedures. It needs to be spelled out on screen. This is the step you are on, this is what’s required of you, do this, do this, do that, done. Validate us when we are done so we aren’t left guessing. If there is a step to be done, make it loud. The morning people need to count last nights tills and prepare the deposit bag, make that loud on the min cockpit admin page. I hate to say this, but we are lazy potheads, we need nudging. We need special hand holding. We have not had a proper system ever, so we have not understanding of how it should be done yet, per an enterprise grade level of management. Cash handling, sop, opening and closing tills, daily employee tasks and obligations. I am not a hard ass or someone that likes to put my foot down. This system is meant to do this for me. We build the perfect system, and the employee sits in their tube and floats down the lazy river. Build me a smarter system that is more my partner and manage the data side of things. You know the database, I need you to own it now, if the system needs help, it needs you to query it and fix it. Can you built this for me? Can you make a more aggressive system that is willing to step up and help me fix the issues with out me needing to lean on you? I love ai at this point, it’s making this process incredible, so if I can keep that level of superiority inside my system, to help me with real issues rather than me just scratching my head in complete confusion. Please work on building and fixing and hardening all things you found wrong. Don’t worry about connecting the books. We aren’t there yet. Sage handles the books for now. Before you begin, please tell me what you can do for me to build a system that can take more responsibility for itself and help me do what’s needed so I don’t have to make every single difficult fix I do t actually know how to fix. Everything needs to be plain English. I don’t have an it guy any more, I don’t have someone I can call and say it’s not working fix it. I am those roles now, which means I need you to fill those shoes now too. Before you build just yet, please tell me what you can build for me. What you can let this system do for me, so we can have a more productive experience knowing the weird and abnormal stuff is being dealt with too. Give me your incredibly well thought out strategy and plan for me. Tell me you can build me a system that self heals. That can report accurately to CCRS. If the system can work out we can sell something we couldn’t before by doing so me cool trick, then let’s do more cool tricks to get it reported. We are better than everyone else, our system is better. Let’s make that statement a matter of fact and not a wishful pipe dream. No code edits. Just strategy. Follow the standing rules. Thank you.

> Thank you! Yes please go ahead and begin all tasks, one slice at a time, until the whole round is completely finished. Set ai to be level 2 to start. Cash rules, 167.5 for employees, 300 for manager (I think, double check the code on that, I can’t remember the manager float). Cash should be dropped if over 2k in sales for their register. Either of the morning employees may build the deposit bag. I am making all of my employees manager types. I am not big enough to have a dedicated manager per shift, so I need to trust my employees, which means we need a system that is very good at beating the fraud triangle. I am the only one to seal the bag and take it to the bank. There should be a deposit bag for every single day. For the two sales that already happened, they can be recorded as rung. Nudges by admin screens only for now,  it build the email and text options so I can use it if needed. They will listen if they are nagged on their phones. Go above and beyond for me. Give me the best possible system that helps me, works for me, and encourages properly behavior from my employees. Push and merge work often to protect it from the unstable sandbox environment. Follow the standing rules. Thank you.

### Decisions derived

| # | Decision | Source phrase |
|---|---|---|
| D178 | **Sales always land.** If product left the shop and money changed hands, the sale is recorded. Lines are always sent with the same columns, so one loyalty line can never null out another (the root cause of the stuck loyalty sale). A discount rate that changed between the ring and the sync is recorded **as rung** with an audit flag (the receipt is the truth). Exceptions caused by a system fault are retried automatically by a frequent cron; an owner/manager can press **Retry this sale** or **Record as rung** on Exceptions. Hard legal blocks (hours, recall, expired edible, limits) are never auto-forced. A replayed sale keeps its real sale time for CCRS and taxes. The two stuck sales are recorded as rung. | *"if product left the shop and money was given to me in exchange, there can be no manual exceptions"* / *"For the two sales that already happened, they can be recorded as rung."* |
| D179 | **Busy buttons everywhere**: every admin and register action button disables itself, shows a spinner and says what it is doing while it works. | *"Don't let us push a button twice by accident, make it blatantly obvious a button is working or thinking. Disable it while it thinks."* |
| D180 | **Blind-count integrity**: because everyone is a manager type, the system itself beats the fraud triangle: the closer's count is preserved, hidden until the second count, and fast or identical second counts are flagged. | *"I am making all of my employees manager types … we need a system that is very good at beating the fraud triangle."* |
| D181 | **Guided cash.** Floats are $167.50 per sales register and $300.00 for the manager till (verified in the database). A safe drop is required once a register's cash sales pass $2,000. A deposit bag exists for every business day; either morning employee may build it; **only Michael seals it and takes it to the bank**. Morning duties (count last night's tills, build the bag) are loud on the admin cockpit, step by step. | *"Cash rules, 167.5 for employees, 300 for manager … Cash should be dropped if over 2k in sales for their register. Either of the morning employees may build the deposit bag … I am the only one to seal the bag … There should be a deposit bag for every single day."* |
| D182 | **Night watch and nudges.** A nightly health check and morning report; nudges appear on admin screens now; email and text channels are built but switched off until the owner turns them on. | *"Nudges by admin screens only for now, it build the email and text options so I can use it if needed."* |
| D183 | **CCRS and taxes are correct by construction**: completeness checks, lot-shortfall repair and a plain-English taxes-owed screen. | *"The numbers and data need to make it to CCRS and I need to pay the correct amount in taxes."* |
| D184 | **Greenway Partner AI at Level 2**: it can read the database and propose fixes; it acts only through approved, audited repair tools. | *"Set ai to be level 2 to start."* |
| D185 | **Daily role checklists** so each shift knows exactly what it owes. | *"Cash handling, sop, opening and closing tills, daily employee tasks and obligations."* |

**D179 as built (S2).** PendingKeeper already greyed out, spun and locked every admin server-action button, so nothing was rebuilt. S2 adds the third step the owner asked for, *"ends with a big green check: 'Saved. You're done.'"*:
- **Green card only when the redirect URL proves the save.** That means a fresh `?saved=`/`?ok=`/… key, or landing on a new page with no error key.
- **Red "That did not save." card** for `?error=`/`?blocked=`/`…Error=`, showing the server's own words.
- **Silence otherwise**, because a green check on a failed save teaches staff to trust a lie.
- **Confirm questions moved to the button click** on three forms that asked inside `onSubmit`. There, a Cancel left the form held busy and swallowed the next press.
- **Public vendor ACH page:** its two buttons now show a busy state too, since it sits outside the admin keeper.
- **CI guard:** every async iPad and admin button must carry `disabled=`.

**D180 as built (S3).** Migration 0343 plus pure `count-integrity-core.ts` (36 self-tests) and 14 CI tests:
- **The closer's count is never overwritten.** Reconcile and correction now write a new `reconciled_count_minor` column; a database trigger refuses any change to the closer's count or the second count once the drawer is closed. 0343 backfills old drawers by restoring the closer's original figure from the `drawer_counts` 'close' row.
- **Money reads the reconciled count.** Posting, drawer figure, EOD sheet and deposit bag all read `countedCashMinor()` (reconciled, then second count, then closer). A closed drawer with no second count is withheld from the deposit bag with a plain message, so a bag is never built on an unchecked count.
- **Hidden until the second count.** Registers, history, EOD, oversight attention and the activity feed show "Hidden until the second count is done" instead of the closer's figure.
- **Timed, flagged, never blocked.** The second-count form carries a signed "opened at" token. A save under 2 minutes, an identical figure saved fast, the closer counting their own drawer, or a missing timer raises a loud red "Check this second count — have a third person count the drawer" on the reconcile card and history, plus a `drawer.second_count_flagged` audit. Staff are never blocked; the owner sees it.
- **Owner action:** apply 0343 after 0341/0342 (MIGRATIONS_TO_RUN.md has the check query and rollback).

**D181 as built (S4).** Pure `guided-cash-core.ts` (38 self-tests), `guided-cash-store.ts`, `GuidedCashPanel`, `/api/pos/drop-status`, and 13 CI tests. No migration.
- **Floats.** The owner asked us to double-check the manager float: it is $300.00 in code and on the live registers. The rule is now one constant, `STANDARD_FLOAT_MINOR = { sales: 16750, manager_till: 30000 }`. Any register set to something else gets a gold "Float setting" notice.
- **Drops.** "Over 2k in sales for their register" is read as **cash taken since the last drop**: cash sales minus cash refunds paid from the drawer minus drops. It uses the same drawer figure the reconcile uses. From $1,500 a drop is *coming*. **Over $2,000 it says "DROP NOW"**, with a suggested amount in whole twenties:
  - in red on the cockpit and Register Activity;
  - on the iPad home screen, polled every 60 s. Tapping it opens the Cash drop flow, which already needs a witness PIN.
  - A partial read says "unknown", never "ok". Nothing ever blocks a sale.
- **Morning duties.** A checklist runs in the order the cash moves: close any open drawer → second counts → reconcile → build yesterday's bag → blind recount by a different person → Michael seals → Michael banks.
  - The next step is marked 👉 and links to its screen.
  - Owner steps are labelled "(Michael only)" and do not nag the crew. The crew count shows "the crew is done" once the bag is recounted.
- **A bag every day.** Any past day (last 14) that had drawers but no bag shows a red alert on Deposit bags and the cockpit, with a "Build the <day> bag" button per day. The night form already takes any past day, so either morning employee can build yesterday's bag.
- **Only Michael seals.** `sealBagAction` is gated by `requireBooksAccess` (owner only), like the bank run. If Michael's sign-in is linked to his employee record, the PIN must be his own. A borrowed login with another PIN is refused and audited (`deposit_bag.seal_refused`).
  - Staff see "waiting for Michael to seal … your part is done", not a form.
  - This **replaces D25's "anyone can seal"**.

**D182 as built (S5).** Pure `night-watch-core.ts` (36 self-tests), `night-watch-store.ts`, `src/lib/notifications/sms.ts`, `MorningReportPanel`, the page `/admin/registers/night-watch`, and 9 CI tests. No migration and no new cron.
- **The night watch** runs inside the existing `platform-health` cron (about 6:25 am PST / 7:25 am PDT), after the database check, so it reads this morning's result. It checks the last 14 days for:
  - drawers left open overnight;
  - drawers with no second count, or not reconciled;
  - days with no deposit bag, and a bag whose night and morning counts differ;
  - bags waiting for Michael's seal or the bank;
  - register sales waiting for a decision (urgent after a day);
  - yesterday's second counts flagged as fast, copied or entered under the closer's login (D180);
  - over/shorts of $5 or more with no reason (last 7 days);
  - anyone on the clock for 14+ hours;
  - a failed or warning health check.
- **Each item** says who owes it (crew or Michael) and links to the screen that fixes it. Urgent items come first, and crew items before Michael's. A failed read says "Could not check …", never all clear (rule 135). Nothing locks anyone out (D27).
- **Nudges on admin screens (as asked).** The report is on the admin home page (only when something is open), on Register Activity, and in full on Night Watch (new nav item, Employee group). Staff see the crew's list; Michael sees everything.
- **Email and text are built and OFF.**
  - Michael turns them on at Night Watch → "Send the morning report to phones". He can set the addresses (empty means the staff alert list) and phone numbers, and choose whether to send on all-clear mornings. A "Send this morning's report now (test)" button sends right away.
  - Owner only (`requireBooksAccess`), audited.
  - Email goes through Resend, as the other alerts do. Text goes through Twilio's REST API and needs `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN` and `TWILIO_FROM` on Vercel. The page says which service is not set up.
  - One message per Pacific day, claimed in `compliance_reminder_log` (`night-watch:daily:<day>`) before sending. The text is at most 320 characters: the count, the first two jobs, and the link.

**D183 as built (S6).** Owner: "The numbers and data need to make it to CCRS and I need to pay the correct amount in taxes." Pure `ccrs-completeness-core.ts` (52 self-tests) and `taxes-owed-core.ts` (20 self-tests), `ccrs-completeness-store.ts`, two pages (`/admin/compliance/sales-check` and `/admin/compliance/taxes-owed`, both in the CCRS nav group on reports.view), and 11 CI tests. No migration and no new cron.
- **CCRS sales check (per week, Production by default, Preprod one click away).** Every cannabis sale line of the week (detail id `order-lineid8`, the id `ccrs-sales.ts` writes) is matched against the rows of live Sale files (not abandoned) and the held list. It reports filed, held (with the reason), and missing. While the week is still running, unfiled lines show as "not filed yet" (pending), never as missing. It also checks the money: the filed rows (quantity × price − discount + sales tax + excise) must equal what the register took for those lines, within 1¢ per line. On live data, Nov 1 preprod: 516 filed rows differ by 33¢ in total. A line filed twice is named. A failed read says "Could not check", never complete (rule 135).
- **Lot shortfalls (a lot that sold more than it ever had; CCRS rejects these).** Record = received + every non-receive adjustment − sold. Each shortfall gets a plain-English cause and the one safe fix:
  - **wrong lot**: the register drew from a sibling lot of the same product. Fix: move that one sale line to the sibling.
  - **count**: a count took away units that were in fact sold. Fix: add a count correction of exactly the shortfall.
  - **split** or **unknown**: explained only, with no button.
- **Repairs (owner only, audited, re-checked against fresh data right before writing).**
  - The move changes only `order_lines.ccrs_inventory_external_id`, guarded by the old value, so a second press changes nothing. It never moves a line that CCRS Production already holds.
  - The count correction inserts one `count` adjustment and leaves `on_hand` untouched (the shelf is unchanged). It is reported to CCRS as Reconciliation. If two presses race, the second is taken back.
  - Neither repair changes stock or money. Partner AI Level 2 (S7) may propose these repairs; only these actions apply them.
  - Live on 2026-11-05: 4 short lots. One is a wrong-lot case, one is a count case, and two are explained only.
- **Taxes owed (one card per month, newest first).**
  - Excise to the LCB on the LIQ-1295 is due the 20th of the next month. Sales tax to the DOR is due the 25th, rolled past weekends and holidays (for example, the Nov 2026 return is due Dec 28).
  - Each card shows filed, due soon, or overdue from the Compliance Calendar's done marks, and a money check: the register's taken total must equal price + sales tax + excise.
  - A "Next to file" line is at the top. There are links to the calendar (to mark a return filed), the tax report and the excise report.

**D184 as built (S7).** Owner: "Set ai to be level 2 to start." Pure `partner-core.ts` (38 self-tests), `partner-store.ts`, `/admin/partner` ("Greenway Partner", Employee group, any manager type), `PartnerChat`, and 10 CI tests. No migration and no new cron. The level lives in `site_settings` key `partner_ai_level`. A missing setting means Level 2.
- **The AI never writes.** It reads a capped, cleaned picture of the live data:
  - the morning report;
  - this week's and last week's CCRS Sale check (Production);
  - open register exceptions;
  - lots that sold more than they had;
  - anything it could not read, which it must say rather than guess.

  It answers in plain English. It is told to never invent a number or a fix, and never to suggest changing a price, a tax rate, an amount, a date or a count.
- **Fixes are proposals made by fixed rules, not by the AI.** Each proposal is bound to one of four approved, audited tools:
  - retry a sale the system tripped on (the same sync chain, legal gates on);
  - record a sale as rung (the receipt is the truth);
  - move one sale line to the lot it really drew from (D183);
  - correct a count (D183).

  Legal blocks and sales that already have an order are never proposed.
- **Level 2 as offered.**
  - A fix that changes nothing about the sale (a retry) may be run by any manager.
  - Anything that changes money, counts or CCRS shows "Michael approves", and only the owner's button runs it.
  - Level 1 is explain-only.
  - Level 3 is shown but not open; a saved 3 reads as 2, never wider.
  - The owner switches levels at the bottom of the page (owner only, audited `partner.level_set`).
- **A press sends only the fix id.** The server re-reads everything, rebuilds the proposals and runs the tool only if the same id is still proposed and the person may press it.
  - The id is a hash of the exact repair, so a changed quantity or lot makes a new id and an old page cannot replay it.
  - Any read error pauses all fixes.
  - Each press is audited (`partner.fix_applied` / `partner.fix_refused`), on top of the tool's own audit.
- **Fix links in answers.** Fix ids cited in an AI answer become links to the matching fix card, but only ids that really exist.

**D185 as built (S8).** Daily role checklists, so each shift knows exactly what it owes ("This is the step you are on… do this, do this, do that, done. Validate us when we are done… make it loud").

- **Where it lives.**
  - New screen **My day** at `/admin/registers/my-day`, in the Employee menu. Any staff login can open it (orders.manage, the same as Night Watch).
  - A compact version sits at the top of the admin home. It only appears while something is open or urgent, and it disappears once the shift is done.
- **One list per shift, built from the live data** (`role-checklist-core.ts`, pure, 60 self-tests):
  - **Opening (morning crew):** close, second-count and reconcile yesterday's drawers; build the deposit bag (either morning employee); a different person recounts it blind; count the float ($167.50 for a sales drawer, $300.00 for the manager till); initial and sign off the opening sheet.
  - **During the shift:** each open drawer's drop status (over $2,000 in cash since the last drop means drop now); the during-shift sheet.
  - **Closing:** the closing sheet; every drawer from today closed and left in the safe for the morning second count.
  - **Michael only:** seal the bag and take it to the bank. Everyone can see these lines, but they never hold up a staff list.
- **Nudging.**
  - 👉 marks the step you are on.
  - 🚨 is loud and always comes first. It covers a drop that is due, an earlier day with no deposit bag (a bag for every single day), and yesterday's crew cash still unfinished after the opening shift.
  - When every staff line up to the current shift is green, the screen says "You're done… Thank you."
- **Read-only and honest (rule 135).**
  - The screen never writes and never blocks anyone; each line links to the screen where the work is done.
  - Anything that could not be read shows ❓ with a hand check, and the shift is not validated while any line is unknown.
  - `?shift=opening|during|closing` previews another shift's list.
- **Builds on existing pieces.** It uses the existing 0327 checklist sheets and the S4 guided-cash duties. No migration, no new cron, no notifications (nudges stay on admin screens, as asked).


## Owner requests, 2026-11-05 (recorded verbatim, D186–D190: the PERF round)

> Thank you. I will test now. I need you to log back in to supabase and help me optimize everything. A lot of the pages, main admin cockpit included, are very very slow to load. I am hoping you can see why in supabase and let me know your thoughts and opinions on it. If you need a read only access to the back office site, let me know and I’ll set you up. I need my back office to be lightning fast. Our database is large at all yet, and already it is incredibly slow. We have done several optimizations to it, but now that you have access to the database, maybe you can more accurately pinpoint why it’s so slow. The main cockpit especially needs to load instantly. Right now, I have to avoid it to get anywhere else in the back office. Please go above and beyond and really impress me with how efficient and optimized the system can become! No code edits yet, just let me know why we are so slow right now and how you plan to fix it. If you need back office access, let me know. Follow the standing rules. Thank you.

> Thank you! Please proceed to fix all issues, big and small. If there is ways to pin optimization and efficiency in the test suite or code or something like that, please make it a permanent issue to address every time we add to the repo. I want optimization and efficiency to be paramount now that we are in live production. Please push and merge often to protect the work from this unstable sandbox environment. Keep the work safe. Go above and beyond. Follow the standing rules. Thank you!

> you are back in now. please continue. follow the standing rules. thank you.

### Decisions derived

| # | Decision | Source phrase |
|---|---|---|
| D186 | **Old menu copies stop piling up.** Each publish clears a few old archived intake copies (newest 5 kept; published, staged, import, test and just-archived copies never touched). The newest facts per product live in `product_latest_facts`, so pruning never changes a past sale's category. | *"I need my back office to be lightning fast."* |
| D187 | **The menu-facts lookup reads one row per product** and never falls back to a walk of every row on a timeout; it reports the error instead. | *"A lot of the pages, main admin cockpit included, are very very slow to load."* |
| D188 | **The cockpit loads instantly**: panels stream in, finished days are cached, shared reads are done once. | *"The main cockpit especially needs to load instantly."* |
| D189 | **Small costs fixed too**: N+1 reads, unscoped menu reads, a 459 kB vendor row, the Vercel region next to the database, missing indexes. | *"Please proceed to fix all issues, big and small."* |
| D190 | **Performance is a standing rule with a guard test**, checked every time the repo changes. | *"please make it a permanent issue to address every time we add to the repo. I want optimization and efficiency to be paramount"* |

**D186 / D187 as built (PERF P1/P2).** Measured read-only on 2026-11-05: `menu_items` held 720,163 rows (755 MB) for 2,288 products, because every intake stage wrote a full menu copy and nothing removed the old ones. The facts lookup sorted all of them (6 s for all keys), and on any error the app walked the whole table 1,000 rows at a time (5,622 walks at 2.15 s a page, the biggest cost on the server).

- **Migration 0344** (owner applies by hand):
  - `product_latest_facts`: one row per product key, kept current by statement-level triggers on insert, update, delete (a clean-slate delete falls back to the newest remaining row) and truncate (the factory reset empties it).
  - `latest_menu_facts`: same signature and answer, now reads that table; SECURITY INVOKER.
  - `prune_menu_version_items(keep, max)`: bounded, service_role only, never changes a fact.
  - Pg-check `scripts/recon/menu-copy-retention-0344-pg-check.sql`; rollback refuses while a key would lose its facts.
- **After 0344:** the owner runs `scripts/ops/menu-copy-reclaim.sql` once (clear the backlog, then VACUUM FULL).
- **App:** both publish paths call the prune after the response (`menu-retention-store.ts`; "not applied yet" is logged, never treated as done). `latest-menu-facts.ts` only walks when the function is missing, and the walk reads its own errors.

**D188 as built (PERF P3, PR #1691).** The cockpit used to wait on one `Promise.all` of about 20 reads, so the slowest read held the whole page. Now:

- The page itself awaits only the session and the URL. Each section (banners, flags, sales, taxes, refunds, hourly, orders, operations, and the My day, Morning report and Guided cash panels) has its own `<Suspense>` with a skeleton, so each one appears as soon as its own reads finish.
- Shared reads use React `cache()`, so each runs once per request.
- Display figures are kept briefly in a cache:
  - today's figures for 30 s;
  - finished days for 10 min;
  - the low-stock count for 2 min.
- A failed read is never stored ("cache the display, never cache the money"). Filings and exports always read live.
- Fixes found along the way:
  - The tax, LIQ-1295, CCRS, Sage and benchmark category lookups now read only the products actually sold.
  - The low-stock count was silently capped at 1,000 of about 2,300 lots. It is now paged and checked.
  - The sales, tax and filing reads now report their errors (rule 135).

**D189 as built (PERF P4a/P4c, PRs #1692 and #1694).**

- **Old menu copies:** every per-product read now reads one row per product (`loadLatestMenuFacts`) instead of every old menu copy. This covers:
  - the return's tax snapshot (which also now reports a failed read instead of quietly treating the item as non-cannabis);
  - the pickup ticket;
  - the Sage "unmapped categories" list;
  - the Leafly labels, which now use the live menu.
- **Product tags:** the public menu's tags and "New" badges are read once a minute and shared by every page. Before, each page view ran 16 queries; `product_first_seen` alone took 287,000 calls. Tag edits and publishes clear the cache at once.
- **Vendor row:** the 459 kB vendor row could not be traced to code from the sandbox. It is listed as a SQL check in the hand-off.

**D190 as built (PERF P4b/P5, PRs #1693 and #1695).**

- AGENTS.md rule 18: "Speed is a requirement, not a polish step."
- `tests/compliance/perf-guard-menu-items-scope.test.ts` scans the whole repo, so every future `menu_items` read must be scoped to a menu version or a row id.
- Vercel functions are pinned to `sfo1`, next to the database in us-west-1 (they ran in pdx1 before).
- A cockpit read that misses its cache and runs past 800 ms logs one `[slow-read]` line in the Vercel logs, so a slow section names itself.

## Owner request, 2026-11-05 (recorded verbatim, D191: label printing fixed and calibrated)

> Thank you. The print settings need significant adjustment. I need to have better use of the available space. I have the correct settings saved in the browser settings. I use the correct label in the back office, have the correct roll fed into the rollo. I tested the 2x1" labels, it prints two labels, the first blank, the second nearly prints off the bottom of the label. Can you make significant improvements so we can start making labels. Deep research the internet. Make our system better. Go above and beyond. Give me settings and abilities I've not even asked for if they exist. Make it perfect. Follow the standing rules. Thank you.

### Decisions derived

| # | Decision | Source phrase |
|---|---|---|
| D191 | **Root cause: Chrome rotates a page that is wider than tall when printing to a thermal printer** (Chromium issue 372435414, reported on a 60×50 mm label; Firefox and Acrobat print it correctly). Our 2×1 page went to the Rollo turned 90°, so it spread over two labels: the first blank, the second cut off. **The fix (new pure core `label-print-core`):** Orientation **Auto** sends wide labels as a tall page (1×2 for a 2×1) with the artwork turned in CSS, so the browser has nothing to rotate. `@page` margin is `0 !important`, which beats the admin's 8 mm pick-ticket print rule. Each page box is 0.01″ shorter than the page, and the last label has no page break, so no stray blank label. **Added (per device, per label size):** Orientation (Auto / Straight / Rotate ↻ / Rotate ↺), Nudge X/Y in 0.01″ steps (±0.25″), Scale 85–105 %, **🎯 Print test label** (border, corner brackets, 0.1″ ruler, centre cross, TOP arrow, the active settings), print-dialog steps for the detected OS (Mac custom size with zero margins; Windows mm and the Rollo TCP/IP driver note), the Rollo Printer Portal media size, and a symptom → fix table (blank+cut, sideways, shifted, too big, every-other-label/drift → recalibrate, faint → Darkness/Speed). **Better use of space:** new **Fill** text size (the default; designs saved on Regular before D178 upgrade once) grows text and code to fill the label with no truncation and the barcode never dropped. New **Edge margin** setting: Standard 1/16″ or Tight 1/32″. | *"it prints two labels, the first blank, the second nearly prints off the bottom of the label"* / *"I need to have better use of the available space"* / *"Give me settings and abilities I've not even asked for if they exist"* |

## Owner request, 2026-11-06 (recorded verbatim, D192-D194: the database stays healthy)

> Thank you. I completed the sql steps and cleared everything out. I'll update you in a few days about what I see in there. I need you to log back in to supabase now. Every few hours the database will become "unhealthy" and I can't use the back office. I get an email alert about the platform health. It's unexplainable and frequent. I am hoping you can go in and locate the instability and fix it so we have a consistently health database that we can communicate with always. Surely supabase isn't a spotty service that goes down every few hours. This has to be something we are doing. If you need help logging in, stop and queue up the browser for me to log you in. Otherwise, please start querying the db. Please look for ways you can add to the ai partnership so that it can help me self heal these issues now. I want a healthy db always. Thank you.

### What was measured (Supabase dashboard, logs and metrics, read-only)

- **Compute:** Supabase **Micro**: 1 GB RAM, 2 shared CPU cores, 60 direct connections. Steady state: RAM 55-80%, swap 50-65%, average CPU under 10%.
- **Two hard stops in six hours.** Postgres logged "database system was interrupted ... not properly shut down; automatic recovery in progress":
  - last good at 21:07:22 UTC on 2026-11-05, back at 21:09:55;
  - last good at 02:24:30 UTC on 2026-11-06, back at 02:28:36.
  - Nothing was logged in between, so the whole instance froze or was killed. CPU recovery spikes at 99% matched both events.
  - The API returned 4,045 "503" responses in the 21:00 hour, then 521/520/525 at 02:00.
- **What came right before each stop:** bursts of 2,000-7,000 API requests a minute from our own website server (user agent `node`). Before the 02:24 stop:
  - about 1,600 a minute were the **same eight `content_blocks` lookups** (footer warning, footer hours image, business hours, social links, brand kit, fonts...), about 255 of each per minute;
  - about 800 a minute were **whole-menu `product_enrichments` chunks** for product photos;
  - plus product-first-seen, overrides and DOH registry chunks.
  - PostgREST logged "Thread killed by timeout manager" in the hour before. `platform_error_events` shows `AbortError` page renders on `/menu/products/[id]` and `/menu/[category]` in the same hours.
- **Not the cause:**
  - The queries themselves are fast; the top statement averages 25 ms.
  - Connections stayed at about 31 of 60.
  - Disk IO budget stayed at 99%.
  - No pg_cron or pg_net backlog.
  - The 516 MB database after the reclaim.

### Decisions derived

| # | Decision | Source phrase |
|---|---|---|
| D192 | **Stop the render stampede (slice A).** The small display tables that every public page reads are now read once a minute into shared snapshots, and each render looks values up in memory: content_blocks (public visitors only; staff preview keeps the live read), published enrichment photos plus media URLs (exact rung and S20 identity borrow), classification overrides, and the DOH registry. A failed read is never cached; a failed, missing or oversized snapshot falls back to the original keyed read. Display only, never money. The DOH registry save now also clears the public menu. Pinned by `tests/compliance/db-health-a-public-snapshots.test.ts` and `public-snapshot-core` self-tests. | "This has to be something we are doing" |
| D193 | **Watch the database's vital signs and let the Partner help heal (slice B).** Recurring check of restarts, connections, idle-in-transaction sessions, long queries, cache hit and database size, with plain-English remedies; safe repairs are owner-approved and audited. **As built:** migration 0345 adds `platform_db_vitals()` (read-only) and `platform_db_heal_stuck()` (ends APP connections stuck mid-transaction 5+ min, cancels APP queries running 10+ min; never the owner's SQL editor; changes no rows), both service_role only. A new cron `db-vitals` (every 10 min at :09) reads them, detects restarts (the start time moved), clears stuck app connections by itself at Partner Level 2 (the tool "touches nothing", so Level 2 = auto, Level 1 = explain only), and emails staff once per restart / at most hourly for trouble (claimed in `compliance_reminder_log`). Greenway Partner gets a DATABASE line in its facts, a "Clear stuck database connections" fix, and is told to explain database trouble first. Platform health shows a live "Database vital signs" card with 7-day restarts and self-heals. Pinned by `tests/compliance/db-health-b-vitals.test.ts` and `db-vitals-core` self-tests. | "add to the ai partnership so that it can help me self heal" |
| D194 | **Recommend the compute step up.** Micro (1 GB) has no headroom for a burst. Small (2 GB) is about $5 more a month. Slices A and B remove the load we caused; the upgrade adds a margin. The owner decides. | "I want a healthy db always" |

## Owner request, 2026-11-07 (recorded verbatim, D195: promotions strategy round, no code edits)

> "thank you. i have upgraded to small now. things are working more smoothly now. please log back in to supabase and help me figure out why the promotions page is not working correctly. i think it is not connected properly to the inventory system. it may have a similar issue we were experiencing on the ipad registers, where when you scan a product that has multi sizes, it gets confused. we are trying to set certain products to be 50% off, and we know they can be set that low, but the page wont let us. and for three of them, legit infused prerolls, says it has no cost info, despite it being there when i go to the inventory detail page. please query the database and deep recon the code, research the internet, and help me come up with the right strategy for getting the promotions page working in tip top shape. the way the system wants us to fix products is to send us to the product enrichment page, but it really should be taking us to the product detail page in inventory. we already have a button in the detail page linking to the product in enrichment, so its a good work flow this way. we need a promotions page that is fully connected and updates itself when changes are made to inventory in their detail pages and such. this is a strategy round, no code edits please. just tell me what is wrong, and how you plan on fixing it. follow the standing rules. thank you."

### Findings (read-only queries against production, 2026-11-07)

- **The guard checks the CARD, not each SIZE.** `loadGuardMenu()` (promo-guard.ts) builds one row per menu card: price = the card's display price (`menu_items.price_minor_units`, which is the cheapest size on 158 of 193 multi-size cards), cost = `costs.get(cardKey)`, the weighted average of EVERY lot on the card, all sizes mixed. The register (`/api/pos/menu`) and checkout (`order-pricing.ts`) already floor each size at its own lots' cost via `costForLine(costs, card, size)` (R74 S31, 0294). The promotions guard, preview, audit, bad-products queue and simulator never adopted it. This is the same class of bug the registers had.
  - Live menu, all 2,319 visible cards, at 50% off: the card-level check blocks 141 cards; **90 of those are false blocks** (every real size clears its own floor at 50%), and **31 cards pass the card check while one of their sizes would really go under cost** (the clamp saves the register, but the promise is wrong).
  - Example: FDG Chem Trailz, card price $7 (the 1g) against the all-sizes average cost $5.27 (1g $2.25, 3.5g $11.89, 7g $23.10, 14g $44.80). The guard says 50% is illegal; every size is legal at 50%.
  - "Clearance" (published, 50%, 80 products): GG#4 (3.5g $30 / 7g $60 / 1oz $220) and Wedding Cake show "already under the floor" but are legal at 50% on every size; Heladosa and The Soap really have a size that cannot take 50%.
- **The four "no cost" Legit infused prerolls are a broken lot-to-card link, not missing costs.** Menu cards `pos-e00093cb5259` Face Off OG, `pos-ed4d754d2d14` Mimosa, `pos-9e4290e40708` Oil Tanker and `pos-2d5cf2b31ded` Old School Lemons (all 0.7g @ $7, stock 2-37) have **zero lots** under their key. The stock received 2026-11-01 sits on lots keyed by the raw CCRS barcode (`GF41918905566982` Face Off OG, `...984` Mimosa, `...983` Oil Tanker (rejected), `...985` Old School Lemons (rejected)), each with a real cost of $2.26. The inventory detail page reads the lot, so it shows the cost; the promotions guard joins by card key, so it finds nothing. These four are the only visible cards with no cost; 165 lots in total (GF41/GF42/GF43/GF44/01M6 keys) carry a raw barcode key and no `menu_source_variant_id`, 42 of them on no menu card at all.
- **Fix links go to enrichment.** The preview table, the blocker list and `/admin/promotions/bad-products` link product names to `/admin/products/<key>` (enrichment). "Fix price on the lot" exists only for single-size cards with a lot, and it opens the NEWEST lot of the card, not the lot of the size that blocks.
- **Freshness.** The pages are `force-dynamic`, so a reload is current, but nothing on the page says what changed, and saves in inventory do not revalidate `/admin/promotions`.
- **Not the cause:** the 90% clearance cap, the 99% form caps, the never-discount list (empty), Clearance's exclusions (none).

### Decisions derived (strategy; build in the next round, only after the owner approves)

| # | Decision | Source phrase |
|---|---|---|
| D195 | **Promotions become size-true and inventory-linked.** (1) One shared per-size guard row (card + size + its own price + `costForLine` cost + the lot ids behind it) used by publish guard, preview, standing audit, bad-products queue, clearance and simulator, so the back office checks exactly what the register charges. (2) Lots keyed by a raw CCRS barcode are matched to their menu card and size (name + size + brand evidence, owner confirms, guarded write, audited), plus a standing "unlinked stock" worklist so it cannot recur silently. (3) Every product link and fix button in Promotions opens the inventory lot detail page of the exact size at issue (`/admin/inventory/<lotId>`), which already links on to enrichment. (4) The page stays live: inventory price/cost/size/link saves revalidate the promotions pages and the preview shows "checked at". No code in this round. | "we need a promotions page that is fully connected and updates itself" |

## Owner request, 2026-11-06 (recorded verbatim, D196: label printing still wrong)

> "the label maker is still not working right. i have tried all the things. i am uploading screen shots of everything wrong. please try harder to get this right."

Uploads:
- the Chrome print dialog: Greenway Barcode Label, 2x1in, Margins None, Scale Default, and a **tall** preview with the art turned;
- the Rollo web page Media screen (2 × 1″ Barcode Label, offset 0 × 0, Gap);
- the Rollo web page Printing Defaults screen (Orientation "?", 600 dpi, Darkness 53 %, Speed 5, Scaling None);
- the back-office preview ("Cantina - Sorbet - Watermelon -…" cut off next to the QR);
- a photo of the print: sideways across two labels, QR on one and the turned text on the next.

### Findings

- The Rollo printed D191's 1″ × 2″ turned page exactly as sent. With this setup nothing rotates the page, so turning the art made the print run across two labels. Rollo's guidance is a page the same size as the label (support article 29000051200).
- In the 2×1 QR layout, the product name was limited to 2 lines and cut with "…" at 9.5 pt. Fill could not grow it because cutting is not allowed above 100 %.

### Decisions derived

| # | Decision | Source phrase |
|---|---|---|
| D196 | **Labels go out straight at the exact label size; the full name prints.** Orientation Auto now resolves to Straight for every stock. A 2×1 is a 2″ × 1″ page with no transform. Turned ↻/↺ remains as a manual override for drivers that turn pages. Saved per-device calibrations are reset (key v1 → v2). Step 5 tells the owner to set the Rollo web page Printing Defaults Orientation to the upright "A", Media to the label size and Gap. On Windows it gives Rollo's own driver by TCP/IP (51 × 25 mm form, Rotate Normal) as the fallback. The two-labels symptom comes first in the symptom table. The product line may use up to 4 lines when there is room, and Fill never splits a word, so "Cantina - Sorbet - Watermelon - 100mg" prints whole at about 12 pt beside the QR. Pinned by `label-print-core` / `label-layout-core` / `label-studio-core` self-tests and `tests/compliance/d191-label-print.test.ts`, `d177-label-studio.test.ts`. | "please try harder to get this right" |

## Owner request, 2026-11-07 (recorded verbatim, D197: build the D195 promotions fixes, do not merge)

> "thank you. please complete all fixes required to get the promotions page working correctly. use the shared root workspace folder to push work out of the sandbox often, the sandbox is very unstable, so it is very important to keep the work safe. you can store it on github if it is safe to do so without merging yet, just keep the work safe. after you have finished, report back with a summary report of whats been done and what i need to do. i have another agent working, so please complete all work, then wait to merge it to the repo until i say it is safe to do so. follow the standing rules. thank you."

### Decisions derived

| # | Decision | Source phrase |
|---|---|---|
| D197 | **Build all of D195 on one branch, keep it safe, do not merge.** Work lives on branch `fix/promos-d195`, pushed to GitHub often, with `git format-patch` copies in `/workspace/backups`. A PR may be opened but is merged only when the owner says it is safe (another agent is working). The round ends with a summary of what was done and what the owner must do. | "complete all fixes required ... wait to merge it to the repo until i say it is safe to do so" |

### As built (D195 / D197, branch `fix/promos-d195`, not merged)

- **Step 1, size-true.** `src/lib/promotions/size-guard-core.ts` turns each published card into one row per SIZE: the size's own price, and its cost by the register's rule (the `-onboarded` size's lot key, then the lots linked to that size, then the card average). The publish guard, the promotion preview (new Size column), the standing below-cost audit, daily-deal setup, the bad-product queue, clearance (now the tax-inclusive floor per lot size, not raw cost) and the discount simulator (one pick per size) all use it. Exclusions, Never-discount and Hide still act on the whole card (the worst size is shown per card). No migration.
- **Step 2, unlinked stock.** New page **Inventory > Stock on no menu card** (`/admin/inventory/unlinked`, `unlinked-stock-core.ts` + `unlinked-stock-store.ts`). A lot is listed when its key is neither a published card key nor the lot key of a published `-onboarded` size. Each row shows the card it most likely belongs to (same vendor + same product name, or the card name inside the lot name + the same size) and the size. **Link** re-checks everything on the server, then changes only `pos_product_key` with a compare-and-set on the old key (`status` not destroyed/rejected), writes provenance `owner_entered` (0215, no migration), sets the size link (source `owner`), audits `inventory_lot.relinked_to_card`, and revalidates Inventory, Promotions and the public menu. The lot code and CCRS inventory id are never changed. Rejected lots are listed but cannot be linked. A standing warning shows on the Inventory Issues tab and on Promotions (a light exact-key check; null on a failed read). Root cause: a WCIA line with no product SKU is keyed by its barcode (`intake-parser.ts`); receiving now shows that as an info note. Production on 2026-11-07: 5 active lots (Face Off OG, Mimosa, Blue Dream, Raspberry Haze Legit 0.7g; Nano Doozies Watermelon Kiwi) and 8 rejected lots.
- **Step 3, links.** Preview rows, blockers, the audit panel and the bad-product queue open `/admin/inventory/<lotId>` for the exact size (`#after_tax_price` for price problems), else the inventory search for the product.
- **Step 4, freshness.** Ten inventory saves (adjust, status, link, details, website class, price, size, bulk fill, compliance class, restore to sale) call `revalidatePromotionSurfaces()`. The promotion preview and the audit show "Checked at" (Pacific).
- **Tests:** `tests/compliance/d195-promos-size-true.test.ts`; self-tests `size-guard-core` (32) and `unlinked-stock-core` (43) registered; preview 51, queue 55, clearance 27.

## Owner request, 2026-11-06 (recorded verbatim, D198: ATM cash drop strategy round, no code edits)

> "I need your help adding a feature to my iPad registers as well as whatever is needed in the back office to support this feature. I had thought we had a built a way for the employee to drop cash from the register for use in the atm. We have a cash drop button, but nothing in the settings that specifies this as a drop for the atm. Can you find if this has been built somewhere and let me know what we have built so far and what it will take to add an atm cash drop use case to the registers and back office. Please clone the repo, read agents.md, the standing rules, then recon the code to see what you uncover. This is a strategy round only, no code edits. I want to know what we have and what we need to build. Then we can proceed with the enhancements as necessary. Please follow the standing rules. Thank you."

Finding: an ATM drop was never built. Every register drop went to the store safe (`drawer_drops`, 0038); the ATM back office (`src/lib/atm/`) had no link to the registers.

## Owner request, 2026-11-07 (recorded verbatim, D198: build the ATM cash drop, the ATM match, and better iPad returns)

> "thank you. the employees put the money directly into the atm after removing it from their till. anyone can do a refill. the ipad should only accept whole 20 dollar amounts. i want the number of 20s taken from the till to be entered on the register. for the bookkeeping and accounting, we are not ready to use them, but i also want to be ready to use the books when its time. so do minimal amount of work in that regard, i want to pick it back up when its time, but for now, we should be focusing on the sop and proper audit logs of the activity. the atm drops count toward the 2k drop. any register can do an atm drop. the tills run the installed ipad app, not the web version, i can rebuild the app easy peasy. i definitely want the plaid atm bank account connection to be reconciled against the atm drops from the tills. the atm account gets auto synced everyday i think, so it should have no problem finding the atm cash loads that are there already. it should be simple to match them. so there should be a new owner only page for me to see the atm cash loads being matched to the till drops. please go above and beyond for me here, we need a professional enterprise grade solution for this. it is a lot of money and is easy to steal. so matching is essential. i need you to add as much additional value as you can beyond what i am asking for. use your bug brain and make this extremely well executed and built. put on your auditor cap, study the fraud triangle, and build this in the best most advanced way possible. leave no stone unturned, wow me, impress me. after that, please work on making the returns process on the ipad register better. i can not scan a receipt qr code to find the transaction, nor can i enter the receipt overlay to look for the receipt by hand. please fix this for me so its easier to make a return. follow the standing rules. thank you. complete all work before returning back with a summary report of whats been built and what i need to do. ensure the plaid connection is auto syncing, make sure the atm account is getting utilized for the matching system. push and merge work often to keep it safe from the unstable sandbox. keep the work safe. break it up into manageable slices. follow the standing rules. thank you."

### Decisions derived

| # | Decision | Source phrase |
|---|---|---|
| D198 | **A till drop says where the cash went: Safe or ATM.** An ATM drop is entered as the NUMBER of $20 bills; the amount is derived (count x $20), never typed, and the database refuses anything else (0346 CHECK). Any employee, any register. ATM drops count toward the $2,000 drop-due figure and the drawer's expected cash; the deposit and the end-of-day sheet count safe drops only. A drop's money is write-once (0346 trigger). Every ATM drop is audited as `drawer.atm_drop`. | "the ipad should only accept whole 20 dollar amounts. i want the number of 20s taken from the till to be entered on the register" / "the atm drops count toward the 2k drop. any register can do an atm drop" |
| D198a | **Owner-only ATM match page** (`/admin/atm/drops`, `finances.view`): till ATM drops matched to the PAI cash-load report and the Plaid ATM account, with fraud signals and append-only owner sign-off (`atm_drop_reviews`). | "there should be a new owner only page for me to see the atm cash loads being matched to the till drops" / "matching is essential" |
| D198b | **The Plaid ATM account syncs on a schedule** (not only by webhook), so the match always has fresh bank data. | "ensure the plaid connection is auto syncing, make sure the atm account is getting utilized for the matching system" |
| D198c | **Books: minimal.** No journal is posted for ATM drops yet; the ledger census records where they will post when the books go live. SOP and audit logs come first. | "do minimal amount of work in that regard, i want to pick it back up when its time" |
| D198d | **iPad returns: scan the receipt QR to find the sale, and a working manual receipt lookup.** | "i can not scan a receipt qr code to find the transaction, nor can i enter the receipt overlay to look for the receipt by hand" |

## Owner request, 2026-11-07 (recorded verbatim, D198e: $20s out of the deposit bag for the ATM)

> "Thank you. I thought of another thing I need built in the back office regarding the atm. I need a way for the morning employees to exclude 20s from the daily deposit for use in the atm. This should be an option while building the deposit bag, so it can reconcile what was taken out, by who, and then the daily sync will match the money to the cash loaded into the machine. There should be a small current cash in atm card on the deposit bag page that acts like a button, when pressed, it updates the card to show the current amount, so they know how much, if any is needed from that days deposit bag. Please build this for me professionally and of enterprise grade. Same level of scrutiny, thinking about the fraud triangle as this is a highly vulnerable cash handling activity. I have another agent working, so complete all work, get it safely out of the sandbox, but wait to merge it to the report until I tell you it is safe to do so. There is not enough memory in here, so only scope tsc on modified files. Follow the standing rules. Thank you."

### Decisions derived

| # | Decision | Source phrase |
|---|---|---|
| D198e | **$20s can be taken out of the day's deposit for the ATM while the bag is built** (both night forms: assembled and counted). Entered as the NUMBER of $20 bills; the amount is derived. The builder's PIN is the puller; a second employee's PIN is the witness (the owner's ATM witness setting: required / recommended / off). The pull is written in the SAME insert as the bag and is write-once (0347 trigger). The bag must still hold money (a pull can never take the whole deposit). The bag then holds the expected deposit less the pull: the morning blind recount, the end-of-day sheet and the bag log/CSV all use that figure. Every pull and every refused pull is audited (`deposit_bag.atm_pull`, `deposit_bag.atm_pull_refused`). | "a way for the morning employees to exclude 20s from the daily deposit for use in the atm" / "an option while building the deposit bag, so it can reconcile what was taken out, by who" |
| D198f | **The pull is matched like a till ATM drop** on the owner's ATM match page (`/admin/atm/drops`): the daily PAI cash-load sync must show a load of exactly those $20s. | "then the daily sync will match the money to the cash loaded into the machine" |
| D198g | **"Cash in the ATM" card on the deposit bag page is a button.** Pressing it asks PAI's Terminal Status report for the cash now (at most once a minute, every read audited as `atm.live_status_refresh`), shows it with its time, and says how many $20s, if any, bring the ATM to the owner's fill-to level (new setting on `/admin/atm/drops`). | "a small current cash in atm card on the deposit bag page that acts like a button ... so they know how much, if any is needed from that days deposit bag" |
| D198h | **Fraud-triangle controls on the pull:** flags NO_WITNESS, NO_FRESH_READING (no PAI reading in the last 30 minutes), OVER_NEED (more than the fill-to level needs), ATM_ALREADY_FULL, MOST_OF_DEPOSIT (over half the deposit). A written reason is REQUIRED for a stale reading, over-need or a full ATM (warnings, not blocks, D27). The ATM balance seen at the time is stored with the pull. The owner sees repeat pullers (3+ in 90 days, how many alone) on the bag page. | "Same level of scrutiny, thinking about the fraud triangle as this is a highly vulnerable cash handling activity" |

## Owner request, 2026-11-07 (recorded verbatim, D198i: ATM Settings page with a daily fill amount, and a loud ATM top-off banner on Deposit bags)

> "thank you. that looks good. I like that you included in the press to update atm balance an owner set to balance. I want to add that now. it should be a simple settings page in atm page in the lyman drop down menu. from there I should be able to set a daily fill amount so it always starts the day off with the same amount. it should be loud on the deposit bag page that the atm needs x amount to be topped off properly. I have another ai agent working, so please build everything, move it safely off the sandbox, and prepare it to be merged. do not merge until I tell you it is safe to do so. if there is something here that you think would make this better, more enterprise grade, more professional, or if there is something you would do that you think an expert would do. follow the standing rules. thank you."

### Decisions derived

| # | Decision | Source phrase |
|---|---|---|
| D198i | **ATM Settings page** (`/admin/atm/settings`, owner only `finances.view`, Lyman menu → ATM Settings, also linked from the ATM page). It holds the **daily fill amount**: the cash the ATM should start every day with. Whole $20s only, $20 to $100,000; a typo that is not a whole number of $20s is **refused, never rounded** (the message names the nearest amounts either side). Blank clears it. It is the same stored value as the old "fill-to level" (`site_settings` `pos_atm_drop.fillToCents`), so **no migration**; the field is removed from the ATM Drops form so there is one place to set it. | "it should be a simple settings page in atm page in the lyman drop down menu" / "set a daily fill amount so it always starts the day off with the same amount" |
| D198j | **Loud ATM top-off banner on Deposit bags** (above everything else, red with a thick border, `role="alert"`): *"⚠ ATM top-off: The ATM needs $X (N x $20) to start the day at $FILL."* with the working shown (last reading, its age, daily fill amount minus the balance, rounded down to whole $20s). Says when the ATM is full, when there is no reading yet, when the reading is older than 30 minutes, and when the need is more than one load may carry (the owner's bill limit). The same figure drives the Cash in the ATM card and the hint in the bag form. | "it should be loud on the deposit bag page that the atm needs x amount to be topped off properly" |
| D198k | **No double top-off from one reading (expert addition).** $20s already taken for the ATM since the last PAI reading (deposit bag pulls and till ATM drops, last 24 hours) are counted as loaded, on the banner, the card, and in the server's "more than the ATM needs" check. So a second person working from the same old reading is told the ATM no longer needs it, and must write a reason. | owner: "if there is something here that you think would make this better, more enterprise grade" |
| D198l | **Controlled changes (expert addition).** Every change of the daily fill amount is written to the Security Log (`atm.daily_fill_set`, before and after, optional note) and listed on the settings page. A save made from an out-of-date page (someone else changed it meanwhile) is refused, and saving the same amount writes nothing. The page previews exactly what the Deposit bags banner says right now. | owner: "more professional, or if there is something you would do that you think an expert would do" |

## Owner request, 2026-11-07 (recorded verbatim, D199: products with no COA (first numbered D198 on a side branch; D198 was taken by the ATM round on main) + the other Fix later exceptions, strategy only)

> "Thank you, that’s working much better now. Please log back in to supabase for me and query the products that have no COA, there are a ton of them. They had coa data when they came in and were received by Cultivera. But they are not in our back office for some reason. Maybe we can find them in Stephen’s email account. We have a feature that can crawl his account. Will you help me find these COA’s, they will be located in the json file. Our method goes through every email basically, and it takes for ever. I clicked the button probably 200 times and only made it back as far as October 2024. Maybe they are there, maybe not. Please look through the jsons we have, try and locate these products receive date maybe, or help me find a way to search the Google address for these products specifically, or the vendors specifically, so we can then look through every json we have ever received from that one vendor so we can find it that way. We have the coa in the Gmail account, Gmail says they keep all history forever, so the coas are there, we just need a smarter more efficient way to find them. Please login to supabase, find the 500 or so products missing coa, and then query the code so we can build a method to search and find them. Look at all the other fix it later products too, there a few more that need attention. I need your professional opinion on how to proceed with these exceptions. No code edits, just strategy please. Follow the standing rules. Thank you!"

### Findings (production, read-only, 2026-11-07)

- **460 lots with stock have no COA** (Fix later reason `no_coa` = `inventory_lots.lab_result_id is null`, `on_hand_qty > 0`). All 460 are `active`, none are samples, all have cost, category and a menu card. 458 were received 2026-10-01..10-29, and 2 are 2025-06 (FIRETREE, Torus pre-rolls, transfer 419).
- **They are not random: they are the newest 32 Cultivera transfers.** Every one sits on a rebuilt manifest (`kind = cultivera-reconstructed`) of import `a474040b…` (2026-11-01). That import's lots on transfers `<= 1180` have a lab result on 1,506 of 1,508. On transfers `1181..1214` it is 0 of 457. The import kept 452 WCIA transfer files (`pos-raw/rehome/a474040b…/wcia/<id>.json`), the highest is **1180**, and none exists for the 32. Root cause: the Cultivera snapshot that fed the 11-01 import did not contain the vendor WCIA files for the newest transfers (the crawler's `wcia_json` stage is resumable and fetches only transfers in `transfer_details.jsonl`). The attach (`attachWciaLabResults`) only reads the import's own file, so it had nothing to read, and the one backfill run (2026-10-22) predates the import.
- **The Gmail crawl already holds the answer for most of them.** `cultivera_mail_docs` (stephen@, 10,194 emails 2023-10-17..2026-10-22, every quarter covered, plus 2,924 parsed WCIA JSONs, all present in storage under `mail-harvest/…`):
  - 261 lots (21 transfers) have their barcode inside a crawled WCIA JSON (229 only in JSON, 32 in JSON and a PDF manifest). These need **no more Gmail searching**: the JSON is already in storage. Nothing feeds it to lab results, because the attach reads only the Cultivera-import file.
  - 47 lots (5 transfers: 419, 1185 STARLEAF, 1199 DOWNTOWN, 1209/1210 CLARITY) appear only on a PDF manifest (Growflow / CCRS manifest emails). Those senders do not send WCIA JSON, so the COA must come from Cultivera, the vendor or the lab.
  - 152 lots (7 transfers: 1183 ALIS, 1195 EVERGREEN HERBAL, 1209 CLARITY, 1211 ALPHA CRUX, 1212 NALLEY VALLEY, 1213 MOUNTAIN HI, 1214 GREEN RESEARCH) are on no crawled email. 1211..1214 arrived on or after 10-23, **after the crawl's last new-mail pass (cursor saved 2026-10-23)**.
- **The crawl was not the slow part for these.** It walked the whole mailbox newest-to-oldest in about 101 pages (October 2026 back to October 2023). "Only back to October 2024" is the click count, not missing data. The search it uses is broad (`{filename:json filename:pdf … manifest invoice COA …} -in:chats`), so it opens every invoice, marketing email and PDF. Gmail's own search can target one manifest number, one barcode, one vendor domain or `cultivera.com` + date range in a single list call.
- **The other Fix later exceptions** (today):
  - Quarantine 0, no cost 0, category guessed 0, failed lab 0, fixed-at-register audits 0.
  - **No menu product: 45 lots.**
    - 40 are CONSCIOUS CANNABIS (manifest 13035421236990021, received 2026-11-06, Honey Stixx / Honey Tree). They have a COA but are not yet approved in Product Onboarding.
    - 5 are CANNA PROCESSING "GOLD" lots (manifest GF41918900002835-1634964-1) with status `rejected` but 200 units on hand. A rejected lot should not hold sellable stock: either the reject is wrong or the quantity is.
  - **1 open destruction:** O' Geez OG Cart Alaskan Thunder Fuck, 6 units, `pending_quarantine` since 2026-11-02.
  - The 5 D195 unlinked lots (Face Off, Mimosa, Blue Dream, Raspberry Haze, Nano Doozies) are now linked and have lab results.

### Decisions derived (strategy; build only after the owner approves)

| # | Decision | Source phrase |
|---|---|---|
| D199 | **Find COAs by exact key, not by walking the mailbox.** (1) *Use what is already crawled:* a "COA finder" matches every no-COA lot's barcode against the crawled WCIA JSONs in storage (`cultivera_mail_docs.barcodes` → `storage_key`) and links through the existing native path (`parseVendorJson` → `planWciaLabLinks` → `nativeLabRow` → fill-only `linkLotLabResult`): never replaces a certificate, reuses an exact lab id, dry run first, audited. Measured: 261 of 460 lots. (2) *Targeted Gmail search* for the rest: one `messages.list` per manifest number, barcode, vendor sender domain, or `from:cultivera.com after:<transfer_date - 7d> before:<+14d>`, so a lot's own email is found in seconds, then the existing harvester stores and parses just those emails. (3) *Ask Cultivera directly:* a crawler job that fetches the WCIA file only for named transfer ids (1181..1214, 419) through the existing `incoming-load-wcia-json` call, then the existing attach. This is the most certain source, because the transfer data already lists them. (4) *Lots with no JSON anywhere* (Growflow / PDF-only vendors) go on a short per-vendor "request COA" list with the manifest number, barcodes and receive date. (5) The crawl's new-mail pass runs on a schedule, so emails after 10-23 are kept without clicks. (6) The other exceptions: approve the 40 Conscious Cannabis lots in Product Onboarding; decide the 5 rejected-with-stock CANNA PROCESSING lots (owner check); finish or cancel the open O' Geez destruction. No code in this round. | "we just need a smarter more efficient way to find them" |

## Owner request, 2026-11-07 (recorded verbatim, D200: build steps 1 and 2 of D199, COAs straight from Cultivera)

> "Thank you. I still have access to Cultivera, so let’s get them directly from Cultivera, that’s the best way I think. Start with 1 and 2, give me a simple crawl button, my crawler still has the credentials saved so it should be quick and easy. Then a button to attach everything automatically. Follow the standing rules. Thank you."

### Decisions derived

| # | Decision | Source phrase |
|---|---|---|
| D200 | **One "Fetch COAs from Cultivera" button.** The site works out which Cultivera transfers still have stocked lots with no COA (lot on a `cultivera-reconstructed` manifest, `on_hand_qty > 0`, `lab_result_id` null, not destroyed/rejected) and sends only those transfer ids to the crawler. The crawler (saved credentials, existing read-only guard, existing single-flight lock) runs a small new job: log in, read each transfer's detail, and fetch its vendor WCIA file through the existing `incoming-load-wcia-json` call. Nothing in Cultivera is changed. | "let’s get them directly from Cultivera" / "give me a simple crawl button, my crawler still has the credentials saved" |
| D200a | **One "Attach all COAs" button.** It (1) saves every fetched WCIA file under the manifest's own import key (`pos-raw/rehome/<import>/wcia/<transfer>.json`), the same place the import keeps them, and then (2) runs the existing attach (`attachWciaLabResults`) on every manifest that still has no-COA lots, then (3) for lots still missing a COA, matches their barcode against the WCIA JSONs already crawled from Gmail (`cultivera_mail_docs.barcodes`, D199 step 1) and links through the same native path. Fill-only: a lot that already has a certificate is never touched (compare-and-set on `lab_result_id is null`), an exact lab id is reused, a dry run is shown first, and every run is audited. | "Then a button to attach everything automatically" / "Start with 1 and 2" |
| D200b | **Not merged until the owner says so** (another agent is working on main). After the merge, the crawler on Railway must redeploy before the Fetch button works. | Standing rules |

### As built (D200, branch `feat/d200-coa-from-cultivera`)

- **Where:** Inventory > Fix later (`/admin/inventory/fix-later`), new card "COAs from Cultivera" (permission `inventory.manage`). It shows how many stocked lots have no COA and the Cultivera transfers they came in on.
- **Button 1, Fetch COAs from Cultivera.** The site reads the lots with no COA (`on_hand_qty > 0`, `lab_result_id` null, not destroyed) and their rebuilt manifests, and sends only those transfer ids to the crawler's new `POST /cultivera-pos/wcia-runs`. The crawler logs in with its saved Cultivera login and, for each transfer, reads the detail (GET) and fetches the vendor WCIA file (the existing read-only `incoming-load-wcia-json` call). It never writes to Cultivera (the existing guard), runs one crawl at a time (shared lock with the harvest and the loyalty crawl), and is never resumed as a full harvest. The run id is kept in `site_settings` `coa_from_cultivera_run`, audited `inventory.coa_fetch_from_cultivera`. The card refreshes itself while the crawl runs.
- **Button 2, Attach all COAs** (plus **Preview first**, which writes nothing). It (1) saves each fetched file to `pos-raw/rehome/<import>/wcia/<transfer>.json`, the manifest's own import key; (2) runs the existing `attachWciaLabResults` on every rebuilt manifest that still has no-COA lots; (3) for lots still missing, searches the Gmail-crawled WCIA JSONs (`cultivera_mail_docs.barcodes` overlap, `source_format = wcia`, `status = parsed`) and links through the same write path (`applyWciaLinkPlan`, split out of the attach, unchanged behaviour). Fill-only compare-and-set (`lab_result_id is null`, `status <> destroyed`). An exact lab test id already on file is reused. Two different lab results for one barcode are left alone. One audit per click: `inventory.coa_attach_all`. A timeline note goes on each manifest that changed. Safe to repeat. Within a 220 s budget, then "click again".
- **No migration, no new table** (db contract unchanged).
- **Tests:**
  - crawler: `crawler/tests/test_cultivera_pos_wcia_only.py` (171 crawler tests pass);
  - site: `tests/compliance/d200-coa-from-cultivera.test.ts`;
  - self-tests: `coa-from-cultivera-core` (31) registered;
  - 62 related compliance files (1,566 tests) pass.
- **After the merge:** the crawler on Railway must redeploy (automatic on a main merge; otherwise click Redeploy). Until then the Fetch button says so.

## Owner request, 2026-11-07 (recorded verbatim, D201: a targeted Gmail search of Stephen's mailbox for the last COAs)

> "Thank you. They will be in Stephen's Gmail address. Please build me a targeted search for his email address. We already have everything we need to fetch them, we just need a targeted search. Either the COA's will be PDFs, or they will be a url inside the json. Please build this focused search for me. Two buttons if possible, a fetch and attach buttons. Please do your best to get me these last few coas. Let me click a missing coa product and have that be a targeted search maybe for one off products that are stubborn? Go above and beyond for me please, let's get them all. Follow the standing rules. Thank you."

### Findings (production, read-only, before building)

- **459 stocked lots on 32 rebuilt Cultivera transfers still have no COA.** The D200 buttons have not been pressed yet (there is no `coa_from_cultivera_run` setting).
- **Already in the kept Gmail documents (`cultivera_mail_docs`):**
  - 261 lots have their barcode inside a crawled WCIA JSON. D200 "Attach all COAs" (or the D201 Attach) links them from the JSON's own `lab_result_data`, including its `coa` URL.
  - 79 lots appear only on PDF manifests.
- **The PDF COAs are already in storage but were never read as COAs.** GrowFlow vendors (CLARITY 1209/1210, STARLEAF/DELUGE 1185, DOWNTOWN 1199, FIRETREE 419) email `New order INV-…` with three attachments: `Invoice_*.pdf`, `QA_*.pdf` and `CCRS_Manifest_*.pdf`. The `QA_*.pdf` is a "QA Results" COA bundle: one row per product with Lab Sample ID#, Parent ID# and **Child ID# = the lot's own barcode**. The harvest's manifest reader marked these "unreadable" (they are not manifests). The site already has the exact reader for them (`readCoaBundleFromBase64` → `readGrowFlowQaResults`, Fix Phase 3.1a). It was simply never pointed at the harvested emails.
- **No kept email at all** for transfers 1183 ALIS, 1195 EVERGREEN HERBAL, 1211 ALPHA CRUX, 1212 NALLEY VALLEY, 1213 MOUNTAIN HI and 1214 GREEN RESEARCH. 1211–1214 arrived after the crawl's last pass (cursor saved 2026-10-23). A targeted search is the right tool for these.

### Decisions derived

| # | Decision | Source phrase |
|---|---|---|
| D201 | **"Search Gmail for the missing COAs" (Fetch).** For every delivery that still has stocked lots with no COA, the site asks Gmail (`stephen@`, read-only) a handful of exact questions instead of walking the mailbox: (1) the manifest number (in a subject, filename or body); (2) the lots' barcodes, 20 per question; (3) the vendor's name inside the receive-date window (−10/+14 days) on emails with an attachment or a "Transfer Data" link. Every matched email that is not kept yet goes through the EXISTING harvester (the same storage, rows, parsers and Transfer-link fetch; ON CONFLICT DO NOTHING). Matched emails are remembered (site_settings `coa_gmail_search`) so Attach reads them. Bounded per click (40 new emails, 200 s); click again to continue. Audited. | "build me a targeted search for his email address" / "We already have everything we need to fetch them" / "a fetch … button" |
| D201a | **"Attach COAs from Gmail" (+ Preview, which writes nothing).** Two exact sources, fill-only: (1) **the URL inside the JSON**: every kept JSON (WCIA or vendor JSON, attached or fetched from a Transfer link) that carries a missing lot's barcode is parsed with `parseVendorJson`, and the line's own lab data (lab test id, potency, `coa` URL) becomes the lab result through the native path (`planWciaLabLinks` → `applyWciaLinkPlan`); (2) **the PDF COA**: every PDF on an email that names a missing lot (by barcode on any of its documents, by manifest number, or found by the Fetch) is opened, and only a lab certificate or a GrowFlow QA table is read (`readCoaBundleFromBase64`; LlamaParse only when the text layer cannot identify a certificate). A certificate is linked **only when an id printed on it equals the lot's barcode** (never by product name). Two different certificates for one barcode are left alone. A certificate that is already on file (exact lab test id) is reused. The lot's `lab_result_id` is filled only when it is empty (compare-and-set), never on a destroyed lot. The PDF is filed in the private `coa` bucket under its lab result. Audited. | "Either the COA's will be PDFs, or they will be a url inside the json" / "an … attach button" |
| D201b | **Click a missing-COA product → a targeted search for just that one.** Every "No COA" row on Fix later gets a **Search Gmail** button, and every delivery in the new card gets one too. It runs a wider search for that lot or delivery (its barcode anywhere, its manifest number, its vendor ±30 days), keeps the matched emails, then attaches straight away with the same exact, fill-only rules. It reports what it found: the emails it matched (date and subject) and whether the lot now has a COA. | "Let me click a missing coa product and have that be a targeted search maybe for one off products that are stubborn?" |
| D201c | **Above and beyond, within the rules.** The card lists the deliveries still missing COAs (vendor, manifest, receive date, lots). What no email can answer is plainly a vendor request. Nothing is guessed: no name matching, no AI value written. No migration and no new table. | "Go above and beyond for me please, let's get them all" / standing rules |

### As built (D201)

- **Code:**
  - `src/lib/inventory/coa-gmail-search-core.ts` (pure: questions, PDF order, exact-id certificate plan, remembered state, notes);
  - `src/lib/inventory/coa-gmail-search-store.ts` (search / attach / one product / card);
  - `harvestOneEmail` exported from `src/lib/pos/cultivera-mail-harvest-store.ts` (unchanged behaviour);
  - three actions in `src/app/admin/inventory/fix-later/actions.ts`, all behind `inventory.manage`.
- **Page** (Inventory > Fix later):
  - a new card, **"COAs from Stephen's Gmail"**, with these buttons:
    - **Search Gmail for the missing COAs**;
    - **Attach COAs from Gmail**;
    - **Preview first (writes nothing)**;
    - a table of the deliveries still missing COAs, each with its own **Search Gmail** button.
  - Every "No COA" row in "Selling now, fix later" has a **Search Gmail for this COA** button. It runs a wider search for just that product (its own barcode, its manifest, and the vendor ±30 days, plus its first two words), attaches its delivery, and answers in plain words. The answer is either "This product now has its COA" or "ask the vendor".
- **Matching rule:**
  - A PDF certificate links a lot only when the certificate *prints* the lot's barcode. GrowFlow QA "Child ID#" is the barcode.
  - An id must look like an id: 8 or more characters, no spaces, at least one digit, so a product name never matches.
  - Two different certificates for one barcode means the lot is left alone.
  - The lab result uses the certificate's own lab id. An existing one is reused.
  - Fill-only: only `lab_result_id`/`updated_by` change, and only where the lot has none and is not destroyed.
  - The PDF is filed in the private `coa` bucket on the new lab result.
- **No migration, no new table.** The remembered search is the site_settings key `coa_gmail_search`.
- **Tests:**
  - `tests/compliance/d201-coa-gmail-search.test.ts` (8);
  - self-test `coa-gmail-search-core` (44, floor 40);
  - D200 wiring count updated (5 `inventory.manage` actions).
- **Click order for the owner:**
  1. "Attach all COAs" in the Cultivera card (links the 261 lots already in kept vendor JSON).
  2. "Search Gmail for the missing COAs" (repeat until it says done).
  3. "Preview first", then "Attach COAs from Gmail".
  4. For anything left, the per-product "Search Gmail for this COA".

---

## D202 — Cultivera COA fetch found "0 of 0 vendor files" (2026-11-07)

> "thank you. I tried the new fetch button on the fit it later page from the inventory page. it works for a few seconds then comes back saying it found nothing. this is the message on the page after pressing the button, "Last crawl 20261107T063901Z-dd3e6ec8: done, 0 of 0 vendor files". please log in to supabase and query the database to see what went wrong so you can fix it properly. I will wait to try the gmail fetch feature until cultivera has been scraped. also, side note, we need to build a button in the fix it later page that rereads all coa's for all products where it failed, or only did a partial read. there are still some coa's that the parser does not like. I will give you an example. we need all coa's regardless if we like them or not to be read AND trusted. we have never, and will never accept illegal products. every coa we have is legitimate and should be treated as such, no exceptions. so I want to have a button that will reread all of them. it should run on the server in the background, I will push the button before bed and hopefully when I wake up it will be finished reading all of them and accepting them regardless of how it feels about them. this is the message in the inventory detail page of one of the problem coas, not the only one, just one of many probably. so hyper focus on all of them and not just this one. after pressing the read coa button in the detail page, "Lab certificate (read by the system) Re-read lab certificate The lab certificate could not be read - the reasons are below. Set the facts by hand if the lab cannot be reached. Could not be read - COA PDF not read: This certificate layout is not one the reader knows yet - its facts were not read. Enter them by hand or send it to the developer.. Read Nov 6, 2026, 11:12 PM from LlamaParse." please fix the cultivera fetch first then stop and report back. tell me what was wrong and what you fixed. I will try it, then let you know to proceed with the other coa issues. follow the standing rules. thank you."

Follow-up: "this is the report. please continue. follow the standing rules. thank you." (run report `cultivera-run-20261107T063901Z-dd3e6ec8-report.txt`).

### What was wrong

The crawl worked: 32 of 32 transfer details (manifests 419 and 1181–1214) fetched, 0 errors. But **none of the 32 transfers carries a vendor WCIA file (`JsonFile`) in Cultivera**, so the only source the crawl looked at was empty ("0 of 0"). The COAs are not on the transfer; Cultivera keeps them **on each batch** (`inventory-batch/{BatchId}` → `HasCoaDocument`, `ImagePath` = the COA PDF).

### Decisions derived

| # | Decision | Source phrase |
|---|---|---|
| D202 | **The COA crawl also reads Cultivera's batch COA documents.** Two new read-only crawl stages: `transfer_lots` (the live inventory lots on the target transfers, barcode → BatchId) and `batch_coas` (each batch's detail: COA document link, lab, testing date). A batch that fails is recorded and the crawl continues (partial, not failed). | "please … see what went wrong so you can fix it properly" |
| D202a | **Attach links lots to their batch COA, exact and fill-only.** A lot is linked only when Cultivera has the **same barcode on the same transfer** and the batch has a COA document (https, no credentials). Two different documents for one barcode → left alone. One lab result per COA link (`source = cultivera-batch-coa`, an existing one with the same link is reused); no potency is invented. `lab_result_id` is filled only when empty and the lot is not destroyed. The PDF is downloaded and filed in the private `coa` bucket (bounded per click; click again for the rest). | standing rules |
| D202b | **An honest status line.** The page now says what the crawl actually found, e.g. "Cultivera has no vendor transfer file on these 32 transfers", "X of Y batches have a COA document in Cultivera", or "this crawl is from before the batch COA step: click Fetch again". | "comes back saying it found nothing" |
| D202c | **The "Re-read all COAs, trust all" background button is NOT in this change** — the owner asked to stop and report first. | "please fix the cultivera fetch first then stop and report back" |

### As built (D202)

- **Crawler:** `crawler/app/cultivera_pos.py` — stages `transfer_lots` and `batch_coas` in the WCIA-only crawl; `transfer_lots.json` + `batches.jsonl` in the run; `_fetch_each(tolerate=True)` for batches. Tests in `crawler/tests/test_cultivera_pos_wcia_only.py` (crawler suite 656 passed).
- **Site:**
  - `src/lib/inventory/coa-batch-cultivera-core.ts` (pure: COA link check, plan, status line; self-test 25);
  - `loadBatchCoaRecords` in `src/lib/pos/cultivera-fetch-client.ts` (manifest-verified);
  - `applyBatchCoaPlan` + step 4 in `src/lib/inventory/coa-from-cultivera-store.ts`;
  - `downloadCoaPdf` exported from `coa-archive-backfill.ts`;
  - Fix later page: new status line and help text.
- **No migration, no new table.**
- **Tests:** `tests/compliance/d202-cultivera-batch-coas.test.ts` (7); D200 mock updated.
- **Click order for the owner:** after the crawler redeploys, click **Fetch COAs from Cultivera**, wait for "done", optionally **Preview**, then **Attach all COAs** (click again if it says PDFs are left to file).

---

## D203 — The last 4 manifests: a deep Gmail dig (2026-11-07)

> "thank you. I was able to get all but 4 manifests. they are in stephens email. log back in to supabase, locate the 4, then really deep dive and dig deep to find these last four. either they go way back, or there is something tricky about them. they exist, they have to, have them on the shelf, which means they came via a json. its the only way product gets entered into a pos system. and they are sent via email. we have them in there somewhere. please do one more deep dig to retrieve them. tune the email fetcher to find them please. follow the standing rules. thank you."

### What was wrong

Supabase showed 4 deliveries with lots on the shelf and no COA link. All 4 manifests were reconstructed from Cultivera, so no vendor JSON was ever kept for them:

1. **ALIS GROUP** (lic 415700), manifest 21055126467944359, 2026-10-02 — brands Kool Faid Nitro and Fetti Prerolls. No vendor email was ever kept.
2. **EVERGREEN HERBAL** (lic 78256), M07825651675, 2026-10-12 — brands 420 Brand, BLAZE, MAJOR and REIMAGINE. Only the "scheduled for delivery" email (no documents) and the LCB PDF were kept. Earlier Evergreen JSONs came in "Updated JSON Enclosed" emails as a CCRS CSV, or from a rep's address.
3. **MOUNTAIN HI** (lic 412446), GF41244600011042, 2026-10-23 — SMC brand, LCB id 1694337. Earlier JSONs came as a **link** from a rep's personal Gmail (bnetsov83@gmail.com, subject "Seattle Marijuana Co order Json link/delivery").
4. **GREEN RESEARCH NETWORK** (Hash Mill, lic 429047), GF42904700003637, 2026-10-28 — brands Frostco and Red Mane, LCB id 1695525.

The Gmail search (D201) missed these for seven reasons:

- It searched by the vendor's legal name, not by brand words.
- It never searched for the reps' personal Gmail addresses.
- It never reopened an email it had already kept, even when the JSON came later in a reply in the same thread.
- It skipped .zip, .txt and octet-stream attachments.
- It did not follow links unless they pointed to the vendor's own host (Drive and Dropbox links were missed).
- It did not search Spam or Trash.
- It did not look for a JSON pasted into the email body.

### Decisions derived

| # | Decision | Source phrase |
|---|---|---|
| D203 | **A deep Gmail dig for the deliveries that still have no COA.** It searches `in:anywhere -in:chats` (including Spam and Trash) by manifest number in every form (as written, without its letter prefix, without leading zeros), LCB id, lot barcodes, vendor license, vendor name, **brand words**, earlier **senders**, and "has a JSON attachment within a few days of the delivery". The date window is wider: 45 days before to 21 days after the delivery. | "really deep dive and dig deep … tune the email fetcher to find them" |
| D203a | **Rep personal senders.** For each vendor it learns the senders who sent this vendor's earlier JSONs (by mapping earlier manifests' barcodes to kept emails) and searches for their emails. Platform senders such as Cultivera and LeafLink are only searched together with the product names. | "something tricky about them" |
| D203b | **Re-read every matching email and its whole thread** (up to 8 emails per thread), including emails the first harvest already kept. The dig opens attachments the first harvest skipped: .zip (unpacked), .txt and octet-stream (the bytes are checked to see if they are JSON). It also reads a JSON pasted into the email body and follows every public link (Drive and Dropbox links are rewritten to their download form). Private, IP-address and password links are never opened. New documents are stored at doc_index 100 and up, using the existing table and constraints. | "they came via a json … sent via email. we have them in there somewhere" |
| D203c | **Bounded and resumable.** At most 60 emails per click, with a 140 s search budget and a 110 s attach budget. A memory (`coa_gmail_deep`) records the emails already dug, so a second click does not reopen them; click again until it says finished. | standing rules |
| D203d | **Lot links stay fill-only.** The attach step is the existing D201 Gmail attach: it fills `lab_result_id` only when it is empty and the lot is not destroyed. Audit row: `inventory.coa_gmail_deep_dig`. | standing rules |
| D203e | **An honest result per delivery.** "All N lots now have their COA", "transfer JSON found but it has no lab data", or "nothing in stephen@'s mailbox mentions this delivery — it was not sent to this mailbox; ask the vendor to resend the transfer JSON". | "they exist, they have to" |

### As built (D203)

- **Pure core:** `src/lib/inventory/coa-gmail-deep-core.ts` — queries, sender rules, attachment and link plans, deep memory, notes (self-test 47 assertions, floor 45, registered in `run-pure-selftests.ts`).
- **Store:** `src/lib/inventory/coa-gmail-deep-store.ts` — `deepTargets`, `digOneEmail`, `deepDigGmail`, and a small zip reader (`unzipEntries`, built on node:zlib).
- **Gmail client:** `getThreadMessageIds` was added to `src/lib/compliance/ccrs-mail-fetch.ts`. D201 helpers are now exported from `coa-gmail-search-store.ts`.
- **Fix later page:** a new button **Deep dig (the last deliveries)** and a per-delivery **Deep dig** button next to "Search Gmail". Server action `deepDigGmailAction` (requires `inventory.manage`).
- **No migration, no new table.**
- **Tests:** `tests/compliance/d203-gmail-deep-dig.test.ts` (6).
- **Click order for the owner:**
  1. On Fix later, click **Deep dig (the last deliveries)**. Click again until it says finished, or use **Deep dig** on a single delivery.
  2. Optionally, click **Attach COAs from Gmail** afterwards.
  3. If a delivery still says "not sent to this mailbox", the JSON never reached stephen@. Ask that vendor to resend it.

## D204 — Blind counts that do not line up, and online orders completed from the back office (2026-11-07, read-only round)

> "Thank you. I'll give that a try. Please log back in to supabase, my employees are telling me they think there is something wrong with the blind counts. They are certain they are counting and entering in the correct amounts. But the tills still aren't lining up. Please look at them and the sales associated with that till so you can find any bugs or irregularities or mishaps. Query everything important. Recon the code for issues. This is a read only round, no code edits. I want to know what's going on first and what we should do to fix it. Follow the standing rules. Thank you."

> "Sorry to stop you. What you just said may be a cause to look into deeper. I've noticed that if a sale is marked completed from the back office and not the register, the system treats them as a sale even if the customer didn't come in and buy the product. Are there online orders that were completed via the back office and not the register? Please look at this too. Please continue. Follow the standing rules. Thank you."

### Findings (production, read-only, 2026-11-07)

- **The system side is clean.**
  - 26 drawer sessions (11-01 to 11-07) and 74 counts were checked; every stored count total equals its denomination breakdown.
  - All 947 sale events carry the right drawer, register and time. Tender minus change equals the total on every sale, and there are no duplicate sales.
  - Every completed order has its processed sale, and vice versa.
- **The differences come from counting.** Examples:
  - A closer left out 55 $1 bills (R1 11-04 AM).
  - Closers entered no coins on R2 and R1 on 11-06 AM.
  - A $50 and a $100 were swapped (R2 11-04 PM).
  - A $0.00 close was followed by a $2,678.10 second count (R2 11-01 PM).
  - $20s went to the ATM before the register could record an ATM drop (R2 11-01 AM, −$1,853; the ATM drop screen went live 11-07, D198).
  - A refused $93.50 sale was "resolved" but never re-rung (R1 11-02 AM, +$94.35).
- **13 of the 24 closer/second-count pairs disagree, and only 7 of 24 closed drawers are reconciled.**
- **All 12 reconciles posted their ledger entry as `failed` / `GL_AUTOPOST_NO_TEMPLATE`.** The drawer itself is reconciled; only the books entry is missing (the books are deferred, D128).
- **Back-office completions since go-live: 0.** Every completion since 11-01 came from a register sync.
  - The weakness is real, though. "Mark Completed" was still open on Greenway (website) orders. It posts the sale, takes the stock and gives loyalty points with no payment and no drawer. Leafly orders were already locked.

### Decisions derived

| # | Decision | Source phrase |
|---|---|---|
| D204 | **A Greenway online order is completed at the register, where it is paid.** "Mark Completed" in the back office is locked for Greenway orders. An owner/manager override needs a written reason, is audited, and the page warns that it records a sale with no payment and no drawer. | "if a sale is marked completed from the back office and not the register, the system treats them as a sale even if the customer didn't come in and buy the product" |
| D204a | **The iPad close catches the counting mistakes we saw.** A whole denomination group left empty (no coins at all, no $1 bills) or a total far below what the register expects asks the closer to look again and confirm before the count is saved. The count stays blind: the expected figure is never shown. | "They are certain they are counting and entering in the correct amounts. But the tills still aren't lining up." |
| D204b | **Reconcile shows the two counts row by row** (each denomination, closer vs second), so the manager sees exactly where they differ. When they differ by more than $5, the second count is the suggested basis. | "find any bugs or irregularities or mishaps" |
| D204c | **A refused sale is resolved only by a re-ring or a written reason**, so money taken for a refused sale is never left unexplained in a drawer. | "Recon the code for issues" |
| D204d | **Drawer reconciles stop failing the books entry** (`GL_AUTOPOST_NO_TEMPLATE`): the posting is recorded as *deferred* (books not live, D128) rather than *failed*, so the error list stays meaningful. | "what we should do to fix it" |
| D204e | **Every $20 taken from a till is entered on the register as a drop** (Safe or ATM, D198). This is SOP and training, not code. | "the tills still aren't lining up" |

## D205 — Returns must follow the back-office policy, plus a no-receipt courtesy return for loyalty members (2026-11-07)

> "thank you. something in that work broke the returns system. the register went back to an old method for completing returns, loyalty members only. but we built a returns policy page in register activity so I could set who and what can be refunded. the registers are requiring the customer be a member and bought using a member account. the registers needs to respect the returns policy set in the back office. ive decided I want to add to the policy the ability to select if I want to allow returns without a receipt, but they must be a loyalty member. so we can look up the customer and see their recent purchases and then select the one they are there to return. they must also have the packaging with them and the product being returned needs to be scanned so it can be matched to the one sold. this is a courtesy for those that do not have a receipt. the register needs the ability for us to look up a customer by name or phone number. follow the standing rules. thank you."

> "thank you. I am not sure if the screen is working right, I need to test it more. here is a screen shot of what the screen looks like after scanning the receipt for the return. the return needs to still be within the return window. this new setting should live in the already made returns policy page. I want you to also complete all work related to what we were working on before this work. there was several things if I remember correctly. online order work, and a few prompts before that we had more on the docket, but I forget what it is. please look back at all unfinished work, make a plan, then start working on all of it. break it up into manageable slices. push and merge often to protect the work from the unstable sandbox. keep the work safe. when you are finished, return back with a summary report of what was done and what I need to do. follow the standing rules. thank you."

Upload: a photo of the iPad Return window after scanning receipt B96C3F27 (order GWY-CPAF6D). It shows "Store policy: Anyone, original receipt … within 7 days", the "Not returnable" list, the line "Not a loyalty member · 7 days left", and three items, each "1 of 1 returnable".

### Findings (production, read-only, 2026-11-07)

- **The saved policy is "Anyone" (`loyaltyRequired = false`), and the register follows it.** The screenshot proves this: a non-member's sale was found and offered for return. Both iPads run the current build (fingerprint `4010d5aec4e8` = main). D198d (PR #1710) did not touch the policy or loyalty checks.
- **The "members only" belief comes from the printed receipt.** The custom receipt text (`pos_receipt_config.returnPolicyText`) says *"You must bring this receipt and your loyalty account used for the sale"*. The register's own wording, "Not a loyalty member", reads like a refusal, when it is only a description of the sale.
- **The screenshot is correct.** All three lines on GWY-CPAF6D are recorded as `cartridge` (candy fumez 1g, Sour Diesel 1g, Trainwreck 1 mL vapes), and cartridges are not on the not-returnable list. Only 2 of 2,072 order lines in the last 10 days have no product type. Today a line with no type would be offered for return, so that gap is closed (D205).

### Decisions derived

| # | Decision | Source phrase |
|---|---|---|
| D205 | **The register follows the back-office return policy, and only that policy.** Who may return (anyone, or loyalty members only), the window, and the product types are read from `/admin/registers/return-policy`. When the owner has marked any product type as not returnable, a line whose product type is unknown is **not** returnable (fail closed): it says "product type unknown, ask a manager", instead of being offered. | "the registers needs to respect the returns policy set in the back office" |
| D205a | **New policy setting on the same page: "Allow returns without a receipt (loyalty members only)".** It is off by default. | "add to the policy the ability to select if I want to allow returns without a receipt, but they must be a loyalty member" / "this new setting should live in the already made returns policy page" |
| D205b | **No-receipt return on the register.** The cashier looks up the customer by name or phone number. The register lists that member's sales still inside the return window, and the cashier picks the sale being returned. Only sales recorded on the member's loyalty account are listed. | "so we can look up the customer and see their recent purchases and then select the one they are there to return" / "the register needs the ability for us to look up a customer by name or phone number" |
| D205c | **Packaging is required and the product is scanned.** The cashier confirms the original packaging is present, then scans the product. The scan must match the line being returned (its barcode, lot or product); a mismatch is refused. | "they must also have the packaging with them and the product being returned needs to be scanned so it can be matched to the one sold" |
| D205d | **The return window always applies**, receipt or not. | "the return needs to still be within the return window" |
| D205e | **Same controls as a receipt return.** The manager/lead PIN, the refund at the price paid, the tie to the open drawer, the product-type rules and the audit all apply. The return is tagged *no receipt* in the audit so the owner can review these courtesy returns. | "this is a courtesy for those that do not have a receipt" |
| D205f | **Plain wording.** "Not a loyalty member" becomes "Walk-in sale (no loyalty account)". The printed policy summary follows the saved policy, including the no-receipt option. The owner's custom receipt text is never overwritten; the owner is told it still says "members only". | "the register went back to an old method for completing returns, loyalty members only" |

### As built (D205)

- **Policy page** (Register Activity → Return policy) has a new switch, "Allow returns without a receipt (loyalty members only)" (`pos_return_policy.noReceiptMembers`). It is off by default. The return window and the non-returnable product types apply to every return, with or without a receipt.
- **Product types:** a sale line with no product type on record is refused when any type is excluded (fail closed), with the message "Ask a manager". When no type is excluded, every line is returnable. The policy page lists the product types so the owner can check them.
- **iPad Returns screen:** when the switch is on, a "No receipt? Loyalty member lookup" panel appears.
  - The cashier searches by name or phone and picks the member.
  - The screen lists that member's completed sales that are still inside the window, newest first.
  - The cashier picks the sale, then the item.
  - The package in hand must be scanned. The scan must match that line's lot barcode, CCRS inventory id, or the lot key the register sold. "Process" stays locked until the scan matches.
- **Server checks:** the server re-checks everything when the return is processed: the switch, member ownership (`orders.customer_id`), the window, packaging with a legible lot ID, the manager/lead PIN, and the scan. No-receipt returns are never queued offline.
- **Audit:** `customer_return.counter` now records `no_receipt`, `member_customer_id`, `order_id` and `scanned_code`. The CCRS adjustment note is unchanged.
- **Wording:** sales with no member now read "Walk-in sale (no loyalty account)" instead of "Not a loyalty member". The owner's custom receipt return text was **not** changed and still says loyalty is required. The owner should edit it in Receipt settings.
- **Code:** `src/lib/pos/no-receipt-return-core.ts` (pure, 22 self-tests) and `src/lib/pos/returns-store.ts` (`listMemberSalesForReturn`, `lookupSaleForMember`, `verifyReturnScan`). Route modes are in `src/app/api/pos/returns/route.ts`. Test: `tests/compliance/d205-returns-no-receipt.test.ts`.
- **iPad rebuild needed:** the register screen changes ship in the iPad app bundle.
### As built (D204 — back-office completion lock)

- The order page no longer shows "Mark Completed" when the next step is completed. It says "Complete this order at the register (Pickups), where the customer pays."
- An owner, admin or manager sees "Complete outside the register" with a required written reason (5+ characters). A warning explains that this records a sale with no payment and no drawer.
- The server enforces the same rule in `setOrderStatusAction`, before the compliance gate, so a stale tab or hand-built form cannot bypass it.
  - A refused attempt is audited as `order.transition_blocked` (`complete_at_register`).
  - An allowed one is audited as `order.completed_off_register` with the reason.
- Register sync completions (`sync-store.ts`) are untouched.
- Core: `src/lib/orders/backoffice-complete-core.ts` (15 self-tests). Test: `tests/compliance/d204-lock-backoffice-complete.test.ts`.

### As built (D204a–d — till close checks)

- **D204a, iPad close "look again".**
  - When a non-zero close has no coins, or no $1 bills, a yellow box asks the closer to look again. They must tick "I counted again and the count above is right" before saving.
  - The server also checks the count against what the register expects. If the count is $40.00 or more below, it answers "count again" without any figure, and the same tick box appears. The count stays blind; nothing about the expected cash is ever shown.
  - Audit: `drawer.close_recheck_asked`; the close itself records `recountAfterLowCount` / `recountConfirmed`.
  - A failed figure read never blocks a close.
  - Core: `src/lib/registers/close-count-check-core.ts`. The iPad needs the new build.
- **D204b, reconcile row by row.** After the second count is saved, a manager's reconcile card lists every denomination where the closer's and the second counter's tables differ, with the money difference. When the counts are more than $5 apart, "Use the second count" is pre-selected and marked as suggested. The manager can still choose otherwise and must say why.
- **D204c, refused sales.** On Register exceptions, a refused **sale** can no longer be closed with just a note. The manager picks one of:
  - "It was rung again" with the new receipt number. The server checks that a recorded sale with that number exists on the same register, after the refused one, within 2 days.
  - "No sale happened" with a written reason of at least 15 characters.
  Other exception types keep the plain note. The audit records `resolve_kind` and the re-rung sale.
- **D204d, ledger.** Reconcile no longer reports `failed` for `GL_AUTOPOST_NO_TEMPLATE` (or an inactive, unapproved or not-yet-effective template). It is reported and audited as `deferred` ("Ledger entry deferred: the drawer is reconciled…"). Real ledger rejections still show as failed.
- **D204e** (every $20 taken from a till is entered as a drop) is SOP and training. No code.
- Test: `tests/compliance/d204a-till-close-checks.test.ts`.
## D206 — "Re-read all COAs and trust all", the overnight button (2026-11-08)

Carried over from D202 (D202c parked it), verbatim:

> "we need all coa's regardless if we like them or not to be read AND trusted. we have never, and will never accept illegal products. every coa we have is legitimate and should be treated as such, no exceptions ... it should run on the server in the background, I will push the button before bed and hopefully when I wake up it will be finished reading all of them and accepting them regardless of how it feels about them."

Picked up again by: "I want you to also complete all work related to what we were working on before this work ... please look back at all unfinished work, make a plan, then start working on all of it."

### Findings (production, read-only, 2026-11-08)

`lab_results.coa_extract_status`: ok 1249, never read 300, failed 263, partial 401. The biggest single reason was "layout not known" (299: files.cultivera.com, GrowFlow blob, lab S3 files, OpenTHC, Treeline). Then partial PDF reads (146), Confidence identity checks (~99), no COA link at all (51), and drive.google.com links (21, not an allowed host). The owner's example `GF41918900060579.pdf` is a GrowFlow "QA Results" bundle that lists several products; the old reader refused it.

### Decisions derived

| # | Decision | Source phrase |
|---|---|---|
| D206 | **Any-layout reader.** When the known readers fail, a loose reader takes "<cannabinoid> <value>" rows from any lab (nd/<LOQ = not detected, NT skipped, % and mg/g). For a GrowFlow QA bundle it reads **only this product's row**, found by its own GF ids (lab sample / parent / child = the lot code), and never another product's numbers. | "regardless if we like them or not to be read" |
| D206a | **Trust policy.** If there is any document (WCIA JSON or PDF), the status becomes **ok**. Checks that did not pass are kept as notes ("Accepted (owner trusts every COA): ...") and the original verdict is stored in `trusted` (policy, at, originalStatus, originalSummary, reader, overriddenChecks). Nothing is invented: if there is no document at all, the row stays as it is. A link that has died keeps its earlier read, trusted. | "AND trusted ... every coa we have is legitimate ... no exceptions" |
| D206b | **Runs on the server overnight.** The button only writes a run (`site_settings.coa_trust_all_run`). A new cron, `/api/cron/coa-trust-all`, runs every 5 minutes at :01 and works for about 280 s per tick. It takes a lease by compare-and-set and saves a cursor after every batch, so it survives killed ticks and doubled ticks. Stop works at any time. An idle tick is one read and writes nothing. | "it should run on the server in the background ... before bed ... when I wake up it will be finished" |
| D206c | **The lot page's "Re-read lab certificate" button trusts too**, so a single product can be fixed the same way. | consistency |

### As built (D206)

- `src/lib/inventory/coa-trust-all-core.ts` (pure, 38 self-tests, registered): `readLooseRows`, `readQaRowById`, `readAnyLayout`, `bestAnyLayout`, `trustExtract`, `chooseTrusted`, `trustMarkOf`, plus the run state (`newTrustRun`, `parseTrustRun`, `leaseVerdict`, `needsTrustRead`, `addOutcome`, `trustRunLine`).
- `src/lib/inventory/coa-extract.ts`: `readCoaForLab(..., { trust })`, `runForLabs(..., { trust })` (lot-code hints from `inventory_lots`, error-checked, ≤900 rows), the new export `trustReadLabs`; `extractCoaForLot` now trusts.
- `src/lib/inventory/coa-trust-all-store.ts`: `readTrustPanel`, `startTrustAll` (refuses while running, counts the target, audits `coa.trust_all_started`), `stopTrustAll` (`coa.trust_all_stopped`), `tickTrustAll` (pages of 200 by id, batches of 8, CAS on `value_json->>leaseToken`, `coa.trust_all_done`).
- `src/app/api/cron/coa-trust-all/route.ts` (fail-closed CRON_SECRET preamble, maxDuration 300). `vercel.json` now has 21 crons; the pinned counts and the L-34 cadence table are updated.
- Fix later page: a new card, **"Re-read every COA and trust it"**, with a Stop button, a live progress line (auto-refresh while running) and recent errors. Actions `startTrustAllAction` / `stopTrustAllAction` (inventory.manage).
- Tests: `tests/compliance/d206-coa-trust-all.test.ts` (14: core, the owner's example, dead-link keep, start/idle/lease/stop-race/out-of-time/reader-throws against the in-memory PostgREST, actions, wiring). The fake PostgREST now answers HEAD `count=exact`.
- What it cannot fix: the 51 lab results with no COA link or file, and links the server cannot download (e.g. drive.google.com, unless the host is added). Those are counted as "no readable document" on the progress line and still need Fetch / Gmail.

## D207 — CANNA prices, CONSCIOUS lots, Google Drive, the last three manifests (2026-11-08)

Verbatim:

> "Thank you. For the canna processing lots, I have fixed all that I can, but it won't let me add/ change the price. And I can't find them in onboarding like it tells me. Please do what you can to let me add/ adjust the price so I can finish fixing them. Please remind me what the 40 conscious cannabis lots are. Do you know when they were received? By us or Cultivera? If they were received today, they may just still be being onboarded, but I can't remember what this was. It might also be an invoice untested with that got stuck after doing the factory reset. If it's dated July of this year, it needs to be removed. The open destruction is a test as well for the CCRS upload. I will finish destroying it. Please unlock Google Drive. The deep search isn't finding the last three. I don't understand. Plus another thing I don't understand is on the fix it later page, under the deep search, it has a dropdown carrot that I can open to see the three manifests. Under this is a table with like 40 or 70 lots that say they don't have a coa, but their manifests listed in the table are not one of the three manifests from the above list. Please look into this for me. Then build everything to help me unlock these last three manifests and the one off lots that need coas. Follow the standing rules. Thank you!"

### Findings (production, read-only, 2026-11-08)

- **CANNA PROCESSING** (GF41918900002835-1634964-1, transfer 2026-06-08): the delivery was refused at the dock, so finalize never made onboarding rows. The owner put the 12 lots back to active ("rejected by accident"). 7 of them already had a $7.00 0.7g card (their price box works). **5 have no menu card and no onboarding row**: GF41918905566981 Cherry OG .7g, …988 Banana Cake 1g, …989 Cherry Blossom OG 1g, …990 Drunken Hashplant 1g, …991 Godfather OG 1g. The lot page told him to use onboarding, but there was nothing there.
- **CONSCIOUS CANNABIS**: the 46-lot delivery 13035421236990021 (WCIA, transfer 2026-11-05) was received **by us** on 2026-11-07 (00:25 UTC). All 46 lots are onboarded now. The **July** delivery 13034384509368288 (transfer 2026-07-07, received 2026-07-08, 7 lots) still has **5 lots with 21 units on hand and 2 lots sold out** (real sales). It was **not removed**: the owner is asked first (standing rule 3).
- **Google Drive**: 12 lab results have `drive.google.com/file/d/<id>/view?usp=drivesdk` COA links and were refused as "not a known lab host". From the server, the direct download (`uc?export=download&id=`) answers with one 303 to `drive.usercontent.google.com` and returns the real PDF.
- **Open destruction**: a CCRS upload test. The owner will finish it, so nothing was built.

### Decisions derived

| # | Decision | Source phrase |
|---|---|---|
| D207 | **"Send to Product Onboarding" on the lot page.** A live lot (active/quarantine, not a sample, with a key and a delivery) whose product is on no menu card and has no onboarding row gets a button. It seeds **exactly that lot's** draft through the same finalize seeder (suggested price, 2x floor, identity). If a draft is already waiting, the page links straight to it; if it was approved but not yet published, it links to Publish. A lot that is still refused is never sent. Audited as `inventory_lot.sent_to_onboarding`. | "it won't let me add/ change the price. And I can't find them in onboarding like it tells me" |
| D207a | **Google Drive links are read.** A Drive or Docs **file** share link becomes its direct download, and Google's redirect to drive.usercontent.google.com is followed. The bytes must still be a real PDF. Folder and Doc-editor links are refused with a plain reason. Drive hosts get the public-address DNS check. | "Please unlock Google Drive" |
| D207b | **The July CONSCIOUS delivery is not removed without the owner's yes**, because it holds stock and has sales. | "If it's dated July of this year, it needs to be removed" + standing rule 3 |

### As built (D207, D207a)

- `src/lib/inventory/lot-onboard-core.ts` (pure, 19 self-tests): `lotOnboardVerdict`, `onboardBanner`.
- `seedDraftsForManifest(..., { lotIds })` narrows the lot read to the given lots.
- `listDraftsForKey` in lot-link-store.
- `sendLotToOnboardingAction` in inventory/actions.ts: re-checks the verdict, seeds, reads `firstError`, audits.
- The lot page shows the button, link or reason where the old "Onboarding is not required" sentence was.
- `coa-extract-core`: `FILE_SHARE_COA_HOSTS` and `driveDirectUrl`. `safeCoaUrl` converts Drive links, and `nextRedirectHop` follows Google's 303. 9 new self-tests (floor 141).
- Test: `tests/compliance/d207-lot-onboard.test.ts`.
- To re-read the 12 Drive COAs, press "Re-read every COA and trust it" once more. The job reads every row that is not ok.

### D207c/d/e — the last three manifests, one-off lots, the Fix-later table (2026-11-08)

Same request (verbatim above): "The deep search isn't finding the last three ... on the fix it later page ... a table with like 40 or 70 lots that say they don't have a coa, but their manifests listed in the table are not one of the three manifests ... Then build everything to help me unlock these last three manifests and the one off lots that need coas."

**Findings (production, read-only):**
- 2,387 lots have stock. Only **35 have no COA**, all on the three deliveries: GREEN RESEARCH GF42904700003637 (15), EVERGREEN HERBAL M07825651675 (14), ALIS GROUP 21055126467944359 (6). No lot outside those three is missing a COA.
- **The deep dig starved.** Deliveries are ordered by "never dug first, then most lots", but a delivery was only marked as dug when the click finished it. GREEN RESEARCH has the most lots and the most matched email (newsletters included), so it used up the whole 140 s on every click. EVERGREEN and ALIS were never reached.
- **The "Selling now, fix later" table** lists every stocked lot with ANY reason (no menu product, auto price, quarantine, no COA, fixed at the register), not only a missing COA. Its second column was the lot's own barcode, not its manifest. That is why its lots did not match the three deliveries.

| # | Decision | Source phrase |
|---|---|---|
| D207c | **The deep dig shares each click fairly.** Each delivery gets an equal share of what is left of the time and the email cap. Every delivery started is remembered even when the click stops inside it, so the next click starts with the one tried longest ago. Emails found by the exact questions (manifest, barcodes, LCB id) are opened first. The broad dated questions skip Gmail's Promotions and Social tabs; the exact questions and the rep's own address still look everywhere. A delivery cut short says "click again", never "ask the vendor". | "The deep search isn't finding the last three" |
| D207d | **"Attach the COA document" on every lot page** without a COA, including lots with no delivery. Paste the link the vendor sent (Google Drive file, Dropbox, or the lab's link) or upload the PDF. The certificate that prints the lot's barcode is attached. If the PDF holds only one certificate, it is attached as "attached by hand". If it holds several and none names the lot, it is refused with the certificates listed, never guessed. The write is fill-only and never touches a destroyed lot. An existing lab result with the same lab test id is reused. The PDF is archived. Every redirect hop of a link must be a public host whose DNS answers are all public. Audited as `inventory_lot.coa_attached_from_document`. | "help me unlock ... the one off lots that need coas" |
| D207e | **The Fix-later table explains itself.** One sentence says it lists every reason and how many of its lots have no COA, on how many deliveries. Reason chips with counts filter it (`?why=no_coa`). A "Delivery (vendor + manifest)" column was added. Every No COA row links to the lot page's document box. The delivery dropdown names its count. | "Please look into this for me" |

### As built (D207c/d/e)

- `coa-gmail-deep-core`: `deepShare`, `orderDeepQueue`, `PRECISE_WHY`, `DEEP_NO_JUNK`, and `DeepDelivery.partial`, with its own line in the report. 57 self-tests (floor 45 → 57).
- `coa-gmail-deep-store` `deepDigGmail`: per-delivery share, exact matches first, `markTarget` always called.
- d203 test: new starvation regression. A delivery with 8 lots and 30 newsletters no longer stops a 1-lot delivery from being linked in the same click, and both deliveries are remembered.
- `src/lib/inventory/lot-coa-manual-core.ts` (pure, 18 self-tests): `parseManualCoaLink`, `checkManualCoaUpload`, `pickCertificateForLot` and `manualAttachNote`.
- `src/lib/inventory/lot-coa-manual-store.ts`: `fetchManualCoaPdf` (hop-by-hop public and DNS guard, 20 s, 25 MB, `%PDF-` check) and `attachCoaDocumentToLot` (read, pick, reuse or insert, guarded link, archive).
- `attachLotCoaDocumentAction` in inventory/actions.ts, behind `inventory.manage`.
- `<LotCoaDocumentAttach>` in LotLinkPanels (anchor `#coa-doc`).
- `src/lib/pos/fix-later-view-core.ts` (pure, 8 self-tests). `readFixLaterCoverage` adds each lot's delivery.
- Test: `tests/compliance/d207-coa-unlock.test.ts`.

## D208 — set the price of the 5 CANNA PROCESSING lots on the lot page

> "Thank you. Will you tell me if I can modify the 5 canna processing lots? They are the only things I've found that came over from Cultivera that doesn't let me change or even see what the price is on the menu if one were to be scanned on the register. Please let me know if that's fixed. I want to set the price in the detail page like all the others. If not, please fix it and then return with a summary report. Follow the standing rules. Thank you."

Finding: D207 only gave these lots a "Send to Product Onboarding" button; the price still had to be set in onboarding. The 5 GF-key lots (GF41918905566981/88/89/90/91) still had no menu card and no onboarding row, so the lot page showed no price.

Fix: the lot page now shows a price box for a lot that is not on the menu yet (`setOffMenuLotPriceAction`). Saving seeds that lot's onboarding row when missing and approves it at the typed after-tax price through `approveDraftWithPrice` (2x cost floor, category, compliance and volume gates), which stages and publishes the menu like onboarding. The lot's own Website category / Product type picks are passed as the classification. Audited as `inventory_lot.off_menu_price_set` / `_refused`.

## D209 — Vendor Menus: a far more detailed searched-vendors table, and a "still need a menu" table (2026-11-07)

Verbatim:

> "I need your help enhancing my vendor menu table of searched vendors. I want to add as much details to that table as possible. All the things that would make it significantly more useful and powerful. I also want to add a table of all vendors we have products from that have not yet been searched, so it's much easier for me to see who I still need menus from. I want this page to be much more powerful and detailed. Clone the repo, read agents.md, the standing rules, then recon the vendor menu code so you can enhance it all for me. I have another agent working so complete all work and get it safely off the sandbox. It's unstable. There isn't enough memory in here either, scoped tsc on changed files only. Follow the standing rules. Thank you. Do not merge to git until I say it's safe. Thank you."

### Findings (recon, read-only)

- `/admin/purchasing/menus` showed ONE row per saved snapshot (Vendor, Platform, Status, Items, Fetched), the newest 50 per platform. The same vendor fetched five times was five rows. Nothing said which of OUR vendors a menu belongs to, how old it is, what it costs, or what it holds.
- Snapshots carry a `vendor_id` column, but none of the three fetch actions sets it (only emailed menus do, by sender address). So a menu has to be matched to a vendor by license number or by name.
- "Vendors we have products from" is a fact on `inventory_lots.vendor_id` (the receiving pipeline, standing rule 11). The Vendors page already uses it for its "current vendors" scope.
- There was no list of vendors we carry who have no menu on file.

### Decisions derived

| # | Decision | Source phrase |
|---|---|---|
| D209a | **One row per vendor, not per snapshot.** Each row rolls up every menu we hold for that vendor, from all four sources (Cultivera, GrowFlow, LeafLink, emailed). It shows: the matched Greenway vendor and how it was matched; each source with its age; the latest menu's status and item count, with the change since the previous pull; freshness (fresh up to 7 days, aging up to 30, stale after that); wholesale price low, median and high; average and highest THC; the top categories; the share of items with photos and with COAs; how many items show stock; our own lots (in stock, total, last received); and the full snapshot history, which expands. | "add as much details to that table as possible" |
| D209b | **Matching is shown, never hidden (rule 3).** The order is: the snapshot's own vendor link, then the license number, then the normalized name (the receiving `normalizeVendorKey`, with aliases). Each row says which one matched. A name that fits two vendors matches neither, and the row says so. A menu that matches no vendor is labelled "not linked". | standing rule 3 |
| D209c | **"Still need a menu" table.** It lists every vendor with at least one inventory lot who has no usable menu. A usable menu has a fetched or parsed status and at least one item. Each vendor is grouped as on the shelf now, received in the last 90 days (Pacific), or older. A vendor whose only pulls came back empty or failed shows that attempt. Each row has the remembered platform, lots in stock and total, first and last received, YTD accepted, and contact details. It also has three actions: "Search" (fills the search box), "Email for menu" (subject only, blank body, per the outreach rule) and the vendor profile. | "a table of all vendors we have products from that have not yet been searched" |
| D209d | **Filters, sorts and CSV for both tables**, all in the URL so a view can be bookmarked. Coverage KPIs: vendors carried, covered %, still needed (on the shelf now), stale menus, and menus not linked to a vendor. | "much more powerful and detailed" |
| D209e | **Performance (rule 18).** Every read selects named columns and is paged or chunked. Item facts are read only for the newest snapshot per vendor and source. The data sections stream in their own `<Suspense>`, and one `cache()`d loader is shared between them. Every read's error is shown to staff in plain words (rule 15). | standing rule 18 |
| D209f | **Not merged.** The branch and PR wait for the owner's go-ahead. | "Do not merge to git until I say it's safe." |

### As built (D209)

- **Pure core** `src/lib/purchasing/vendor-menu-coverage-core.ts`: vendor matching (linked → license → name/alias/brand; a name that fits two vendors matches neither), lot rollup (destroyed lots never count as stock; Pacific received day), searched rows and needed rows, KPIs, URL filter and sort params, and formula-safe CSV. `__runVendorMenuCoverageCoreTests` runs 100 assertions, registered in `run-pure-selftests.ts` with a floor of 90 and mirrored in `tests/compliance/d209-vendor-menu-coverage.test.ts`.
- **Store** `src/lib/purchasing/vendor-menu-coverage-store.ts` (server-only): reads named columns from all four snapshot sources, vendors, aliases, brands, `inventory_lots` and platform memory, using `pagedAll` / `chunkedIn`. Items are read only for each vendor's latest usable menu. Every DB error becomes a staff-visible warning (rule 15). Wrapped in `cache()`.
- **Page** `/admin/purchasing/menus`:
  - KPI cards: vendors carried, menu coverage %, needed with stock on the shelf, stale menus, menus not linked to a vendor, menus and items on file.
  - Find a vendor: the old search box. It now accepts `?find=<name>` and runs the search automatically.
  - **Vendors we carry with no menu yet**: grouped by priority (on the shelf now, received in the last 90 days, older). Shows our stock, received dates, what we buy, YTD accepted, where to look (remembered platform), contact, failed pull attempts, "Search menus →" and "Email for menu" (subject only, blank body).
  - **Vendors we have menus for**: the detailed per-vendor rollup.
  - Emailed menus inbox: unchanged.
  - Each section streams in its own Suspense boundary.
- **CSV** `GET /admin/purchasing/menus/csv?table=searched|needed`: honours the same filters and sort as the page. If any read is incomplete, it refuses with 409 rather than send a short file.
- Verified: scoped tsc (changed files only, 0 errors), eslint on changed files, vitest (15/15), all pure self-tests, and the DB contract check (unchanged).

## D210 — Cockpit v2: visual analytics on the main admin page (2026-11-07)

> "I need your help upgrading and enhancing the main admin landing page. I would like to add more details to the bar chart, have it show more based on the selection of the top comparisons. I want to add pie and donut graphs. A line chart to compliment the bar chart. I want an hourly foot traffic vs sales, (Stacked or Overlay Bar Chart): Upgrade the current chart by overlaying labor hours or transactions over the hourly sales. This helps you visually optimize budtender scheduling to match peak rush times. Active employee metrics, like who on shift currently is selling more and such. Better visualization of categories and types. Better visualization of the break down within the categories and types. Charts/ graphs showing how much the atm goes through on average, a forecaster for when it will be empty. Plus any other professional, expert, enterprise grade visualizations you can think of that would really make the main landing page a true marvel. Clone the repo, read agents.md, the standing rules, then recon the main admin page so you can understand all it has available and what you need to do to enhance it and upgrade it. There is another agent working, so complete all work, get it out of the sandbox safely, it's unstable. Do not push or merge to the repo until I tell you it is safe to do so. Only do scoped tsc on changed files, there is not enough memory in here to do the full tsc. Follow the standing rules. Thank you."

| # | Decision | Source phrase |
|---|---|---|
| D210a | **The hourly bar chart follows the comparison picker.** Every hour shows today's sales next to the same hour on the chosen basis (yesterday, last week, the 4 or 12 week average, best day, ...), built from the same baseline days and the same closed-day rule as the KPI tiles. | "have it show more based on the selection of the top comparisons" |
| D210b | **A line chart sits on the bar chart:** cumulative sales today against the basis's cumulative curve, with a pace projection for the end of the day. | "A line chart to compliment the bar chart" |
| D210c | **Traffic and labor over hourly sales.** Hourly sales bars with transactions (orders) and staff on the clock (from time punches) drawn over them, plus sales per labor hour. | "overlaying labor hours or transactions over the hourly sales" |
| D210d | **Who on shift is selling.** Staff on the clock now with today's sales COUNT, items, and items per sale from the register ledger (`pos_sale_events`, processed sales). **No same-day dollars per person** (blind-count discipline, B34). The trailing 7-day board may show dollars. Shown to `staffing.manage` / `reports.view` roles only. | "who on shift currently is selling more" |
| D210e | **Donut / pie / drill-down for categories and types,** with the category's share vs the basis, and the types inside each category. | "pie and donut graphs ... Better visualization of the break down within the categories and types" |
| D210f | **ATM panel (owner only, `finances.view`).** Average daily cash dispensed (30 days), by weekday, and a forecast of when the machine runs empty: the live PAI balance when there is one, otherwise the derived balance (an upper bound, said so), with a low/likely/high range. PAI's own "days until cash out" is shown beside it. | "how much the atm goes through on average, a forecaster for when it will be empty" |
| D210g | **Extra enterprise visuals:** 28-day revenue trend with 7-day moving average, basket size trend, customer mix donut, and a weekday x hour heatmap of average orders (when the rush really comes, for scheduling). The four-week section is shown to the same `staffing.manage` / `reports.view` roles as D210d. Display-only figures sit behind the cockpit's short cache; money is never cached for filings. | "any other professional, expert, enterprise grade visualizations" |
| D210h | **Nothing pushed or merged** until the owner says it is safe; scoped tsc only. The old hand-drawn CSS hourly bars are replaced by the chart (D210a/b); the CVB-11 pin on them is changed on purpose with this reason. | "Do not push or merge ... Only do scoped tsc" |

## D211 — Clock out for lunch or an "other" break, without closing the drawer (2026-11-07)

> "Thank you. We need to pivot to a new topic now. My employees told me they cannot clock out for a lunch break. The logic currently requires them to close their drawer first. There needs to be an option to clock out for lunch, or, for an “other” reason. This new feature needs to be connected to all places in the back office. Reports, employees, stats, sops, our in house ai and help, etc. if it’s employee hours, scheduling, reporting, tracking, whatever, please include this new feature to them so I have everything I need to manage and track this enhancement. Make sure you recon all areas. Follow the standing rules. Thank you."

### Findings (recon)

- Every clock-out goes through `toggleClock` (staffing/store.ts). The D84 guard there refuses a clock-out while the person still works an open drawer, so a cashier could not leave for lunch without closing the till.
- `time_punches.punch_kind` has allowed `'break'` since 0037, and payroll already pays only work punches. But no screen ever wrote a break, and there was no column for why.
- The employee report read `time_punches.business_day`, which is not a real column, so the report's hours could come back empty. It now works out the Pacific day from `clock_in_at`.
- WAC 296-126-092: a meal period of at least 30 minutes, starting between the 2nd and 5th hour, with no more than 5 hours worked in a row without one. A paid 10-minute rest period for every 4 hours. 29 CFR 785.18: rest periods of 5 to 20 minutes are paid. 29 CFR 785.19: a real meal period (fully relieved, normally 30 minutes or more) is not work time.

### Decisions derived

| # | Decision | Source phrase |
|---|---|---|
| D211a | **"Clock out for a break" is separate from a full clock-out.** It closes the work punch and opens a `break` punch on the same shift. The D84 drawer guard does **not** apply, because the employee is still on today's shift and the drawer stays theirs. A full clock-out at the end of the shift keeps the D84 guard exactly as it was. | "cannot clock out for a lunch break ... requires them to close their drawer first" |
| D211b | **Two reasons: Lunch, or Other.** Other requires a short note (3 to 200 characters) saying why. Paid 10-minute rest breaks stay ON the clock (WAC 296-126-092(4)), so they are not a clock-out reason. | "an option to clock out for lunch, or, for an “other” reason" |
| D211c | **Coming back** is "Back from break" (the same PIN or button). It closes the break and opens a new work punch on the same shift. While someone is on break they count as not clocked in: they cannot start a sale, cannot approve as the on-duty second person, and the register locks after the break starts. | standing rules (D84 custody) |
| D211d | **Migration 0348:** `time_punches.break_reason` (lunch/other) and `break_note`, plus a CHECK that a break has a reason and Other has a note. Existing break rows, if any, are backfilled as Other with a "before 0348" note. It is idempotent, has a PG check and a rollback, and is applied manually. Until it is applied, the break button says "run migration 0348" and nothing is half-saved. | standing rule 15 |
| D211e | **Connected everywhere.** Register (MORE menu and lock-screen PIN pad), back-office time clock, phone clock, "On break now" lists, Hours (kind and reason shown, managers can add a break punch), employee report (break minutes by reason, meal-break checks, export), timesheets (meal-break review flags beside the payroll numbers), employee file (open break shown at offboarding), night watch (break still open the next morning), cockpit (on break now), SOP-01 §4.2, SOP-08, help, the AI concierge and the handbook text. | "connected to all places in the back office" |
| D211f | **Meal-break checks are flags, never automatic pay changes.** For each Pacific day: more than 5 hours worked without a lunch, a lunch shorter than 30 minutes, a lunch that started after the 5th hour, and an Other break under 20 minutes (which may be paid time under 785.18). Each flag is shown to the manager with its rule. | standing rule 62d (never invent) |

## D212 — Vendor Menus: fetch each vendor's logo from GrowFlow / Cultivera / LeafLink and auto-publish it to the vendor AND its brands (2026-11-08)

> "Thank you! The next thing I need you to build for the vendor menu page is the ability to fetch the vendors logo image from their profiles on growflow and Cultivera and leaflink. Every vendor has a logo with their profiles, I would like to add it to my knowledge base for attaching to vendors profiles. I want the fetch button to find and automatically attach the photo to the vendor profile and publish it so it shows up on the customer facing website. That last part is important. I don't want to fetch them, then have to go to the vendor profile, attach it, then publish it for it to show up on the website. It should attach to both the vendor and brands. So it always shows up on the website no matter what. Follow the standing rules. Thank you!"

**Recon (what exists):**
- **Where the website gets a logo.** The public site (`/` "Shop by Brand" and `/vendor-delivery`) reads `vendors.logo_media_id`, then `media_assets.storage_key`, and builds a URL in the PUBLIC `media` bucket (`listPublicVendorProfiles` → `vendorLogoUrls`). It considers ALL vendors, drafts included. Brands carry their own `brands.logo_media_id`, which the back office and KB coverage read.
- **What "published" requires.** For a public visitor, the RLS `media_public_read_published` policy needs `media_assets.status = 'published'`. Vendors are publicly readable only when `vendors.status = 'published'`.
- **The import path.** `importImageFromUrl` (`src/lib/media/harvest.ts`) already handles the whole download: http(s) only, a forbidden-host guard, a hotlink retry, a magic-byte sniff, AVIF/TIFF converted to PNG, a 5 MB cap, and sha256 dedupe. It saves a DRAFT asset with `license_status = pending-review`.
- **Where each marketplace keeps the logo:**
  - GrowFlow: the storefront record's `LogoUrl` (pinned in `growflow_api.py` `getStoreFrontsV2`; read as `normalizeStore().logoUrl`).
  - Cultivera: the `/markets/connected` vendor record's `Logo` (pinned: `{ Id, Name, UniqueSlug, Logo, Status, ... }`).
  - LeafLink: the brand header's `image` (pinned in `LEAFLINK_PINNED.md`: `brands/<id>` gives `{id, name, company, description, image, banner, ...}`). The worker's `/leaflink/menu` returns it as `raw.brand.image`.

**Decisions:**

| # | Decision | Why |
|---|---|---|
| D212a | **One "Fetch logo" button per vendor**, on both coverage tables. It runs server-side as a single step: find the logo on the marketplaces → import it into the Media Library (the knowledge base) → mark the asset `published` → set `vendors.logo_media_id` → set `logo_media_id` on **every brand linked to that vendor** → record usage → audit → refresh the public pages (`/`, `/vendor-delivery`, the menu surfaces). Nothing is left for the owner to attach or publish by hand. | "find and automatically attach … and publish it" / "attach to both the vendor and brands" |
| D212b | **Finding the logo.** Search each marketplace by the vendor's names (display name, then DBA, then legal name). Accept a hit only when it matches **this** vendor: same license number, or the same normalized name, DBA, alias or brand name. A hit that fits two of our vendors is refused (rule 3: never guess). Platforms are tried in the vendor's remembered-platform order, then GrowFlow → Cultivera → LeafLink. The first matching hit that has a logo URL wins. LeafLink search hits carry no logo, so a matched LeafLink brand costs one more menu call to read `brand.image`. | rule 3 |
| D212c | **Publishing.** Whenever a logo comes from a marketplace (the vendor's own profile there), the media asset is published. If the **vendor** row is a draft, it is also set to `published`. The owner said the logo must "always show up on the website no matter what", and the public site already lists every vendor that has menu products. The flip is audited, and the result message says so. Brands are also flipped from draft to published, so a brand surface can never hide the logo. Archived vendors and brands are **never** un-archived (an archive is a deliberate owner act). They are reported instead. | "So it always shows up on the website no matter what" |
| D212d | **Replacing an existing logo.** By default, a vendor that already has a logo is **not** overwritten; the result says "already has a logo". A row offers "Replace logo" only when a logo already exists, so a hand-picked logo is never silently clobbered. Brands that already have their **own** different logo are left alone, unless that logo is the vendor's previous logo (that is, it was inherited). | never destroy curated work |
| D212e | **"Fetch all missing logos".** A bulk button runs the same pipeline for every vendor we carry that has no logo. It is capped per click (the server-action time budget) and works through vendors in priority order (stock on the shelf first). It reports done / not found / refused per vendor, with the reason. | owner wants every vendor covered |
| D212f | **Provenance.** Each asset keeps `source = <platform>:<logo url>`, tags `vendor-logo`, `harvested` and `<platform>`, and alt text "<Vendor> logo". The license is marked `vendor-provided` (the vendor published it on their own wholesale profile for buyers), not `pending-review`, because the owner asked for it to be published at once. The audit row records the platform, the platform ref, the URL and the asset id. | rule 15 / audit trail |

### As built (D212)

- **Pure core** `src/lib/purchasing/vendor-logo-core.ts` (79 self-test assertions, registered in `run-pure-selftests.ts` at floor 75, mirrored in `tests/compliance/d212-vendor-logo.test.ts`). It reads logo candidates from GrowFlow (`LogoUrl`), Cultivera (`Logo` and similar keys) and LeafLink (brand header `image`). It cleans URLs: relative paths, data URIs and placeholder images are refused with a reason, never guessed. It also decides whether a profile is this vendor (license/name/alias/brand match through the D209 matcher; ambiguous profiles are skipped), plans the vendor and brand writes, and builds the bulk queue.
- **Store** `src/lib/purchasing/vendor-logo-store.ts` (server-only, named columns, every `{error}` read). Pipeline: search the platforms in remembered order → import into the Media Library (sha256-deduped) → set the asset to `published` with `license_status=vendor-provided` and `source=<platform>:<url>` → set `vendors.logo_media_id` (a draft vendor is published) → update every non-archived brand (its logo is set when it has none or had inherited the vendor's old logo, and drafts are published) → `recordUsage` for the vendor and each brand → remember the platform. A time budget keeps each click inside the page's `maxDuration = 300`.
- **Actions** `fetchVendorLogoAction` and `fetchMissingLogosAction` in `src/app/admin/purchasing/menus/actions.ts`. They require `inventory.manage`, the same gate as the page. They audit `vendor.logo_fetched` (and `vendor.published` when a draft was published), then call `revalidatePublicMenuSurfaces()` (home "Shop by Brand", /vendor-delivery, menus) and revalidate the admin vendor and media pages.
- **UI** On the Vendor Menus page: "Fetch logo" (or "Replace logo", with a confirm, when the vendor already has one) plus a thumbnail on every "Still need a menu" row and in a new Logo column on "Menus on file"; a "Missing a logo" KPI card; and a "Fetch all missing logos" button. That button loops in batches of 5, skips vendors it has already tried, and shows a per-vendor report.

## D213 — Vendor Menus: fix "Still need a menu" vs "Menus on file" (vendors in both tables, menus "not linked to a vendor") (2026-11-08)

> "then I need you to fix the "still needs a menu" table and the "menus on file" table. there are several in the menus on file that are also in the menu on file table. that isnt right. there are several in the menus on file table that say "not linked to a vendor". we have every vendor saved in the database, although several are duplicates that I need to merge with each other. is there a way to look at the license number for the vendor in the menu and match it to a vendor in our database? please figure out what is going on there and then fix it for me. it is safe to merge, so merge the first work, then complete the new work and merge it when done. let me know what was wrong, what was fixed and what I need to do. follow the standing rules. thank you."

(The owner's "in the menus on file that are also in the menu on file table" means vendors listed in BOTH tables. The owner then gave the agent a READ-ONLY Supabase login so the diagnosis could use live data instead of guesses.)

**Diagnosis (live, read-only, 2026-11-08):**
- 1,784 vendor cards: 1,696 live, 88 archived by merges. Only 10 live cards lack a license number, so "we have every vendor" holds.
- 47 saved menus: 37 Cultivera and 10 GrowFlow (0 LeafLink, 0 emailed). **None had `vendor_id` set**, so every match is inferred from license or name.
- **Cultivera menus carry NO license number anywhere.** The snapshot has only `seller_name` and the market slug/id; raw keys are Count/Data/TimeStamp and the items carry no seller license. GrowFlow menus carry `license_number`. So license matching works for GrowFlow (and LeafLink), but Cultivera must be matched by name.
- **Cause A: duplicate cards.**
  - 13 live license numbers are on 2+ cards: 355387, 412259, 413009, 413632, 415713, 415771, 415820, 416133, 428025, 429047, 429538, 431389, 435011.
  - Several names are also on 2–3 cards (CERES, Clarity Farms, Alpha Crux, Fire Bros./FIREBROS, Botanica Seattle, Conscious Cannabis, Northwest Harvesting Co, Blue Roots…).
  - The matcher refused ANY license or name that hit 2+ cards. So the menu showed "not linked / fits more than one vendor", while the card we receive from stayed in "Still need a menu". That is the both-tables bug. Example: GrowFlow 412259 "Greenleaf Growers" hit GREENLEAF GROWERS (14 lots) and Greenleaf MJ (0 lots).
- **Cause B: merged (archived) cards were still in the lookup.** They created false ties, and **10 archived cards still hold lots** (merged before, or received after, the merge), e.g. KLARITIE FARMS ×2, DOWNTOWN CANNABIS, FORBIDDEN FARMS, EDGEMONT GROUP ×2, TWO HEADS, Seattle Bubble Works, EVERGREEN HERBAL, Top Shelf. Those vendors showed up under their archived card, not the survivor.
- **Cause C: menu seller names differ from ours.** Examples: "NCMX, LLC (Wyld & Good Tide)", "Evergreen Herbal - NEW! THC Only…", "botanicaSEATTLE (Journeyman/Mr. Moxey's)", "TILTED by Bellevue Cannabis Co", "Seattle Marijuana Company, Mountain Hi, …", "PASTIME BRANDS LLC", "Sitka Hash House™", and a GrowFlow name of 90 underscores + "ThunderChief".

**Decisions:**

| # | Decision | Why |
|---|---|---|
| D213a | **Tie-break duplicate cards instead of refusing**, in a fixed, shown order: live beats archived, then the card we receive from (has lots) beats one we don't, then published beats draft. The row says why ("3 cards fit — picked this one because it is the one we receive from"). Only a tie that survives all three is still "fits more than one vendor". | Rule 3: no guessing, but the rule is explicit and explained. It is the owner's own data (receiving) that decides. |
| D213b | **Archived merged cards resolve to their survivor** using the `Merged into "X" (<uuid>)` note that `merge_vendors()` writes (chains followed, loops refused). Lots on them roll up to the survivor. Archived cards never appear on their own in either table. The `license:<n>` aliases a merge writes count as license numbers. | Merges keep every license; the coverage page now honours them. |
| D213c | **Better name matching**, each step named on the row: exact; ignoring LLC/Inc/Co/Proc; ignoring spaces; ignoring industry words (Cannabis/Farms/Brands — names and aliases only, never brands); "(…)" asides, " - marketing tails", ™ and wrapping underscores stripped; the Cultivera web-address slug; then the parts of "A by B", "A / B", "A, B and C" (only if all hits agree). | These are the real shapes in the 47 menus. |
| D213d | **A license number read out of the label text that disagrees with the name is a conflict, not a match.** "TWO HEADS CO LLC - 412851": 412851 is LIMELIGHT's license, but the name is Two Heads Co. It is shown as a conflict for the owner to link by hand. A license from the source's own license FIELD (GrowFlow) is still trusted outright. | Rule 3. |
| D213e | **One business is never in both tables.** A usable menu covers its vendor AND that vendor's duplicate cards (same license, or same name family). A menu that lands on an uncarried card whose single carried twin we receive from counts for the twin (Fire Bros. 436479 GrowFlow menu → Fire Bros. 425450, 143 lots). "Covered" KPI = carried − still-need, so the numbers always add up. | The owner's exact complaint. |
| D213f | **"Link to vendor"** on every Menus-on-file row ("Wrong vendor? Re-link" on matched rows). It is a type-to-search picker over live cards. It saves a `vendor_aliases` row (`source_system='menu'`, source_name = the menu's exact seller name; unique per name, so a re-link moves it) and stamps `vendor_id` on that source's saved menus with that name. It needs `inventory.manage` and is audited as `vendor.menu_linked`. Owner links get top priority after a stamped vendor_id. No migration (`vendor_aliases` already allows any source_system). | Lets the owner fix the leftovers once, forever. |
| D213g | **Duplicate cards are surfaced, not auto-merged.** Each row lists its duplicate cards with a link to Merge vendors. `findDuplicateGroups` gains a **same-license** signal, checked before same-name and same-website, so the 13 license groups appear on `/admin/vendors/merge`. | Merging is irreversible-ish and the owner asked to do it themselves. |

**Expected effect on the live data** (simulated against the read-only export with the new code): unlinked/ambiguous menu rows go from 13+ to 3: "Sitka Hash House™" and "Lucid Brands Co" (no card or alias by those names; brands "Sitka" (SITKA PACKAGING) and "Lucid" (FARMWEST 2) are too loose to trust), plus "TWO HEADS CO LLC - 412851" (the license conflict, D213d). No vendor is in both tables, and no archived card is listed. Carried vendors 111 → 109 (archived cards rolled into survivors); covered 39, still need 70.

## D214 — GREEN RESEARCH NETWORK, LLC (GF42904700003637): keep the documents, a button to attach all COAs (2026-11-08)

> "thank you. I was able to find all coas now except for the GREEN RESEARCH NETWORK, LLC, manifest #GF42904700003637. I searched my inbox directly for it. I am uploading it for you to add to the repo with a button to attach them all. follow the standing rules. thank you."
>
> (uploads: Invoice_2026-10-28T17_47_20.pdf, CCRS_Manifest_2026-10-28T17_47_20.pdf)
>
> "I apologize. you needed this too. please continue. follow the standing rules. thank you." (the Growflow WCIA "Transfer Data Link" for the transfer)

**Finding (read-only).** Both uploaded PDFs hold no lab result. One is the HASH MILL ORGANICS invoice INV-2068 ($978.05, 19 lines); its QR code is a Growflow ad. The other is the CCRS transport manifest GF42904700003637 (Terpene Transit, 19 inventory ids). The WCIA transfer behind the link holds all 19 lines, each with `lab_result_status: pass` and a certificate link: 15 distinct PDFs, 12 at certs.conflabs.com and 3 at growflowweb.blob.core.windows.net, all Confidence Analytics. Each one downloads as a real PDF holding exactly one certificate with a lab test id (WA-yymmdd-nnn) that prints PASS. In the delivery (cee2bb7f…, accepted, `cultivera-reconstructed`) every lot code equals a transfer line's inventory id, exactly. 18 of the 19 lots have no lab result; the Fruit Cake Rosin Dab – Honey Belts lot already has WA-260507-004, from an emailed COA. The transfer's own summary prints 0% THC on four lines, so lab facts are read from the certificate PDFs, never from that summary.

| # | Decision | Why |
|---|---|---|
| D214 | **The documents are kept in the repo.** The invoice and CCRS manifest go under `back-office/source-materials/manifests/GF42904700003637/`. The transfer JSON goes to `src/data/wcia-transfers/GF42904700003637.json`, with `document_origin` redacted because the link carries an access token and the repo is public. | "add to the repo" |
| D214a | **"Attach all COAs from the vendor's transfer"** on the delivery page. It shows when the delivery has a kept transfer and lots without a lab result. The vendor's transfer decides which lot gets which certificate (line inventory id === lot code). Each distinct certificate link is fetched by the guarded lot-page fetcher (public hosts only, 20 s, 25 MB, must be a PDF) and read by the same certificate reader. It must hold exactly one certificate with a lab test id, or nothing attaches from it. Lab results are reused by exact lab test id or inserted with the one native builder. The write is fill-only (never replaces a lab result, never touches a destroyed lot). A lot code on two lines with different links is left alone. PDFs are archived. It is audited per lot as `inventory_lot.coa_attached_from_transfer` and per delivery as `manifest.coa_transfer_bundle_attached`, with a timeline event `coa_transfer_bundle`. | "a button to attach them all" |

### As built
- Pure: `src/lib/inventory/coa-transfer-bundle-core.ts` (plan, one-certificate rule, note; 15 self-tests).
- Store: `src/lib/inventory/coa-transfer-bundle-store.ts`. Kept files: `src/data/wcia-transfers/index.ts`.
- Action: `attachTransferCoasAction` in `src/app/admin/inventory/intake/actions.ts`. Page: `coa-transfer-bundle` box on `/admin/inventory/intake/[id]`.
- Test: `tests/compliance/d214-coa-transfer-bundle.test.ts`.

## D215 — Green Revolution duplicate manifest removed; guards against the same email being read twice (2026-11-08)
### Verbatim (investigation request)
"Thank you. Please log back in to supabase and look for the most recently received manifest from green revolution... Fix it, then return back with a summary report letting me know why that happened and how we can deal with it better from the system rather than my needing to ask you to fix it for me. Follow the standing rules. Thank you."
### Verbatim (build request)
"Thank you. It's a duplicate, please remove it. Then build 1-3, we can hold off on number 4. Complete all tasks before returning back with a summary report of what was done and what I need to do. Follow the standing rules. Thank you."
### Findings
- Manifest 156b8d15 was a copy of accepted delivery 1de6e4f4. The same email (one Message-ID) arrived twice: through the Resend webhook on 11-05 and again through the Gmail reconcile on 11-08.
- Dedupe missed the copy because its vendor name read "Green Revolution Vehicle ID" (a shipping-form label), and the two rows had different invoice numbers (69055 vs 0000069638). The copy's 10 lots were activated by hand, which added 150 units with no cost.
### Decisions
- D215a: The copy was dismissed with `dismiss_duplicate_manifest`. Its 10 lots went back to quarantine with audit rows, then merged away. The real delivery keeps its 10 lots with costs (139 on hand).
- D215b (item 1): The same Message-ID already staged is refused at ingest (`same-email-guard-core`). Sibling evidence gains `number_vendor` (same manifest # and same vendor) and `number_lots` (same manifest # and identical lots/qtys, any vendor name).
- D215c (item 2): A duplicate warning appears on the delivery page and the lot page. Activating a lot or finalizing a delivery is refused until the owner either dismisses the duplicate or ticks "this is not a duplicate" (`duplicate-delivery-guard-core`). Both outcomes are audited.
- D215d (item 3): Shipping-form labels ("Vehicle ID", "VIN", "Driver", "Transporter", "License plate", departure/arrival) are cut from vendor names at staging and at heal time. New events `vendor_label_corrected` and `vendor_label_healed` are labelled.
- Item 4 (copy costs from the matching delivery): DEFERRED by the owner.
### As built
- Pure: `src/lib/inbound-email/same-email-guard-core.ts` (9), `src/lib/inventory/duplicate-delivery-guard-core.ts` (8), `manifest-sibling-core.ts` (21→36).
- Stores: `inbound-ingest.ts` (earlierStagingOfSameEmail), `intake-store.ts` (suspectedDuplicateOf, number-aware sibling reads), `invoice-adjustments-store.ts` (heal).
- Actions/pages: `setLotStatusAction`, `finalizeManifestAction`, `/admin/inventory/[id]`, `/admin/inventory/intake/[id]`.
- Test: `tests/compliance/d215-duplicate-intake-guard.test.ts`.

## D216 — iPad count: name the empty box (the nickels case) (2026-11-08)
### Verbatim
"Thank you. I need your help now to add a guard to the count in process on the iPad registers. An employee this morning forgot to count their nickels and didn't realize. The system did warn her that the balance counted was wrong, but it did not tell her that there were no nickels entered into the box. Will you please protect the register from this in the future and help them out when they make a mistake like this. Follow the standing rules. Thank you!"
### Findings (production, read only)
- 2026-11-08 16:05 UTC: Sales Register 1 (drawer 3a4ff1f5) was counted in with **0 nickels** and **52 $1 bills**. The standard is 40 nickels and 50 $1s. The $2.00 of missing nickels was evened out with 2 extra $1s, so the saved total matched $167.50 and the audit row says floatCheck "match".
- The count-in screen only compared the TOTAL with the $167.50 float. The close checked only "no coins at all" or "no $1s". A single empty box was never named.
- This is the only count-in out of 30 with an empty normal box.
### Decisions
- D216a: New pure core `count-gap-core.ts`. It holds the sales float box by box (5×$10, 10×$5, 50×$1, 40 quarters, 50 dimes, 40 nickels, 50 pennies = $167.50).
- D216b (count-in): Every empty box the float holds is named with its standard number ("The nickels (5¢) box is empty. A drawer starts with 40 nickels ($2.00)"). When the count is short by exactly that box, it says so. When the total matches but the mix is off, it names the boxes (the 52 × $1 case). Saving needs "I counted again and the empty box is really empty". Registers with another float (the manager till) get the everyday boxes, pennies to $5, with no standard numbers.
- D216c (close, still blind): Any empty coin box or the $1 box is named in the existing look-again panel, with no figures. The same "I counted again" tick is required.
- D216d: The server and the offline replay audit `drawer.count_blank_box` (box names and whether it was confirmed; never money). This never blocks a save, so an offline count can never be stranded.
### As built
- `src/lib/registers/count-gap-core.ts` (24 self-tests), `RegisterShell.tsx` (TillModal), `api/pos/till/route.ts`, `pos/till-core.ts`, `pos/offline-till-core.ts`, `pos/offline-till-store.ts`.
- Test: `tests/compliance/d216-count-gap-guard.test.ts`.

## D217 — Cash drops: clear "how to take it out", ATM drops in the blind count, bill-by-bill safe drops (2026-11-08)
### Verbatim
"Thank you. Another thing that we discovered today. We built a message requiring the employee to drop cash after it goes over 2k in sales. That has now happened, the register told the employee to withdraw x amount of money, but it told them it needed to be in 20s. We also built a feature that allows the employee to drop cash for the atm via selecting that on the register. Will you please make sure the logic is correct, and that the system doesn't think this money is not included in the blind counts due to it going toward the atm. When the register tells the employee to make a drop, it should be more clear about how it wants that removed. Should we require they enter the quantities of the bills taken? Please fix what's wrong and then if it's enterprise grade, professional method, add the bill quantity to the fix. If it's not enterprise grade, don't build it, just fix the issues and then let me know what you fixed. Follow the standing rules. Thank you."
### Findings (code + production, read only)
- ATM logic is correct. A drawer's expected cash (blind-count reconcile, drawer-figure-core) subtracts ALL drops, safe and ATM. The $2,000 drop-due figure also subtracts all drops. The deposit bag and the EOD sheet expect SAFE drops only, because ATM cash never reaches the safe. No change needed.
- Wrong: the drop-due message said "Drop about $X in twenties to the safe". The $20 was only a rounding step; it was never a rule that a safe drop must be twenties.
- Wrong: a safe drop's amount was free-typed. 2026-11-08 SR2 recorded $2,080.00 (the suggested figure) while its note says "actual amount dropped 1540". SR1 wrote its bills into the note by hand ("3-$100. 1-$50 103-$20 10-$1" = $2,420.00, which matches).
### Decisions
- D217a: The drop-due message says "Take out about $X: big bills first ($100s, $50s, then $20s); leave the starting cash ($10s, $5s, $1s and coins). Tap Drop, then enter how many of each bill you took (ATM drops: $20s only) and get a witness PIN." The "unknown" messages say "Count the big bills" instead of "Count the twenties".
- D217b (enterprise grade, built): an iPad SAFE drop is a count of each bill ($100 … $1). The register adds it up; the amount is never typed. This mirrors the ATM $20 count and the denomination counts used for the safe and the deposit. It is what removes the SR2 kind of error.
- D217c: The server (and the offline replay) re-adds the bills and refuses a drop whose amount disagrees. Older iPad builds without bills are still accepted and audited `billsCounted:false`.
- D217d: Stored in drawer_drops.bills (migration 0349: CHECK bills = amount, safe only; write-once like the rest of a drop's money). Until 0349 is applied, the bills ride in the note as "[bills: …]" and in the audit `drawer.drop` (bills, billsWords).
- D217e: No money is edited. The SR2 drop is write-once (0346); the owner explains it on /admin/atm/drops or at reconcile.
### As built
- `src/lib/registers/drop-bills-core.ts` (25 self-tests, incl. addBillsToDropRows), `guided-cash-core.ts`, `store.ts`, `pos/till-core.ts`, `pos/offline-till-core.ts`, `pos/offline-till-store.ts`, `api/pos/till/route.ts`, `RegisterShell.tsx` (drop screen bill grid).
- Migration `0349_drawer_drop_bills.sql` + rollback + `scripts/recon/drawer-drop-bills-0349-pg-check.sql`.
- Test: `tests/compliance/d217-drop-bills.test.ts`.

## D218 — A second drop never empties the drawer (2026-11-08)
### Verbatim
"Thank you. My employer just told me, the register wants her to drop another 2k, but it would mean she'd have to empty her whole drawer. Will you make sure the logic for a second drop doesn't require taking the full cash amount from the drawer. Follow the standing rules. Thank you."
### Findings
- SR1 (session 3a4ff1f5, 2026-11-08): $4,119.49 cash sales, one safe drop of $2,420.00 at 20:34. Cash since that drop was about $1,699.50, which is the "soon" state (from $1,500 up to $2,000), not "due". SR1 closed at 23:44 with a count of $1,876.00.
- The "soon" banner said "... has $1,699.50 in cash since its last drop. A drop is due at $2,000.00." followed by "Tap to start the cash drop". That reads like an order to drop now.
- When a drop was due, the suggested amount was all the cash taken since the last drop, rounded down to $20. Taking it would leave only the starting cash, so the drawer had no working cash for change.
### Decisions
- D218a: Keep working cash. `DROP_KEEP_WORKING_MINOR = 50000` ($500). Suggested drop = (cash since last drop − $500), rounded down to $20. The cashier keeps about $500 plus the starting cash. After the suggested drop the register is back under $1,500, so the banner clears. The owner can change the $500 in one place.
- D218b: The "soon" message is now information: "No drop needed yet; the next drop is due once this passes $2,000.00." The iPad link text says "Tap only to drop early" for soon and "Tap to start the cash drop" only when a drop is due.
- D218c: The drop-screen how-to says to leave about $500 plus the starting cash and never empty the drawer. The drop thresholds, the expected-cash math and the blind count are unchanged. No migration.
### As built
- `src/lib/registers/guided-cash-core.ts` (DROP_KEEP_WORKING_MINOR, suggestion, due/soon wording; 42 self-tests, including a sweep showing the leftover is always ≥$500 and the register is no longer due after the drop).
- `src/lib/registers/drop-bills-core.ts` (DROP_HOW_TO wording), `src/app/(site)/pos/RegisterShell.tsx` (banner tap text).
- Tests: `tests/compliance/d217-drop-bills.test.ts` (D218 blocks).

## D219 — Harvest console hung on a Tier 1 harvest: recon and strategy (2026-11-09, read-only round)
### Verbatim
"thank you. I will test that the next time I am at the shop. I would like to pivot now and focus on the harvest console in the knowledge base. it hung when trying to do a tier one harvest. I stopped it, but it is still stuck. I downloaded a log report of the last 30 hours so you can read it and find what is wrong with it. I really like the crawler we built, so far it has yet to fail me, except for now. so I would like to fix it up, upgrade and enhance it, and harden it to be more robust and reliable. I want the crawler to be more thorough with regard to each vendors website. if it needs more than one crawl per site, then it should keep crawling until that site is completely scraped. I am fine with slowly working through them all. I want a better way to unleash this crawler, automatically stepping through every page, of all my active vendors, meticulously scraping every image, every text, everything important for our curated library of knowledge. it costs pennies to use, and I only have 100 or so vendors, so lets dig deep for everything. when I tried the harvest console tier one feature, I forgot to make sure all the vendors it stepped through had a website to go to. so I am thinking for this enhancement, can we utilize gpt-4o or gemini to find the website for me, so I dont have to enter them all. please log back into supabase so you can query the database and see if there is anything wrong that needs to be fixed. then recon the code to see how it all works currently and how we can make it much better, so I can unleash it and come back when its all done with all of them. can we have it run on the server, continuing itself over and over until it finishes all 100 or so vendors. please read the logs from railway as well. I want this to be a read only, no code edits round. just read, recon, research, and strategy. please let me know your professional opinion about how we can knock out all of my current vendors in as little time as possible. please go above and beyond. follow the standing rules. thank you."

Follow-up: "you are now logged in. please do not break anything. please continue and then let me know your professional plan to enhance and upgrade the feature. follow the standing rules. thank you."

### Findings (read-only; no code, data or Railway settings changed)
- Why it hung (job 217766fa, Tier 1 refresh, 16 sites, 2026-11-08 10:06Z):
  - At 10:08:26Z Chromium crashed ("BrowserContext.new_page: Target crashed"). After that, every page failed within 0.1 s.
  - The last log line is a new Crawl4AI browser start at 10:08:56Z. Nothing followed for about 20 hours.
- Causes in the code (crawler/app):
  - fetcher.py starts and stops a whole new Chromium for EVERY page.
  - There are no Chromium memory flags (--disable-dev-shm-usage), and no timeout on browser start or on a page as a whole.
  - harvest.py has no time limit per site or per job, and cancel only works between sites. A browser start that hangs therefore holds the single-job lock forever, and the cancel never takes effect.
  - The LLM call, the robots/httpx calls and the rate-limit time.sleep are synchronous inside async code. They block the server, which is why a status poll took 8.3 s.
- Job and resume state live in /tmp/greenway-crawl-cache. A restart or redeploy loses them unless a volume is attached.
- The 20 SKIPPED Railway deploys are expected: no commit since 070b663 touched crawler/.
- The console is far too shallow:
  - Tier 1 is set to 25 pages, and the back-office settings cap it at 50, although the worker allows 120.
  - 10 of 27 sites stopped at "BUDGET REACHED", with 63, 62, 110, 133, 182 and 110 pages left unread. Nothing continues them automatically.
- Some "COMPLETE" results are false. Blue Roots: 1 page read, 0 links found (a JavaScript or age-gate shell). Evergreen: 3 pages read.
- Websites:
  - 107 vendors have stock on hand (108 have lots). Only 30 have a website.
  - 77 have none, and none of their brands, matched discovery leads or social_json fill the gap.
- Data hygiene:
  - Duplicate vendor rows share a site (Blue Roots x2, Quality Green Tree x2, Klaritie x2, Edgemont x2).
  - The console lists every vendor with a website (1,784 rows), not the 107 that have inventory.
- Drafts: 183 vendor drafts and 3,971 product drafts are pending review.
- Railway: this browser login has 0 projects, so the crawler service is under another account. The owner's uploaded report was used.
### Strategy (proposed, not built)
See docs/sop-program/D219-harvest-strategy.md.

## D220 — Finish merging vendors + Crawler v2: campaigns that crawl every vendor to the end, website finder, image catalog (2026-11-09)
### Verbatim
"thank you. I have restarted the crawler now. lets get started building all enhancements in the order you think is best. lets stick with openAI. my railway account says I have access to 8GB of RAM and up to 100GB of shared disk if that helps. I thought I had merged the remaining duplicate vendors. can you help me finish merging all the vendors. then get to work making the new vendor crawler so much more amazing. please work through every task, slice by slice, do not stop until it is all done. report back with a summary report of whats been done, and what I need to do to test it. please go above and beyond for me, we need this to be fantastic so we can have as much detail as possible for our vendor profiles. please do your best to tag and label and catalog everything so it is easy to match images to product cards. please make it as incredibly inteligent as possible. follow the standing rules. thank you."

Follow-ups: "Please continue. Follow the standing rules. Thank you." (several times).

### Findings
- **Vendor merges were incomplete.** The earlier merge (0104) moved only the foreign keys it knew about. After that:
  - 240 inventory lots, 41 manifests, 244 knowledge-base products and 627 catalog drafts were still on cards marked
    "Merged into …".
  - Every new intake on an old card made another orphan, because nothing redirected it.
- **Three merges were unfinished:**
  - Alpha Crux 412306: half-merged and still published.
  - FIREBROS 416025 / Fire Bros. 425450.
  - BOTANICA SEATTLE 412724 / Botanica Seattle 412723.
- **Two pairs look like the same company but are not certain.** Neither was merged:
  - CLARITY FARMS cce1e12a (Monroe, 412901) / Clarity Farms f3234d2a (Othello, 419690, clarityfarms.net). Different
    cities, so possibly different licensees.
  - Everigreene c25873f0 (431776) / EVERI GREENE 99baf1a9 (412840, Stanwood).
- **Different companies:** CERES / Ceres Garden, GREENLEAF GROWERS / GREENLEAF INDUSTRIES, and the two High End cards.
  These must not be merged.
- **The D219 hang causes** (a new Chromium per page, no timeouts, cancel only between sites, blocking calls, state in
  /tmp) are fixed by S2 and S3, as listed below.
- **OpenAI:** gpt-4o-mini shuts down 2027-01-14, and its named replacement is gpt-6-luna. Both are used, behind a
  fallback chain.

### Decisions
- OpenAI only (owner). The models are AI_MODEL (gpt-4o-mini), AI_SEARCH_MODEL (gpt-6-luna) and AI_FALLBACK_MODELS
  (gpt-6-luna,gpt-4o-mini). The first model the account can use wins.
- Merges are never destructive:
  - Nothing is deleted.
  - Banking, ACH, payee and e-sign rows are reported, never moved.
  - A manifest keeps its original license text, so CCRS transfer reports do not change.
- The Clarity and Everigreene pairs are left for the owner to decide. The Merge screen now uses merge_vendors_v2, so
  either is one click once decided.
- Websites found by AI are only **proposals** (vendor_website_candidates). A human approves each one before it is
  written to a vendor card. Marketplaces are refused.
- An image is attached to a product card only when a human presses "Put on card". The AI only suggests.
- Campaign state lives in Supabase, not /tmp, so a redeploy loses nothing. 8 GB RAM means 3–4 sites in parallel with
  4 pages at a time is safe.

### As built (branch feat/d220-vendor-merge-crawler-v2)
- **S1: migration 0350 (vendor merge v2)**
  - New pieces:
    - `vendors.merged_into_id` / `merged_at`, backfilled from the merge notes and chain-resolved.
    - `vendor_survivor_id()`.
    - `vendor_repoint_references()`: every FK to vendors, read from the catalog, unique-conflict safe.
    - `merge_vendors_v2()`.
    - `trg_vendor_follow_merge` on 17 operational tables: a row written to a merged card lands on the survivor.
    - `sweep_merged_vendor_rows()`.
  - Finishes the three merges and sweeps the orphans.
  - Intake (TS) resolves the surviving card.
  - Rollback and pg-check included.
- **S2: crawler hardening**
  - `browser_pool.py`: one shared, self-healing Chromium with memory flags, a start timeout, recycling every 40 pages,
    and a restart on crash.
  - Hard timeouts per page, slice and AI call.
  - Cancel works in the middle of a site.
  - Blocking calls moved off the event loop.
  - Watchdog: recycles the browser, then cancels a stalled run.
  - `ai_client.py`: OpenAI with a model fallback chain and usage counters.
- **S3: campaigns (migration 0351, `campaign.py`, `campaign_store.py`, `campaign_feeds.py`)**
  - Tables: `kb_crawl_campaigns`, `kb_crawl_sites`, `kb_crawl_pages`, `kb_crawl_images` and
    `vendor_website_candidates` (RLS on, service role only). Harvest tier caps raised from 50 to 120.
  - Crawling:
    - A site is read in slices (60 pages). The frontier is saved to the database after each slice, and the next
      slice continues until the site is finished (cap 1,500 pages per site).
    - Campaigns resume on boot and after a stall, with up to 3 attempts per site.
    - Campaign hosts are added to the allow-list dynamically.
  - Shopify `/products.json` and the WooCommerce Store API are read, so JavaScript or age-gate shells are no longer
    reported as a false "COMPLETE".
- **S4: intelligence (`catalog.py`, vision pass, page-AI pass, matching)**
  - Every page is classified (product / category / about / lab / …), with product names, size, category, strain
    type and THC.
  - Every image is catalogued:
    - role (12 roles), product, brand, strain, variant, category, packaging text, tags and colors;
    - OpenAI vision for up to 400 images per site, with logos and icons skipped.
  - Each image is matched to the vendor's product cards with a score, reason and alternatives:
    - Names are compared number-aware, so "Gelato 33" ≠ "Gelato 41".
    - Ambiguous matches are flagged.
    - Human decisions are never overwritten.
    - A site can be re-matched after new cards are added.
  - Page AI pulls grounded product facts (a fact is kept only if its product name appears on the page). Drafts are
    written as before for review.
- **S5: website finder (`website_finder.py`)**
  - OpenAI web search with marketplaces blocked, falling back to DuckDuckGo.
  - Every candidate's homepage is fetched and scored: name in the title or text, host-name match, the WSLCB license
    number on the page, WA signals, cannabis words and an age gate.
  - Each candidate is marked verified / likely / mismatch / unreachable / marketplace, and saved as pending.
- **S6: back office (Knowledge Base → Crawl Campaigns)**
  - **Board:**
    - "Harvest all current vendors": vendors with stock on hand and an approved website, deduped by host. Options:
      vision, page AI, parallel sites and a page cap.
    - A custom picker.
    - Live progress, AI usage, Stop / Resume, a per-site table and re-match.
  - **Websites:** "Find websites" for stocked vendors that have none; approve / reject with the evidence shown;
    manual entry.
  - **Image catalog:** filters (match, role, site, vendor, search), AI labels, the best match, "Put on card" (imports
    into the media library and attaches it to the product card) and "Wrong".
  - Every action is permission-checked and audited.
- **Tests**
  - Crawler pytest: 716 passed.
  - vitest: 1,135 files, all green after the reset-proof pin (20 kb_ tables, all KEEP) and the regenerated DB
    contract. Includes 17 new core tests.
  - Scoped tsc and eslint are clean.
- **Owner to-dos**
  - Apply 0350, then 0351, and run the checks in docs/MIGRATIONS_TO_RUN.md.
  - On Railway: keep AI_API_KEY and CRAWL_ALLOW_DOMAINS; attach a volume and set CRAWL_CACHE_DIR; optionally set
    CAMPAIGN_PARALLEL_SITES=4; redeploy.
  - Decide the Clarity and Everigreene pairs.

## D221 — Media Library overhaul: recon and strategy (2026-11-09, read-only round)

### Verbatim

"thank you. will you log back in and query the database looking at all of the vendor menus I have scraped. I need your help cataloging everything better into the media library. I need your help making them easier to find and attach. right now the options it gives as suggestions on the onboarding page and enrichment page are terrible. not even from the same vendor. nor does it allow me to look for a better picture. it may be because the asset library is all drafts, and they need to be published? there are now thousands of images, and the system knows where they came from, which vendor, which types and categories they are, the names, what they look like most of the time. I need help making the library more usable, tagged, labeled, described, etc. I need the ai to do the heavy lifting. SEO titles and descriptions, use visual llm ai for seeing and describing them. I need more advanced features to help me make this curated asset library incredibly impressive and easy to use, easy to attach and assign. I want you to be more aggressive with publishing images and such you know are correct because we scraped them from the horses mouth itself. every ai lookup has data about it right? so we should use this data to make the asset library incredibly powerful. and then upgrade and enhance the onboarding and enrichment image assigner. surely there are far more powerful, professional, enterprise grade solutions that can auto manage an asset library with the extensive data we collect in addition to the images and descriptions and such. please use all of your brain power to clean up and organize the media/ asset library. add any and all meta data, any and all seo data, any and all visual descriptors from the ai looking at the image, etc. I want you to go above and beyond and add in any additional value add on you can think of that adds to what I want and need. I want all my assets to be published, with as much auto attached info as possible. expand the fields so the ai can fill in everything as described. this is a major overhaul that has huge implications for our workflow. it will be significantly easier and more efficient if the asset library was extremely clean and well organized and is connected to both onboarding and enrichment in a complimentary way, a powerful way, an intelligent way. it should allow me to type in anything and have the system try and find it, because it has visual descriptions to use as reference for showing results. for this first round, login, query, recon the code, then strategize how we can make this an incredibly powerful and useful system. I want you to think of every possible solution and method to help you design this. I want you to research the internet and find every possible enterprise grade professional solution and method for building this and executing it properly. we have a ton of assets now, so I need a way for you to go back through all of them and work your magic so they are all well organized, easily findable via any and all references used. they should all have the seo added automatically. I want the ai to publish assets for me. please let me know your plan for this next round of slices. no code edits yet. follow the standing rules. thank you."

### Findings

- **Library size and state:** 6,936 media_assets: 127 published, 6,809 draft, 6,806 crawled.
- **Duplicates:** only 3,581 distinct storage keys. About 3,355 rows are duplicates; one image has 195 copies, because of a
  harvest dedupe race.
- **Descriptions:** 43 assets have one.
- **Missing structure:** no vendor/brand/category columns, and no full-text, trigram or vector index.
- **Available extensions:** pgvector 0.8.0 is available; pg_trgm is installed.
- **Why suggestions are wrong:** the picker and onboarding recommender read only the 400 newest assets
  (`LIBRARY_READ_LIMIT`), unscoped by vendor, and match on boilerplate title/alt tokens. That is why the suggestions are
  from the wrong vendor.
- **Missing brand:** 4,658 of 4,896 kb_product image usages are on `unknown-brand` cards, so vendor_id (not brand) is the
  key we can rely on.
- Full detail: docs/sop-program/D221-media-library-strategy.md.

### Strategy

Slices M1–M8 (see the strategy doc):

- **M1:** schema (provenance, AI, SEO, search, dedupe and governance fields; pgvector + hybrid search RPC).
- **M2:** dedupe/canonicalize (dry-run first, archive, never delete).
- **M3:** provenance backfill.
- **M4:** vision + SEO + embedding backfill on Railway.
- **M5:** auto-publish rules + review queue.
- **M6:** recommender v2 + "search for a better picture" in onboarding and enrichment.
- **M7:** Media Library UI v2.
- **M8:** storefront image SEO.

### Decisions

Pending owner answers (all four are open questions, nothing is decided yet):

1. Proposed policy change, not yet approved: amend AGENTS.md rule 3 so that vendor-sourced images are auto-published to the
   library under confidence rules. Attaching to a live product would stay human.
2. Archive duplicates instead of deleting them.
3. AI budget for the backfill: low or high detail.
4. Vision model choice.

### As built

Docs only: this section and the strategy doc. No code or schema changed.

## D221 (M1 + M2) — Media library v2: one picture per file, provenance, vendor-scoped suggestions, auto-publish (2026-11-09)

### Owner request (verbatim)

> thank you. yes please change agents.md to allow the ai to auto publish assets. please archive the duplicates. the reason there are so many duplicates is because when I scrape a vendor menu, it often uses the same image for all products on that menu, so I save it for each item individually so the system knows to use it for each one of them. if there is a smarter, better way to utilize the one image for multiple products, then lets clean up all the duplicates so we have a more manageable library. I would like the closer look option, I am fine with spending a little more for better results. for the ai model, use a stronger one. we are using luna now for the new tier 1 vendor scrape, so lets use it if you think it would be better. I have looked at the github application page and I do not see how i can update the access, it shows you have full access still. yes please fix the note from before so it shows the real fix. let me know if you are able to push and merge to github, if not, tell me what I need to do to give you access again. please complete 2 slices before returning back with a summary report of whats been done, and what I need to do. follow the standing rules. thank you.

### Findings

1. Production (read-only query, 2026-11-09): 9,931 live `media_assets` rows hold only 4,028 distinct files, so 5,903 are copies of the same bytes. Only 133 rows were published.
2. The copies are not only from saving one picture per product. The menu saves looked for an existing copy by the hash of the **downloaded** bytes, but `uploadMedia` stores the file under the hash of the **web-optimised (WebP)** bytes. The look-up almost never hit, so every save inserted another row. `.maybeSingle()` also returned nothing as soon as two copies existed. Parallel saves raced the same check-then-insert.
3. The onboarding and enrichment suggestions only ever looked at the newest 400 rows of the whole library (`LIBRARY_READ_LIMIT`), so most of a vendor's own pictures were never considered. That is why suggestions came from other vendors.
4. Menu snapshots mostly have no `vendor_id` (cultivera 7/43, growflow 0/12). The seller name and license resolve 37 of 52 menu labels to vendor cards. 3,680 rows carry an exact vendor-slug tag.
5. GitHub: pushing and merging work (PR #1737 merged this round). No action needed from the owner.
6. The earlier 0350 note blamed comment apostrophes. That was wrong. The real cause is the editor's "Run and enable RLS" button, which misreads `'Merged into "[^"]*"'` as a table name and appends `alter table "[^" enable row level security`. "Run without RLS" is the fix.

### Decisions

- **One row per file, many usages.** This is the "smarter, better way". One kept `media_assets` row per file, every reference repointed onto it, one `media_usages` row per product that uses it. Copies are archived with `canonical_id`, never deleted. A unique live `content_hash` index makes a new copy impossible.
- **AGENTS.md rule 3 amended (owner-authorized):** vendor-sourced library assets with a known vendor are auto-published (`publish_reason = vendor-source-auto`), as are AI-written descriptions and SEO fields on them. This is reversible and recorded, and never overwrites a person's value. Attaching to a live product stays human.
- **Closer look, stronger model:** the M4 AI pass will use `gpt-6-luna` at `detail: "high"`. `media_ai_runs` (0352) records the model, detail, cost and budget per run.

### As built

- **M1 + M2 shipped together** in migration `0352_media_library_v2.sql`:
  - provenance, vision, SEO, dedupe and governance columns;
  - a weighted search document and trigger;
  - `media_canonicalize` (dry run by default), `media_resolve_vendor`, `media_backfill_provenance` (gap-fill), `media_auto_publish`, `media_search` (ranked full text plus trigram) and `media_library_health`;
  - `media_ai_runs`;
  - the fold, the unique index, the backfill and auto-publish run under a table lock.
- It is proven on real Postgres 15 by `scripts/recon/media-library-v2-0352-pg-check.sql`. That check covers: three copies → one live row, refs/arrays/usages/memory repointed, tags merged, alt gap-filled, vendor resolved, auto-published, search found, a fourth insert refused, then rollback and re-apply.
- App changes:
  - `store.ts` dedupes on the stored key and reuses the winner on a unique violation.
  - `harvest.ts` dedupes on `content_hash` and writes provenance, then auto-publishes.
  - The cultivera, growflow and leaflink menu saves pass provenance (the vendor is resolved from the seller name).
  - The picker and onboarding suggestions read every picture filed under the product's own vendor and brand (range-paged), plus `media_search` hits.
  - Same-vendor boost (+8, may pass the no-brand cap); a picture filed under a different vendor is held at 60 or below.
  - The media page search matches every word across the new fields.
- Docs: MIGRATIONS_TO_RUN 0350/0351 notes corrected ("Run without RLS") and a 0352 entry with checks.
- Next slices: M3 (review queue + folders on the new columns), M4 (luna high-detail describe / SEO / embeddings using `media_ai_runs`), M5–M8 as in the D221 strategy doc.

## D221 (M3 + M4) — Media library: finish the vendor links, a review queue, and the gpt-6-luna "closer look" describe + SEO pass (2026-11-10)

### Owner request (verbatim)

> thank you! please work on the next two slices. follow the standing rules. thank you.

(The next two slices of docs/sop-program/D221-media-library-strategy.md section 5: **M3** provenance backfill + misfiled-logo rule, **M4** vision + SEO backfill worker, resumable, budget-capped, recorded in `media_ai_runs`, and new pictures going forward. Model and detail as decided in D221 M1+M2: `gpt-6-luna`, `detail: "high"`.)

### Findings

Read-only on the live database, 2026-11-10, after 0352 was applied:
- **988 live pictures had no vendor.** Most were Cultivera menu photos saved from the product card, so they were never linked to a menu item row and the 0352 menu-item step could not see them.
- **Seller folder code.** Cultivera keeps each seller's pictures under a folder named with a seller code (`.../435553542D.../ProductImages/...`). Every code seen on the saved menus belongs to exactly one seller. This resolves **297** of the 988.
- **Seller tag.** The menu save tags every picture with the seller name in kebab case (40 characters). 0352 only tried the tag as a vendor *name*, which a long seller name never matches. Matched against the saved menu snapshots instead, it resolves **569** (cultivera 500, growflow 45, no platform 24).
- **Harvested title.** Website logos are saved as "<Vendor> (harvested)", and the host is a CDN (squarespace, wix), so the 0352 host rule could not match. The title resolves **76 of 76** logos and **51 of 59** product shots.
- **Placeholder vendor.** The "Sub X" brand sits under the placeholder vendor "INDEPENDENT / UNLISTED VENDOR", while a real SUBX vendor exists. The placeholder must never win a match.
- **Merged cards.** Some seller names belong to a merged vendor card (BOTANICAL ARTS - 431389 -> Buddies). The 0352 resolver skipped merged cards instead of following them to the survivor.
- **Pictures with no platform (saved 23:23-23:49 UTC on 2026-11-09).** The edge logs show the *pre-0352* query shape (`storage_key like %/hash-% limit 1`, no `content_hash` read, no `media_resolve_vendor` call ever). So these were saved by an old deployment instance or an admin tab left open from before the deploy (version skew), not by the new code. Re-running the backfill in 0353 fixes those rows. **A hard refresh of open admin tabs after each deploy avoids this.**
- **Review flags.** 203 pictures were flagged by 0352 step h ("Filed as a logo, but the file name looks like a product photo"), and there was no screen for deciding them.
- **Two importers saved without provenance.** The vendor-editor "import harvested image" action and the vendor-logo finder saved logos with no provenance. `applyProvenance` also swallowed its error silently.
- **No gpt-6-luna use yet** in `ai_usage`. There is no OpenAI key in the build sandbox, so the live vision call is first exercised on production.

### Decisions

- **The worker runs as a Vercel cron**, not on Railway as the strategy doc said. `/api/cron/media-describe` runs every 10 minutes at :08 (`8-59/10 * * * *`; every 5-minute offset is already used by another cron). The run is leased by compare-and-set (rule 12), an idle tick is one read, and the run row carries a dollar budget. This keeps it in the same, already-monitored platform, and Pro allows it.
- **Model `gpt-6-luna`, image detail `high`** (env `MEDIA_AI_MODEL` / `MEDIA_AI_DETAIL` may override). Estimate for about 4,100 pictures: about $1-5, and roughly 10 hours overnight at 4 pictures at a time. The run stops *before* the call that could cross its budget, and pauses when the monthly AI budget is reached.
- **"Inline at harvest"** = a run started with "keep describing new pictures" stays open after the backlog. New pictures are saved with `ai_status = pending`, so each one is described within one tick (about 10 minutes) of its save. This avoids putting a 10-30 second AI call inside the menu save.
- **AI writes follow the AGENTS.md rule 3 D221 exception.** The AI only fills its own fields (description, caption, package text, tags, SEO, alt text when empty or AI-written, role when empty). It never touches a person's title, description or alt text. Anything doubtful goes to the review queue instead of being changed: logo vs product, a different brand on the package, wording blocked by the compliance lint, or low confidence. Attaching a picture to a product stays a human click.
- **Review decisions:** Looks right / It's a product photo (refused while a vendor or brand still uses it as its logo) / It's a logo / Reject. Reject un-publishes only an *auto*-published picture and never deletes anything. A rejected picture can be un-rejected, and the AI never reopens it.
- **Embeddings are deferred** to the slice that needs them (M6 recommender). M4 builds describe + SEO only.

### As built

- **Migration `0353_media_library_m3_m4.sql`** (no new table):
  - `media_resolve_vendor` follows merges to `vendor_survivor_id`.
  - New `media_vendor_tag()`.
  - New `media_backfill_vendor_links()` with rules j (seller code), k (seller tag) and l (harvested title). Each rule needs a single agreeing vendor and the placeholder is excluded; credit text is then filled.
  - `media_ai_runs` gets lease_token, lease_until, follow_new, input/output tokens and last_tick_at.
  - `media_assets` gets reviewed_by and reviewed_at.
  - `media_library_health` adds ai_failed, ai_skipped, rejected and ai_spend_usd.
  - Re-runs the 0352 backfill, then the links, then auto-publish.
  - Comes with an editor-safe copy (hazards 0), a rollback, and the pg-check `scripts/recon/media-library-m3-0353-pg-check.sql`, which is added to POST_APPLY_CHECKS.
- **Vision provider:** `generateVisionJson()` in `src/lib/ai/provider.ts` requests JSON output, uses image detail high, and handles reasoning-model parameters, retrying with a reduced request on a 400. Usage is recorded as `media.describe`.
- **Pure core `src/lib/media/media-describe-core.ts`** (42 self-tests): eligibility, prompt, parse, patch rules, cost, budget and lease verdicts.
- **Pure core `src/lib/media/media-review-core.ts`** (22 self-tests): the review decisions. Both are registered in run-pure-selftests.
- **Store `src/lib/media/media-describe-store.ts`:** start / pause / resume / stop / retry failed / describe one now / tick / panel.
- **Cron `src/app/api/cron/media-describe/route.ts`** in vercel.json (22 crons). The cron-count pins, cadence map and AGENTS.md rule 12 schedule are updated.
- **Admin:**
  - "AI closer look" panel on /admin/media: counts, estimate, budget, Start with "keep describing new pictures", Pause / Resume (may raise the budget) / Stop, Retry failed, and a link to the queue.
  - New /admin/media/review queue with Needs review and Rejected tabs, range-paged.
  - "Describe now" plus the review buttons on each picture's page.
  - Every action requires media.manage, writes an audit row, and the review write is compare-and-set on review_state.
- **Provenance fixes:** both logo importers now pass provenance (role logo, vendor, credit). `applyProvenance` and the vendor resolver log their errors instead of hiding them, and the resolver no longer caches an error.
- **Tests:** `tests/compliance/d221-m3-m4-media-ai.test.ts`. Migration pins are shifted to 0353.
- **Verified:** tsc 0, eslint 0, pure self-tests all passed, the touched vitest suites pass, and `verify-migrations-execute` applies all 353 migrations, passes the 0353 check and re-applies 0353 cleanly.

## D221 (M5–M8) — Media library: undo auto-publish, find similar, library UI v2, collections, search log, storefront image SEO (2026-11-10)

### Owner request (verbatim)

> Thank you! I haven't had a chance to be at my computer to check on anything yet, or apply the migrations. Please make sure there is a button from the media library page to the review page and back please. Please finish the last slices of work to be done now. Follow the standing rules. Thank you!

### Findings

- **Prod state (read-only).** Migrations 0352 and 0353 are already applied on production. `media_set_auto_publish` and `media_similar` do not exist yet, so **only 0354 is needed**.
- **No link between the pages.** The /admin/media page had no button to the review queue. /admin/media/review had no way back except the sidebar.
- **Library numbers:**
  - 10,298 media rows: 4,105 live and 6,193 archived copies.
  - 3,811 published, of which 3,678 were auto-published (`vendor-source-auto`).
  - 203 pictures are waiting in the review queue.
  - The AI describe pass has not started (0 runs).
- **No undo for auto-publish.** Auto-publish had no one-click undo, and `media_auto_publish` would re-publish any draft that met the rules, including one a person had set back to draft.
- **The recommender did not explain itself.** It gave no "why" for a suggestion, and it ranked logos and banners like product photos when the names matched. Onboarding and enrichment had no "search for a better picture" or "find similar".
- **The library had little structure.** /admin/media had one search box and status tabs, with no facets, collections, search log, or SEO / AI provenance on a picture's page.
- **Storefront image SEO.** The product page used the product name as the alt text and put only a bare `image` URL in the Product JSON-LD. The sitemap listed no images.

### Decisions

- **Navigation.** A "🔎 Review queue (N)" button sits in the /admin/media header, next to a "🗂️ Collections" button. A "← Back to media library" button sits on /admin/media/review and on /admin/media/collections.
- **Undo is reversible and never deletes.** "Undo auto-publish" sets the pictures back to draft with `publish_reason = 'auto-reverted'`, and "Redo" restores them. This works for all pictures or for one, on its page. Auto-publish never re-publishes an undone picture, or a picture a person un-published.
- **No embeddings and no pgvector for M6.** "Find similar" uses trigram name similarity, full text over the AI package text, and the same vendor, brand, strain and category. This costs nothing per query and uses the text the M4 pass writes. A vector model can be added later behind the same `media_similar` call if it is ever needed.
- **People stay in charge (AGENTS.md rule 3, D221 exception):**
  - bulk actions never overwrite a person's values;
  - "Re-describe" only refreshes AI-written fields;
  - attaching a picture to a product stays one human click in every search result.
- **Search log is best effort.** It never blocks a search and stores no customer data.
- **ImageObject only for the product's own photo.** A representative (fallback) picture gets neither the ImageObject nor a place in the image sitemap.

### As built

- **Migration `0354_media_library_m5_m8.sql`:**
  - `media_set_auto_publish(mode, ids)`.
  - `media_auto_publish` now requires `publish_reason` and `published_at` to be empty.
  - `media_similar(id, limit)` returns its reasons.
  - New tables `media_collections`, `media_collection_items` and `media_search_log` (service role only, RLS on, archive never delete).
  - `media_search_summary(days)`.
  - `media_library_health` adds auto_reverted, collections, searches_30d and zero_result_30d.
  - Comes with an editor-safe copy (hazards 0), a rollback, and the pg-check `scripts/recon/media-library-m5-0354-pg-check.sql`, added to POST_APPLY_CHECKS.
- **Pure cores (self-tests registered in run-pure-selftests):**
  - `src/lib/media/library-v2-core.ts`: facets, filters, AI/person badges, bulk steps, health tiles, collections, search log entries.
  - `src/lib/catalog/image-recommend-core.ts` v2: role penalty, why-chips, pack sizes, similar-reason labels, `rankSearchResults`, search scopes.
  - `src/lib/seo/image-seo-core.ts`: alt text, ImageObject, image sitemap.
  - `library-picker-core` hrefs now carry `lv` / `lsim`.
- **Server:**
  - `src/lib/media/library-v2-server.ts`: all reads paged with `.range()`, and they degrade when 0354 is missing.
  - `readImageSearch` in library-picker-server.
  - `loadOnboardingImageSearch` in image-memory-server.
  - `imageSeoForUrl` in image-resolver.
- **Actions** (`src/app/admin/media/library-actions.ts`): undo/redo, bulk v2, create/archive/restore a collection, add/remove a picture in a collection. Every action requires media.manage and writes an audit row.
- **Admin UI:**
  - /admin/media gets a facets sidebar with chips, the health dashboard (Undo / Redo, top searches) and the bulk v2 bar.
  - New /admin/media/collections page.
  - Each picture's page gets the SEO/AI fields with badges, provenance with per-picture undo, duplicates, similar pictures and collections.
  - The onboarding Images panel and the enrichment library picker get "Search in: This vendor / This brand / Everything", "Find similar" and why-chips.
- **Storefront:**
  - The product page alt text is `seo_alt`, then the library alt, then the name.
  - The Product JSON-LD carries an `ImageObject`.
  - `sitemap.ts` lists each product page's own photo.
- **Tests:** `tests/compliance/d221-m5-m8-media-finish.test.ts`. Migration pins are shifted to 0354. Factory-reset KEEP entries are added for the three new tables.

## D222 — Vendor menus: LeafLink connection is broken, and the logo fetch misses vendors whose logo is on their profile (2026-11-09)

### Owner request (verbatim; the LeafLink password is withheld from the repo on purpose)

> I need your help fixing a couple of things related to the vendor menu feature. Leaflink is not working, and the vendor logo fetch needs improving. The logo fetch works sometimes, but fails to fetch several. I go to their profile to see if it's there, and it is, in the same place as all the others that were fetched, so there is something funky happening in the code causing some to fail. Please log in to leaflink as me, get the data you need, the api, end points, whatever, and then fix the code so we can connect to them properly. Then work on fixing the logo fetcher so it can fetch the remaining logos I am missing. Clone the repo, read agents.md, the standing rules, recon the code, research the internet if needed, visit leaflink, report, then fix all issues. I have another agent working, so push all code to the repo, but do not merge it until I tell you it is safe to do so. Get work out of the sandbox, it is unstable. Follow the standing rules. Thank you. Leaflink username: stephen@greenwaymarijuana.com Password: [withheld]

Merge status: **do not merge** until the owner says it is safe (another agent is working on `main`).

### Findings (live LeafLink visit + code recon)

**LeafLink.**
- The worker searched brands through the internal `shop/products/` search, then grouped the results by brand. On that endpoint, `count` is always the full catalog total (4959) and `next` is set even past the end. The client therefore walked 10 pages, which took about 75 s. That went over the app's 45 s and 90 s timeouts, so LeafLink always looked broken.
- `_get(next_url, params=…)` also threw away the `next` URL's own query (httpx replaces it).
- The SPA actually lists brands through the content API: `api.leaflink.com/content/brands/listing`, with a Bearer Auth0 JWT plus `leaflink-version: 2022-10-31`. One call returns every brand in the network (37 brands), each with its **logo**.

**Logo fetch.** This is why some logos were missed even though they were "in the same place" on the profile:
1. The logo matcher was built without merged survivors and without `carried`, unlike the Vendor Menus page. Duplicate or merged vendor cards came out "ambiguous" or "other vendor", and the fetch refused a correct profile.
2. The vendor's already-known platform profile (snapshot or map ref) was never used. Each vendor was re-searched by name only.
3. GrowFlow's search is a "contains" filter. Long legal names and DBA variants found nothing.
4. Too few search terms were tried (only the display name and legal name).
5. One failed image download stopped the whole vendor, even when other good candidates remained.
6. LeafLink searches timed out and had no logo field.
7. The matcher was rebuilt for every vendor, and the bulk run had no survivor resolver.

### As built (branch `d222-leaflink-and-logo-fetch`, **not merged**)

**Crawler worker.**
- `leaflink_auth` captures the Bearer JWT at login, then re-logs in when the token is missing or expired.
- `leaflink_api.search_brands` reads the brands listing first: one call, with logos, about 4 s.
- The old product search is kept as a single-page fallback (limit 100).
- `merge_query()` fixes the dropped next-page query.
- The client re-logs in once on 401/403.
- Tests: 80 LeafLink tests pass. Pinned facts were refreshed in `crawler/docs/LEAFLINK_PINNED.md`.

**App: `vendor-logo-core.ts` (pure, 114 self-tests).**
- Same-business judging.
- Known-profile matching (refs and slugs).
- `logoSearchTerms`: known names, ours, aliases, brands and loose names.
- `candidateMentions` prefilter.
- `logoSnapshotsFromRows`.
- The LeafLink logo comes from the listing's `image`, never a product picture.

**App: `vendor-logo-store.ts`.**
- One match context per click, built exactly like the Vendor Menus page (survivors + carried).
- Snapshot and map reads use named columns, paged, and every `{error}` is read.
- Platform order comes from known profiles.
- GrowFlow and LeafLink are fetched once as full lists and judged locally.
- Searches are cached per click.
- It moves on to the next candidate when a download fails.
- An ambiguous result points the owner at **Link to vendor**.

**Locks.**
- The vitest floor was raised to 110, and D222 structural locks were added to `tests/compliance/d212-vendor-logo.test.ts`.
- The DB contract was regenerated; it is unchanged, since every selected column already exists in migrations 0124, 0125 and 0145.
- The narrow tsc and eslint report 0 errors.
- A full `next build` could not run in the 3 GB sandbox; run it in CI or locally before merging.

**To go live after merge.**
- Redeploy the crawler worker with `LEAFLINK_EMAIL` and `LEAFLINK_PASSWORD` set.
- Then run **Fetch all missing logos** again.
- Vendors outside the owner's 37-brand LeafLink network can only get logos from GrowFlow or Cultivera.

## D223 — Onboarding: after a batch lookup, expanding a product's AI box shows only the search bar, not everything the batch found (2026-11-10)

### Owner request (verbatim)

> Thank you. The other agent is finished. Will you review their work and make sure there is no collisions when merging the new code. Then I need you to help me enhance the onboarding page. After doing a batch lookup on a manifests products, the facts appear in the green ai box in the middle section above the recommended images. Bellow the images is another ai lookup button that lets me lookup that one product. If I do that, a big drop down appears to show all the data it found. The ai batch lookup shows multiple facts, but when I expand it, it only shows me the lookup bar again, and not all the facts it found. After a batch lookup, I want to be able to expand that box and see everything it found for that product. Everything about the way it works now is great, I just want to see the additional details the lookup found, shown to me like how the single lookup shows facts. I can pick and choose which to use and such. Please enhance the ai section on onboarding so I can see more detail like how the single lookup works. Follow the standing rules. Thank you.

Merge status: stacked on D222 (`d222-leaflink-and-logo-fetch`); **do not merge** until the owner says so.

### D223 — findings and as-built (merge status: stacked on D222, DO NOT MERGE until the owner says so)

Root causes (verified in code, not guessed):
1. The row's AI box got its batch findings only from the delivery's NEWEST lookup job. Rows that job skipped (already looked up in an earlier run, or a sibling lot/delivery of the same product) had no findings, so expanding showed only the search bar.
2. `AiLookupPanel` read `initialResult` once (`useState`), so findings that arrived while the batch auto-refreshed the page never reached the panel.
3. The green "Facts waiting for you" box had no way to open the full worksheet.

Fix:
- Pure `lookup-snapshot-core.ts` (`routeSnapshots`, `newestSnapshotsByDraft`, `newerSnapshot`, `snapshotKey`, `adoptBatchFindings`, `aiLookupAnchorId`, `seeFindingsLabel`), self-tests 74/0 (runner floor 74).
- `lookup-history-server.ts` routes the newest unexpired findings per row (its own first, else the same product's) from rows it already reads: no new query, named columns.
- The page picks the newer of the current-job and past findings. The AI Lookup box opens on the full worksheet (pick / edit / Save selected, same as a single lookup) and says when findings came from the same product.
- The panel swaps in newer batch findings as they arrive, unless the person ran their own search or edited the worksheet.
- The green box gets a "See all N facts the lookup found" link that opens and scrolls to the AI Lookup worksheet.
- Tests: `tests/compliance/d223-onboarding-batch-details.test.tsx`; r66 floor updated.

## D224 — Menu card fallback images: one picture per website category for cards with no photo (2026-11-10)

### Owner request (verbatim)

> I need your help to add a new page and feature to the back office in the admin dropdown menu. It is a menu card fall back image uploaded/ selector. I want to be able to set a fallback image to be used for products when one isn't specifically set to that products menu card yet. There should be one image per website category, when set, automatically shows on all cards in that category without a product image set. Clone the repo, read agents.md, the standing rules, and then recon the code so you know what and how to build it. Make sure it is connected everywhere it should be and that it works for all places needed. I have another agent working, so complete and push all work out of the sandbox, it is very unstable, but do not merge until I say it is safe to do so. The sandbox does not have enough memory, so scoped tsc only on changed and new files. Follow the standing rules. Thank you.

(Numbered D224 because the other agent's open branch already uses D223.)

### Findings

- Every menu card picture comes from `withResolvedImages` (image-resolver). Its ladder is: the product's own photo (exact, or S20 borrowed from the same product), then the older generic substitutes in `kb_image_substitutes` (brand, vendor, POS category, inventory type, global), then the built-in mockup.
- Those substitutes are keyed by POS categories and inventory types, not by the 21 website categories the shop lists. So the owner had no way to say "every Vapes card without a photo shows this picture".
- Card pictures show in these places:
  - the shop grid and `/menu/[category]` (ShopPage);
  - the home rails;
  - /specials;
  - the product page and its related rail. The related rail never ran the image resolver before, so its cards always showed the mockup;
  - the register info card (`/api/pos/product-image`);
  - the admin product page preview ("On the menu right now").
- The image sitemap and the product-page `ImageObject` already skip anything with `imageIsFallback`. The syndication feed only sends exact photos.

### Decisions

- New table `menu_card_fallback_images` (migration 0355). It has one row per website category: the category is the primary key and a check constraint limits it to the 21 values. Each row points at a `media_assets` picture.
- The ladder is now: own photo, then the owner's website-category fallback, then the older generic substitutes, then the mockup.
- The fallback uses the card's FINAL category, after the owner's per-product re-file. The re-file is applied first on the shop, home, specials and product pages. The register card and admin product page look it up per product.
- A fallback is always marked `imageIsFallback = true`. So it carries the "Representative image" badge, never becomes the product's `ImageObject`, and is never listed in the image sitemap. The syndication feed is unchanged (exact photos only).
- Public reads use one snapshot per minute, tagged `live-menu`. A save clears it at once through `revalidatePublicMenuSurfaces`.
- The page uses the `products.enrich` permission (the same as Knowledge Base → Fallback images) and sits in the Admin group of the nav.

### As built

- **Migration 0355** (`supabase/migrations/0355_menu_card_fallback_images.sql`):
  - RLS is on. Access is revoked from public, anon and authenticated; `service_role` gets select/insert/update/delete.
  - Deleting a picture from the library cascades and removes its fallback row.
  - It ships with a rollback and the PG check `scripts/recon/menu-card-fallback-0355-pg-check.sql`, which is registered in `POST_APPLY_CHECKS`.
  - It has an entry in MIGRATIONS_TO_RUN, the schema-tables snapshot is regenerated, the table is in the factory-reset KEEP list, and the db-contract is regenerated.
- **Pure core** (`src/lib/menu/menu-card-fallback-core.ts`): 38 self-tests, registered in `run-pure-selftests`.
- **Server file** (`src/lib/menu/menu-card-fallback-server.ts`): the snapshot, `withMenuCardFallbacks`, `menuCardFallbackUrlForProduct`, and the admin reads and writes. Database errors are classified (42P01 / PGRST205 / 42501).
- **Page** `/admin/menu-card-fallbacks` (Admin → Menu Card Fallbacks):
  - It has one row for each of the 21 website categories. Each row shows the current picture and how many live cards have no photo of their own.
  - Each row has three actions: Upload (byte-checked, saved to the media library), Choose from library (search, Product photos / All images) and Remove.
  - Every change writes an audit row (`menu_card_fallback.set` / `.cleared`) and keeps the media "Where used" ledger up to date.
- **Wired into:**
  - ShopPage (shop and category pages);
  - the home rails;
  - /specials;
  - the product page and its related rail;
  - the register info card;
  - the admin product page (the "Fallback: website category (Menu Card Fallbacks)" chip and a link);
  - the media "Where used" list;
  - a link on Knowledge Base → Fallback images.
- **Tests:** `tests/compliance/d224-menu-card-fallback.test.ts`. The migration pins are shifted to 0355.
- **To go live:** apply migration 0355 in Supabase.

## D225 — Menu card fallbacks: many pictures per category, and fallback cards rotate (2026-11-10)

### Owner request (verbatim)

> thank you. now lets enhance the fallback page some more. I want to be able to add many fallback images to the categories, so that the menu has a variety of images used. it should make it look better. and to really make it cooler, the cards with fallback images, should rotate images. that would be fun I think. please add these features for me. follow the standing rules. thank you.

### Findings

- D224 (migration 0355) made the website category the table's primary key, so each category could hold only ONE picture. Adding a second one replaced the first.
- Every public card surface already runs the same `withMenuCardFallbacks` overlay: the shop and category pages, the home rails, /specials, the product page and its related rail. So variety only had to be decided in that one place.
- All the card surfaces render through `ProductCardVisual`, which runs inside client components (`ProductCard`, `RelatedProductCard`). So a small client piece inside the card's picture box reaches every surface.
- The shop grid sends every product to the browser. Adding a list of URLs to every fallback card would grow that payload for each card, so the lists need to travel once per page instead.
- WCAG 2.2 SC 2.2.2 (Pause, Stop, Hide): content that moves or updates on its own, starts by itself, and sits next to other content needs a way to pause, stop or hide it. Pausing on hover or focus alone is not enough. Shoppers who ask their device to reduce motion should see no motion at all.

### Decisions

- **Migration 0356 (no new table):** `menu_card_fallback_images` gets an `id` primary key and a `sort_order`.
  - The same picture can appear only once per category (unique on category + picture).
  - Every row already saved stays, as the first picture in its category.
  - The cap is 12 pictures per category. It lives in the app (`MAX_FALLBACKS_PER_CATEGORY`), not in the database.
- **Variety:** each fallback card starts on a stable picture, chosen by a hash of the card's id, so a product keeps the same first picture from visit to visit. If that would match the fallback card just before it in the same category, it moves on by one. So two neighbouring cards never show the same picture. A single product (product page, register card, admin preview) uses the unadjusted pick.
- **Rotation:** only cards showing a category fallback rotate, and only when that category has two or more pictures. A product's own photo never rotates.
  - Each card cross-fades (0.7 s) to the next picture about every 6 seconds. A random-looking per-card delay of up to 3 seconds keeps the grid from changing all at once.
  - The next picture is downloaded before it is shown.
  - Timers run only while the card is on screen and the tab is visible.
  - It never runs when the shopper's device is set to reduce motion.
  - Every rotating card has a real pause / play button. It sits outside the product link, is reachable by keyboard and says whether it is pressed. One press pauses every card on the site, and the browser remembers it.
- **Payload:** the URL lists (only for categories with 2+ pictures) come from the same cached snapshot. The site layout sends them once per page through a small provider. The card item gains no new field, so the grid payload does not grow.
- **Before 0356 is applied:** the page and the website keep working with one picture per category, the same as D224. The page shows a banner asking for 0356.

### As built

- **Migration 0356** (`supabase/migrations/0356_menu_card_fallback_many.sql`):
  - It adds the `id` primary key, `sort_order` with a check (`>= 0`), a unique index on (category, picture) and an index on (category, sort_order).
  - It re-asserts RLS, the revoke from public / anon / authenticated, and the `service_role` grants.
  - Its comments have no apostrophes or semicolons, so no editor-safe copy is needed.
  - Rollback: `supabase/rollbacks/0356_menu_card_fallback_many.rollback.sql`. It keeps the first picture of each category and restores the 0355 shape.
  - PG check: `scripts/recon/menu-card-fallback-0356-pg-check.sql`, registered first in `POST_APPLY_CHECKS`. It proves:
    - an existing row survives the upgrade;
    - a category accepts many pictures and keeps their order;
    - a duplicate picture, an unknown category and a negative order are refused;
    - the cascade from the media library works;
    - the grants and RLS are in place;
    - the migration can be re-run, rolled back and re-applied.
  - The 0355 check now steps back through the 0356 rollback first. Both checks pass on PostgreSQL 15.
  - Also done: the MIGRATIONS_TO_RUN entry, the migration pins moved to 0356, and the schema-tables snapshot and db-contract regenerated. The factory-reset list is unchanged (no new table; `menu_card_fallback_images` is already KEEP).
- **Pure core** (`menu-card-fallback-core.ts`): `normalizeFallbackList`, `stableSlot`, `fallbackUrlForKey`, `fallbackRotationOrder`, `rotationStaggerMs`, `shouldRotate`, `parsePausedFlag`, `groupFallbackRows`, `movedOrder`, `roomFor` and `fallbackUsageField`. Page rows now carry a `pictures` list. Self-tests: 70 (registered at 70).
- **Server** (`menu-card-fallback-server.ts`):
  - The snapshot is now `v2` (a URL list per category).
  - `menuCardRotationLists` gives the layout its lists.
  - Writes: `addMenuCardFallbacks` (skips duplicates, stops at the cap), `removeMenuCardFallback`, `reorderMenuCardFallbacks` and `clearMenuCardFallback`.
  - Reads fall back to the 0355 columns when 0356 is missing (42703).
- **Page** `/admin/menu-card-fallbacks`:
  - Each category shows a numbered strip of its pictures, in rotation order. Each picture has move earlier / later, Open and Remove.
  - Upload takes several files at once. Every file is checked before any is uploaded.
  - "Add from library" adds to the list, and "Remove all" clears the category.
  - The page shows the count against the cap and a banner when 0356 is missing.
  - Every change is audited (`menu_card_fallback.set` / `.removed` / `.reordered` / `.cleared`, with the before and after lists). The media "Where used" ledger keeps one slot per picture (`image:<media id>`).
- **Card:** `src/components/menu/fallback-rotation/` holds `MenuCardRotationProvider`, `useRotationEnv` and `RotatingFallbackImage` / `FallbackRotationToggle`.
  - `ProductCardVisual` uses them only when `imageIsFallback` is set.
  - The first paint is the same `<img>` as before.
  - The fade is `.gw-fallback-fade-in` in `globals.css`, and it is turned off under reduced motion.
  - The provider is mounted in the site layout.
- **Tests:** a new `tests/compliance/d225-fallback-variety-rotation.test.ts`, and the d224 test pins now follow the new actions.
- **To go live:** apply migration 0356 in Supabase (after 0355).

## D226 — Online Orders board: register sales are not online orders; blind count review (2026-11-10)

### Owner request (verbatim)

> In the back office online orders page, it shows thousands of orders in history. Are all orders getting added to this table or is there a bug? I'm sure we have not had that many online orders.

> Thank you. Yes please build all of the features mentioned above including the filter and sort. Another thing I would like for you to do is log into supabase and look at last nights first blind count and then this morning second blind count. Are my employees doing something wrong or is there a bug in the logic? Follow the standing rules. Thank you!

### Findings (production, read only)

- 1,376 of the 1,388 `orders` rows since Nov 1 are register walk-in sales. Every register sale is written into `orders` on purpose: it is the sale of record for reprints, returns, CCRS and the books. But the POS sync never set `origin`, so each row took the default `greenway`, and the board treated it as a website order. That affected the list, the cards, the nav badge, the new-order feed and the cockpit.
- Real online activity since Nov 1 is 11 website orders and 1 Leafly copy.
- Invariant checked live: every register sale has `pos_client_uuid` (1,383 rows), and 0 rows have the POS note but no uuid.
- Nothing in money, CCRS or the books reads `orders.origin`. Customer insights already filters register sales out.
- Blind counts, business day 2026-11-09:
  - **Register 1 night (Larry Dee):** expected $305.95; blind close $1,367.10; second count $307.20 (Zachary Smith). The only real difference is the $20s: 57 entered at close, 4 at the second count. That is 53 twenties, or $1,060, which is exactly Register 2's witnessed ATM drop that night (53 x $20). The ATM load ($1,840) contains both drops, so no money is missing. This is a data-entry error at close, not a logic bug.
  - **Register 2 night (Angela Britton):** close $418.05; second count $418.30 (Stephen Benoit); expected $418.30. A one-quarter disagreement. Fine.
  - **Gap in the safety net (not changed, needs owner approval):** the close prompts a recount only when the count is far BELOW expected (D204a). A count far ABOVE expected is accepted without a prompt.

### As built

- **Rule:** `src/lib/orders/order-source-core.ts` decides what a register sale is: origin `register`, a POS uuid, or the POS note. It also holds the board's source filter (online / register / all). Self-tests are registered.
- **Store:** `listOrdersPaged`, `getOrderStatusCounts`, `getRecentOrderArrivals` and `getOrdersBoardSnapshot` take a `source`.
- **Board:** the Greenway panel gets a **Show** filter (Online orders, the default / Register sales / Online + register) next to **Sort by**. It is carried in the URL (`?source=`), kept when paging, and reset by Clear. Leafly and merch are untouched. The subtitle follows the filter.
- **Nav badge, new-order chime and cockpit:** these count online orders only.
- **POS sync:** writes `origin: "register"` on every new sale, retry included.
- **Migration 0358:** `orders_board_snapshot(p_limit, p_exclude, p_source)`. Read only, service role only. The app falls back to its own readers until it is applied.
- **Migration 0359:** lists, then relabels, the existing register sales from `greenway` to `register`. It is one column; nothing is deleted. It keeps an exact undo list (`orders_origin_backfill_0359`, no FK, factory reset KEEP).
- **Rollbacks, checks and docs:** both rollbacks; the PG check `scripts/recon/orders-source-0358-0359-pg-check.sql` (registered first); the MIGRATIONS_TO_RUN entries; migration pins moved to 0359; schema-tables regenerated.
- **Tests:** `tests/compliance/d226-orders-source.test.ts`.
- **To go live:** apply 0358, then 0359.

## D227 — CCRS weekly Sale upload: 2 rows refused "Cannabis Excise Tax does not equal 37% of Unit Price" (2026-11-10)

### Owner request (verbatim)

> Thank you. Let's build 1, 3, 4, and 5 first. I can use preprod to test if needed. It's always available. Complete all tasks. Break it up into slices. Push and merge often, the sandbox is unstable. Follow the standing rules. Thank you

(Items from the recon plan: 1 = exporter fix, 3 = triage hub knows the message, 4 = one-click re-send of refused rows, 5 = tests. Item 2, strict preflight, is not requested now.)

### Findings

- PREprod file `Sale_413541_20261110101609.csv` (1,332 rows): 2 rows were refused with `Cannabis Excise Tax does not equal 37% of Unit Price`.
- CCRS checks `round_half_up(37% × (Quantity × UnitPrice − Discount)) == CannabisExciseTax` exactly [G L1374, L1377] [FAQ L0153-L0160]. All 1,330 accepted rows pass this identity (0 mismatches).
- The exporter backed the tax out twice: UnitPrice = round(shelf/1.463) for one unit, but the line base and the excise came from round(qty × shelf/1.463). For 3 × $18.00 the printed row was 3 × 12.30 − 0.00 = 36.90 (37% = 13.65), while the excise sent was 13.66 (37% of 36.91).

### Decisions (slices)

- S1: one helper `ccrsSaleLineMoney` decides UnitPrice / Discount / taxes so the printed row equals the taxed base. When the shelf unit × qty is under the base, UnitPrice is lifted by at most 1¢ and Discount absorbs the rest. Used by the weekly Sale exporter and the return snapshot. Partial-return Updates now take excise as 37% of the printed remaining base.
- S3: the hub knows the message (known-messages list, playbook, triage rule, scoreboard next step).
- S4: a one-click "re-send refused rows" on an errored Sale file.
- S5: bible / audit docs, pins, mutation checks.

### As built

- **S1 (PR #1746):** `ccrsSaleLineMoney` / `ccrsPrintedExciseMinor` in `tax-base-core.ts`, used by `ccrs-sales.ts` and the return snapshot in `disposition.ts`. Partial-return Updates in `ccrs-sale-correction-core.ts` print excise as 37% of the printed remaining base. Test `d227-ccrs-sale-excise-identity` runs on the real sent and error files.
- **S3 (PR #1747):** the message is in `CCRS_KNOWN_MESSAGES` and `STRATEGY_PLAYBOOK` (fix-resend), with triage rule `excise_not_37pct`, a scoreboard next step and the verbatim guide/FAQ lines. The evidence error file was added to the s18b and s12c corpora.
- **S4 (PR #1748):** **Re-send refused rows** on an errored Sale file with refused rows (CCRS files panel). It uses the pure `ccrs-resend-refused-core.ts`, the paged store read `fileRowsWithState` and `resendRefusedRowsAction`.
  - It keeps only `rejected` rows, rebuilt by today's exporter, each one checked against the identity.
  - The file passes the verifier and the ledger self-check, is stored through the outbox and is audited.
- **S5 (PR #1749):** bible Part 04 A.22 and vocabulary #17, Part 09 D227, audit C2e, Part 03 regenerated, mutations M526–M532 (all killed). A test proves the waiting 2026-11-10 email now classifies as error-rows with exactly the 2 rows refused.
- **To test in PREprod:**
  1. Apply the waiting error email in the CCRS mail panel.
  2. Press **Re-send refused rows** on `Sale_413541_20261110101609.csv`.
  3. Download the new file, upload it, mark it uploaded, then apply the answer.
- No migration is needed.

## D228 — CCRS: the hand-made fixed Sale file was accepted, but the hub cannot apply its confirmation (2026-11-10)

### Owner request (verbatim)

> thank you. I uploaded the fixed file you supplied, but because it has a different file name, the back office rejected the success message and would not apply it to pass the final test. can you help me apply the success message so the system recognizes it. I tried renaming the file to match the original, but ccrs rejected it as its a duplicate. follow the standing rules. thank you.

### Findings (read-only, PREprod)

- `Sale_413541_20261110150000.csv` (2 rows, the D227 hand-made fix) was accepted by CCRS: confirmation email `d3f56f1b`, "Date Submitted: 11/10/2026 11:51:35 AM". The hub has no outbox file of that name (it was made by hand, not by the export), so Apply said "not a preprod outbox file". The owner then set the email aside.
- The renamed re-upload as `Sale_413541_20261110101609.csv` was refused by CCRS, "Duplicate Sale for Licensee", for both rows (email `8c963903`). That proves CCRS holds both fixed rows. CCRS never takes the same file name or the same data twice [BRIAN A29], so renaming can never work.
- The original file `Sale_413541_20261110101609.csv` is still `uploaded` (never answered). Its error email `2345db48` (2 rows refused) was set aside, not applied, so the hub still treats all 1,332 rows as unanswered.
- A set-aside email can never be reopened today: the 0282 guard allows `new -> applied | dismissed` once and nothing else.

### Decisions

- Never rename or re-send. CCRS already holds both fixed rows, so the hub has to learn about the file CCRS really took, under its real name.
- **Reopen with a reason.** A set-aside email can go back to `new` only with a written reason (10 or more characters). The old handled time, person and note are kept in an append-only `reopen_note`, so nothing is lost. An applied email stays final.
- **Adopt a hand-made file.** The owner attaches the exact bytes that went to CCRS. The hub checks the name (`Type_License_YYYYMMDDHHMMSS.csv`, the stamp equal to the Pacific time), the license, the verifier, the hash, CRLF, the header, the record count and the row width. It stores the file under that exact name, marks it uploaded at CCRS's own "Date Submitted", and only then applies the confirmation through the normal Apply path.
  - A name or bytes already stored is refused.
  - The monotonic stamp rule is skipped on purpose: the file already exists at CCRS.
  - The reason is logged as the pacing override.
- Both functions run as security invoker and are granted to service_role only. Both actions need settings.manage and are audited (`ccrs.mail.reopened`, `ccrs.file.adopted_handmade`).

### As built (branch `ccrs/d228-adopt-handmade-file`)

- Migration `0357_ccrs_adopt_and_reopen.sql` adds the reopen columns and the guard change, `ccrs_reopen_mail` and `ccrs_adopt_handmade_file`. Rollback is in `supabase/rollbacks/`. The PG check `scripts/recon/ccrs-adopt-reopen-0357-pg-check.sql` is registered first in POST_APPLY_CHECKS. The migration ran on a scratch PG15 with all 357 migrations and every post-apply check passing.
- Code:
  - pure `ccrs-adopt-core.ts`
  - store `adoptHandmadeFile` / `reopenCcrsMail`
  - actions `reopenCcrsMailAction` / `adoptHandmadeFileAction`
  - mail panel: **Reopen** in the Handled list, plus "CCRS accepted a file this system did not make" with **Adopt the file and apply**
  - error hints in `ccrs-lifecycle-core.ts`
- Test `d228-ccrs-adopt-reopen` plans the real evidence file `fixed/Sale_413541_20261110150000.csv`: 2 rows, clean, stamp 15:00 PT.
- **To do in PREprod (after the owner applies 0357):**
  1. In the CCRS email panel, Handled list, **Reopen** the error email for `Sale_413541_20261110101609.csv` (2 rows refused) with a reason, then press **Apply error file**. The original file closes with rows 80 and 185 refused.
  2. **Reopen** the success email for `Sale_413541_20261110150000_….csv` with a reason. Open "CCRS accepted a file this system did not make", attach `docs/ccrs-bible/evidence/2026-11-10-preprod/fixed/Sale_413541_20261110150000.csv` exactly as downloaded, give a reason, and press **Adopt the file and apply**. The file is stored, marked uploaded 11:51:35 AM, and closes as succeeded.
  3. Leave the "Duplicate Sale" email set aside. It is the expected answer to the renamed copy.

## D229 — Vendor intake: the Evergreen Herbal email (Manifest #M07825652483) did not make a manifest (2026-11-10)

### Owner request (verbatim)

> thank you. please now log into supabase and look for an evergreen herbal manifest we just now received. the system does not like the format they sent the info in. please look at the email as sent to us and forwarded to the vendor_intake@ address. I cant remember the error message it gave me. please harden the system so we can intake goofey invoices and manifests sent to us in some weird way/ format. follow the standing rules. thank you.

### Findings (read-only)

- `inbound_email_log` row `7e47e391-81ce-4293-b84c-a51a4beefc15` (resend, from Stephen, received 2026-11-10 21:07 UTC). It has 0 attachments and disposition `no_manifest`. The error the owner saw is this note: "no manifest attachment found — … manifest link found but PDF fetch failed (The link didn't return a PDF (it may be dead or an HTML page).); invoice link found but PDF fetch failed (…); coa link found but PDF fetch failed (…); … still missing after full harvest: transfer JSON, manifest PDF, invoice PDF, COA".
- The email (owner PDF, evidence in `docs/intake-evidence/2026-11-10-evergreen/`) attaches nothing. It gives four links: "Proforma Invoice", "CCRS Manifest" and "Lab Results" as Google Drive share links (`drive.google.com/file/d/<id>/view?usp=drivesdk`), plus "JSON link:" `https://evergreen-links.conflabs.com/?id=…`. 18 DOH COAs are also Drive links.
- Each link was checked by hand:
  - A Drive `/view` link returns Google's HTML viewer page. That is why every fetch said "didn't return a PDF". The direct download form (`drive.usercontent.google.com/download?id=…&export=download`) returns the real file, named in Content-Disposition.
  - Invoice: `Shipment Proforma Invoice M07825652483.pdf`, a real PDF.
  - Lab Results: `LabInfo.PDF`, a real PDF of about 17 MB.
  - **CCRS Manifest: `manifest_078256_20261109222938.csv`, not a PDF.** It is the official CCRS manifest CSV (19 items, driver Cory Barkley, plate D33571K, VIN 3C6MRVWG3RE154805). The system could never stage it from a link, because link fetches only accepted PDFs.
  - JSON link: `application/json`, "WCIA Transfer Schema" 2.1.0, transfer M07825652483, 19 items with names, prices and lab data. It passes the strict WCIA gate and parses to 19 lines. It was never fetched, because the link has no `.json`, no transfer-shaped path and no "Transfer Data Link" label (only "JSON link:", on its own line, with the URL lines below).
- A second bug: the log says "manifest link: <the invoice's Drive URL>". The labeled-link picker looks 60 raw characters on either side of an anchor. So the invoice anchor took the word "Manifest" from the next line ("CCRS Manifest:").
- A staging risk once both files arrive: the CCRS CSV stages with no vendor name, while the WCIA JSON has "EVERGREEN HERBAL". The duplicate guard (same number + same vendor) would therefore stage the same delivery twice.

### Decisions

- **Fetch documents, not just PDFs.** A link may give a PDF, a CCRS manifest CSV, any other CSV, or a JSON file. Each one is identified by its bytes, not its name or content-type. An HTML page (a viewer, a sign-in page, a dead link) is still refused, with a plain reason.
- **Share links become download links.** A Google Drive / Docs share link is rewritten to the direct download address (`drive.usercontent.google.com/download?id=<id>&export=download&confirm=t`). A Dropbox link gets `dl=1`. Folder links are never rewritten, because a folder is not one document. The file keeps the name the server gives it (Content-Disposition).
- **A bare "JSON link:" label counts as a transfer link**, even when the URL sits a few lines below it. The search stops at the next "Something:" label. Drive/Dropbox links and `.pdf`/`.csv` links are not taken as transfers. Safety is unchanged: the link must fetch, parse as JSON and pass the strict WCIA gate before anything stages.
- **Labels are read per line first.** The labeled-link picker now looks only at the anchor's own line first ("Proforma Invoice: <link>"). It falls back to the old 60-character window only when nothing is on the line. So the next line's "CCRS Manifest:" can no longer claim the invoice link.
- **One delivery, one draft.** When one email gives the same manifest number in more than one file, it is read once, from the richest file: WCIA JSON first, then a manifest PDF, then a generic file, then the CCRS CSV. The other files donate transport (fill-only-empty; conflicts become review warnings) and the vendor license. A warning names any lot one file lists and the other does not.
- **The checklist counts a CCRS CSV as the manifest.**
- Drafts only, as always: nothing activates stock. No migration, no new table or RPC.

### As built

- NEW `src/lib/inbound-email/odd-format-core.ts` (pure) contains:
  - `directDocumentUrl`, `filenameFromContentDisposition`, `looksLikeCcrsManifestCsv`, `sniffDocument`, `unusableReason`, `labelThenLinkUrls`, `JSON_LINK_LABEL` and `collapseSameDelivery`;
  - the self-tests `__runOddFormatTests`, registered in `scripts/compliance/run-pure-selftests.ts`.
- `src/lib/inventory/transfer-fetch.ts`:
  - `fetchTransferJsonOnce` and `fetchPdfBytes` apply the share→download rewrite.
  - NEW `fetchDocument` returns kind / base64 / text / the file's own name.
- `src/lib/inbound-email/resend-receiving-core.ts`: NEW `jsonLabeledLinks`, wired into both link extractors. `findLabeledLink` now runs same-line first, then the 60-character window.
- `src/lib/inbound-email/resend-receiving-fetch.ts`:
  - The first-pass and second-pass link fetches use `fetchDocument`, so a linked CSV/JSON becomes a text attachment that the normal strict parsers read.
  - Log notes now say e.g. "fetched manifest CSV from link (…)" or "manifest link found but fetch failed (…)".
- `src/lib/inbound-email/email-harvest-core.ts`: the CCRS CSV satisfies "manifest".
- `src/lib/inbound-email/inbound-store.ts`: `stageManifestsFromEmail` collapses same-number manifests before staging.
- Test: `tests/compliance/d229-odd-format-intake.test.ts` runs on the REAL Evergreen files in `docs/intake-evidence/2026-11-10-evergreen/`. It checks:
  - the "JSON link:" URL is found;
  - the invoice link is not taken as the manifest;
  - CSV + JSON → ONE manifest of 19 lines with plate D33571K;
  - a Drive CSV is fetched under its own name;
  - an HTML page is refused.
- Owner step after deploy: Receiving → Incoming (email) → Needs attention → **Try again** on the Evergreen Herbal row (M07825652483).

## D230 — Receiving: the Evergreen Herbal email said "successful" but made no manifest (2026-11-11)

### Owner request (verbatim)

> I went to receiving, incoming (email), needs attention, and then pressed try again. it says it was successful, but it did not create the manifest and add it to the receiving table. can you log in and let me know where it went or what I did wrong or if there is a bug there. follow the standing rules. thank you.

### Findings (read-only)

- `inbound_email_log` row `7e47e391-81ce-4293-b84c-a51a4beefc15` is unchanged since the D229 diagnosis:
  - disposition is still `no_manifest`, with no manifest;
  - `retry_count` is still 2, and `last_retry_at` is still 2026-11-10 22:07 UTC, which is before D229 deployed (production 037b0608 at 23:58 UTC);
  - the note is still the old "PDF fetch failed" text.
  - So no fetch ran after the fix.
- What happened, from `audit_logs`:
  - **39701 `inbound_email.resolve`** by michael@ at 2026-11-11 00:16:53 UTC, with reason `other` and note "new format". The **Resolved** button was pressed, not **Try again**. That button's message is "Marked Resolved. It is off the Needs attention list". The row left the list, which looks like success.
  - **39704 `inbound_email.find`** ("evergreen herbal"), with the result `found 2, onTable 2, retried 0, staged 0`. Find skipped the email because `retryInboundEmail` refuses a Resolved row ("This email was marked Resolved. It is closed."), and Find hides that refusal. Its message said "They are all on the table already. 0 made a manifest." "Found 2" is one email listed twice by the mailbox: there is one log row, and `sameEmailTwice` is not subtracted from onTable.
  - There are no `inbound_email.retry` rows.
- **The bug:** Resolved is one-way. Try again, Find and the 15-minute check all skip a Resolved row, and nothing on the page can reopen it or even show it. One wrong button press lost a real delivery, with no way back except the database.
- The D229 code itself works on this email. A dry run of the real links through the deployed code path found:
  - the "JSON link:" transfer;
  - the CCRS CSV as the manifest (not the invoice);
  - both fetched;
  - collapsed to ONE manifest, `M07825652483`, EVERGREEN HERBAL, 19 lines, wcia.
- No database trigger is on `inbound_email_log`. The `resolved_reason` check allows all-null, so a reopen needs no migration.

### Decisions

- **Reopen and try again.** A failure that was Resolved (and never made a manifest) can be reopened by a person with `inventory.manage`. Resolved is cleared with a compare-and-set on the exact `resolved_at` that was read, and only while `manifest_id` is null. Then the ordinary Try again runs at once. Its own compare-and-set, the delivery claim and the manifest dedupe key still prevent a double stage. Drafts only.
  - Each reopen writes the audit row `inbound_email.reopen`, with the old reason and note in `before`.
- **A "Marked Resolved" list** sits at the bottom of the Needs attention panel. It shows failures closed in the last 30 days (up to 25), with who closed them and why, and a **Reopen and try again** button on each.
- **Find tells the truth.** A Resolved match is no longer counted silently as "on the table". The result now says "… was marked Resolved, so it was not fetched again. Open 'Marked Resolved' below and press Reopen and try again."
- SOP-04 §4.4b gets step 4, and §4.4c one sentence. No migration.

### As built

- `inbound-reconcile-core.ts`: NEW `reopenEligibility` and `resolvedMatchNote`, and `LogRef.resolved_at`. The self-tests go from 126 to 131; both floors were bumped.
- `inbound-reconcile-store.ts`:
  - NEW `reopenInboundEmail` and `readResolvedRows`;
  - `AttentionView.resolved`;
  - `readLogRefs` now reads `resolved_at`;
  - `findAndIngest` notes Resolved matches.
- `actions.ts`: NEW `reopenInboundEmailAction` (requires `inventory.manage`, writes the audit row).
- The page passes `reopenAction`. `InboundAttentionPanel.tsx` has the "Marked Resolved" list.
- Tests: `fix-p3-2a-inbound-reconcile.test.ts` §6b (6 tests), run against the fake PostgREST:
  - it lists the Resolved row;
  - reopen undoes Resolved with the exact-`resolved_at` compare-and-set and stages on the same row;
  - a reopened email that still fails returns to Needs attention;
  - it refuses an open row, a row with a manifest, and a race;
  - Find names the Resolved match;
  - the wiring is in place.
- Owner step after deploy: Receiving → Incoming (email) → open "Emails that did not make a manifest" → **Marked Resolved (1)** → **Reopen and try again** on the Evergreen Herbal row.

## D226 (merge) — check PR #1745 is safe to merge, fix every issue, then merge (2026-11-11)

Owner, verbatim:

> "thank you. please check it is safe to merge, then merge it for me."

> "thank you. please fix all issues carefully and properly, then merge the pr for me. thank you."

What the check found:
- CI was green, but GitHub marked the PR as conflicting. `main` had moved 7 commits ahead since the PR was opened.
- Migration number clash: D228 (#1748) had already merged `0357_ccrs_adopt_and_reopen.sql`. D226 also used 0357, plus 0358.

What was done:
- Rebased the branch onto `main` (d766e4a8).
- Renumbered D226 only. D228's 0357 is untouched.
  - `0357_orders_board_snapshot_source` became **0358**.
  - `0358_orders_register_origin_backfill` became **0359**. Its undo table is now `orders_origin_backfill_0359`.
  - Both rollbacks moved with them.
  - The PG check is now `orders-source-0358-0359-pg-check.sql`.
  - Also updated: factory-reset KEEP, schema-tables, the MIGRATIONS_TO_RUN entries (D228's 0357 entry kept in full), and the migration pins. The gate now lists 0359 → 0358 → 0357 → …; s14/s15/s16 now pin 0359.
- `POST_APPLY_CHECKS` keeps both checks, D226 first.
- D228's test pinned its check to position `[0]`. It now checks membership (`toContainEqual`), like the other slices. Nothing else changed.
- Verified:
  - Real Postgres 15 with CI's Supabase bootstrap: all 359 migrations applied in order, and 0359 re-applied cleanly.
  - Both post-apply checks passed: `ORDERS SOURCE 0358 0359` and `CCRS 0357`.
  - 83 related test files pass (2,231 tests).
  - Pure self-tests pass, and eslint is clean on every changed file.
- Owner step after deploy: apply **0357** (D228, if not already applied), then **0358**, then **0359**.

## D231 — SOP-11 (first half): Merch Studio, Merch Inventory and the greenwaymerch.com setup (2026-11-11)

### Owner request (verbatim)

> thank you. I would like to now work on SOP #11, The Creative Studio & Merch Studio (banners, ads, garment graphics). I want you to first focus your attention entirely on the merch studio and merch inventory. I am very confused on how to use the merch studio. I do not know how to properly set up my printful and stripe accounts. I think the page and its tabs are fine, but it needs significantly more helpers and walk throughs and other hand holding types of features to make certain we use the feature properly. so this sop is meant to deep audit the whole merch studio and merch inventory branch so you can document everything for the sop as well as for making targeted enhancements and hardening. we should add as much help in this branch as possible. if there is a way to incorporate a step type feature, a move along type helper. first step, do this, done great, step two do this, good job its done, next step.... we need a printful store and stripe health maybe so we know when things break or go offline. strategize from your documentation and auditing how you plan on improving the whole process so it is supremely helpful. no code edits, just deep recon, audit, report, document, strategize, summarize. let me know what you find and your plan. write the full sop and add it to the repo and back office as a living doc, we will update it as we build from your roadmap strategy report. make sure you go slow and are meticulous with recon and reporting and documenting. leave no stone un turned. I want it to be very thorough. follow the standing rules. thank you.

### Findings (read-only)

- Read-only recon of every Merch Studio tab, the publish path, Merch Inventory, merch orders, Reports → Merch, the five Website → Merchandise editors, both feeds, and the whole `merch-site/` app (checkout, Stripe webhook, Printful webhook, order desk). Also read: the env usage in both projects, the finishing guide, the helpers, the concierge and the health patterns.
- Live probes on 2026-11-11:
  - checkout and the Stripe webhook answer **503**, so Stripe and/or the shipping settings are not set;
  - `https://greenwaymarijuana.com/api/merch-catalog` **308-redirects to www**. A cross-origin redirect drops the `Authorization` header (proven locally), so the shop's feed request reaches the back office without Token A and gets 404. **No published product can appear on the shop (F-11-1, S1).**
- 18 findings (F-11-1 … F-11-18 + F-11-C) and 18 gaps (G-76 … G-93).

### Decisions

- **SOP writing resumes** (it was paused by D75) for SOP-11 only. Merch first, as the owner asked; the Creative Studio becomes SOP-11 v2.0.
- **No feature code changed.** Only `docs/sop/SOP-11-merch-studio-merch-inventory.md`, its catalog entry (with a new **Marketing & Merch** shelf in `src/lib/sop-library/catalog-core.ts`, metadata only) and the program docs changed.
- **Owner action today (no code):**
  1. Merch project → add `MERCH_CATALOG_URL` = `https://www.greenwaymarijuana.com/api/merch-catalog` (and `MERCH_CONTENT_URL` = `https://www.greenwaymarijuana.com/api/merch-content`) → redeploy.
  2. Set `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` and `MERCH_SHIP_FLAT_CENTS`.
  3. Register the Printful webhook (SOP-11 S-10).
  4. Write down the Printful token's expiry date (form 8.1).
- The roadmap M-1 … M-8 (06 plan) is **PROPOSED**, waiting for the owner's go-ahead and answers Q-11-1 … Q-11-9.

### As built

- `docs/sop/SOP-11-merch-studio-merch-inventory.md` v1.0: a setup walkthrough S-1 … S-12 with a "you know it worked when" check per step; tokens A/B/C; both Vercel variable tables checked against the code; the first test order; every tab; inventory; orders, cancel and refund, and the 7-day holds; editors, reports and the ad; messages; troubleshooting; forms 8.1–8.4; a live status snapshot; findings, gaps, the Merch Health design (H-1 … H-19), the step coach design and the build order.
- SOP Library: a new **Marketing & Merch** shelf with the SOP-11 entry (`tests/compliance/sop-library.test.ts` green).

## D232 — SOP-11 roadmap approved: build everything M-1 … M-8; answers to Q-11-1 … Q-11-9 (2026-11-11)

### Owner request (verbatim)

> Thank you! I want to build all things, serious to not serious. The big to the small. Q1: owner/admin. Q2: yes, owner only and reason. Q3: yes. Q4: guidance first, but build the button too please and all that goes with it. Q5: I have these set in vercel already I think, I can’t remember. Q6: yes. Q7: I agree with you. Build the auto confirm too and all that goes along with it so it’s ready. Q8: 35% is fine. Q9: yes. Please complete two slices. Follow the standing rules. Thank you!

### Decisions

- **Scope:** every row of Phase M (M-1 … M-8), most serious first (*"serious to not serious. The big to the small."*). Two slices per message (*"Please complete two slices."*).
- **Q-11-1:** Publish to greenwaymerch.com is **owner/admin** (`merch.publish`).
- **Q-11-2:** the sample gate is a **hard block** with an **owner-only override and a reason**.
- **Q-11-3:** the shop health endpoint gets **its own token** (`MERCH_HEALTH_TOKEN`).
- **Q-11-4:** **guidance first**, and **also build the refund button** "and all that goes with it".
- **Q-11-5:** the owner believes `MERCH_SHIP_*` are set but is not sure, so Merch Health must show it.
- **Q-11-6:** yes, order samples to measure the estimated placements.
- **Q-11-7:** agreed (auto-confirm stays off until 20+ clean orders), and **build the auto-confirm controls** so they are ready.
- **Q-11-8:** minimum margin **35%**.
- **Q-11-9:** yes, the Creative Studio is next as SOP-11 v2.0.

### As built (slice M-1, this message)

- `merch-site/lib/feed-core.ts` (new, pure, 13 self-tests): `MAIN_SITE_ORIGIN` is `https://www.greenwaymarijuana.com`; `feedUrl()` moves a bare-host env value to www; `describeFeedAnswer()` turns a 3xx / 401-404 / 5xx into a plain message.
- `merch-site/lib/catalog.ts` and `site-content.ts` fetch with `redirect: "manual"`, so a redirect is reported (logged) and never followed without the token; `lastFeedStatus()` keeps the last feed result for M-2's health endpoint. `site.ts` re-exports the www origin.
- `merch.publish` (owner, admin) in `src/lib/auth/roles.ts`; both publish actions require it; the Publish button is greyed out with the reason for everyone else.
- Stale copy removed (G-91): the studio's "Slice 5" and "drop it in merch-site/catalog/" text, the README's "Adding a product (no code)" (Publish is now the normal way), the finishing guide's "don't add" `MERCH_CATALOG_URL`.
- Test: `tests/compliance/d232-merch-m1-feed-publish.test.ts`. SOP-11 v1.1.
- **Owner step:** none needed for the code fix beyond the merch project's automatic redeploy from `main` (its `vercel.json` deploys when `merch-site/` changes). The `MERCH_CATALOG_URL` variable, if set, may stay.

### As built (slice M-2, this message)

- **Merch Health** `/admin/merch-studio/health` (owner & admin, `settings.manage`): the 19 checks H-1 … H-19 from SOP-11 B.4, live on every visit, each Green / Amber / Red / Unknown with the fix and the SOP section. It has **Run check now** (saves a run, no email), the Printful token-expiry date (H-3), and the last 20 runs. It is linked from the Merch Studio header (**Merch Health**) and Helpers. Pure rules: `src/lib/merch/merch-health-core.ts`. Calls: `merch-health-server.ts`.
- **Shop** `greenwaymerch.com/api/health` (`merch-site/app/api/health/route.ts`) is behind its own `MERCH_HEALTH_TOKEN` (*"Q3: yes."*) and answers 404 otherwise. It reports presence flags, the Stripe key mode, the Stripe webhook endpoint, held cards, checkout and shipping parse, and the last feed result. It never returns a secret.
- **Daily:** the run rides the existing `/api/cron/platform-health` (no new cron). It saves to `platform_health_runs` (kind `merch_health`) and emails staff only when the set of reds changed, or on a Monday digest (claimed `merch-health:daily:<day>`).
- **Q5 answer path** (*"I have these set in vercel already I think, I can't remember."*): H-11 shows whether `MERCH_SHIP_FLAT_CENTS` is set and the amounts it parses to.
- Test: `tests/compliance/d232-merch-m2-health.test.ts`. SOP-11 v1.2.
- **Owner steps:** (1) make one random value of 32+ characters (`openssl rand -hex 32`); (2) add it as `MERCH_HEALTH_TOKEN` in **both** Vercel projects; (3) redeploy both; (4) open Merch Studio → Merch Health → Run check now; (5) type the Printful token's expiry date on H-3.

### As built (slice M-3a, request "Please work on M-3 through M-5.")

- **Setup & Launch** `/admin/merch-studio/launch` (owner & admin, `settings.manage`; *"Q1: owner/admin."*): 13 step cards (S-1 … S-12 and the test order T), each with what to do, done-when, copy buttons, links and the Merch Health checks that prove it. Proven steps go green by themselves (*"✅ Great, done!"*); manual steps take an owner tick. Progress bar and **Next:** line. Notes and dates saved in site setting `merch_launch_progress`. Rules: `src/lib/merch/merch-launch-core.ts`.
- Studio header: **Setup & Launch** and **Merch Health** buttons and *"Setup needs you: Step n"* from the last saved health run.
- **Form 8.1** printable at `/admin/merch-studio/launch/record`.
- Ticks and notes audited. Test: `tests/compliance/d232-merch-m3a-launch.test.ts`. SOP-11 v1.3.
- **Owner steps:** open Merch Studio → Setup & Launch and work down the cards; print the record at the end.

### As built (slice M-3b)

- **Product journey** above the Merch Studio tabs: Garment → Design (n ⛔) → Print files → Mockups → Sample approved → Price → Publish → On the shop → Stock synced, with a **Next step** line naming the one thing to do. Pills open their tab. Rules: `src/lib/merch-studio/merch-journey-core.ts`.
- **Tab strips:** *"You are here / Do this / Then →"* on every tab.
- Test: `tests/compliance/d232-merch-m3b-journey.test.ts`. SOP-11 v1.4.
- **Owner steps:** none.

### As built (slice M-5)

- **Re-publish keeps Hidden** (G-82): `upsertItem` keeps the item's status and its last Printful stock copy; the Publish message says *"It stays Hidden…"* when it is hidden.
- **Catalog version check** (G-88): `updateMerchCatalog` writes only if `site_settings.updated_at` is unchanged since the read; the loser gets *"Someone else changed the catalog - reload and try again."*
- **Print-file cleanup** (G-93): after a re-publish is saved, the previous `merch-print/<handle>/<nonce>/` PNGs are deleted (best effort, audited as `oldPrintFilesDeleted`).
- Test: `tests/compliance/d232-merch-m5-republish.test.ts`. SOP-11 v1.5.
- **Owner steps:** none.

### As built (slice M-4)

- Owner, verbatim (D232): *"Q2: yes, owner only and reason."*
- **Designs on the server** (G-79): table `merch_designs` (migration 0360, service role only, RLS on, no foreign keys, archive not delete); art copied to the private `merch-files` bucket (`art/<asset id>`); this browser's copy is the offline cache. Two computers can't overwrite each other (`rev` compare-and-set; the loser keeps a "(this computer)" copy). **Import design (.json/.zip)** on Design → Drafts.
- **Sample gate** (G-81): owner/admin approves the sample on Proof & Export with every checklist item and a photo; Publish is blocked until the sample is approved for that exact print; a changed print needs a new sample. **Owner-only override** with a typed reason (5+ characters), audited as `merch.sample_overridden`.
- Rules: `src/lib/merch-studio/merch-design-sync-core.ts` (43 self-tests). Test: `tests/compliance/d232-merch-m4-designs-sample.test.ts`. SOP-11 v1.6.
- **Owner steps:** apply migration `0360_merch_designs.sql` in Supabase (SQL editor). Then open Merch Studio once on the computer where your designs are, so they upload. Approve each sample (Proof & Export) before publishing.

### As built (slice M-6)

- Owner, verbatim (D232): *"Thank you. I will apply the migrations and set the env variables in vercel while you finish the last three slices."*
- **Register the Printful webhook from the app** (G-89): Merch Health → H-5 → **Check what is registered** (reads `GET /webhooks`, Token C hidden) then **Register / repair** (probes the shop with a harmless notice first; nothing changes at Printful unless the shop accepts Token C; sets all 5 events with every catalog garment watched; keeps other types). Owner/admin, audited `merch.webhook_registered`. H-5 re-checks it every morning.
- **Automatic stock** (G-83): `/api/cron/merch-stock` every 6 hours, plus Printful's `stock_updated` relayed by the shop to `/api/merch-stock` (catalog token; the back office re-reads Printful, never trusts the body). Audited `merch.stock_synced` by `cron:merch-stock` / `printful:stock_updated`.
- Rules: `src/lib/merch/merch-webhook-core.ts` (19 self-tests). Test: `tests/compliance/d232-merch-m6-webhook-stock.test.ts`. SOP-11 v1.7.
- **Owner steps:** add `PRINTFUL_WEBHOOK_TOKEN` to the **main** project in Vercel with the same value as the merch project; redeploy both; open Merch Health and press **Register / repair the Printful webhook**. No migration.

### As built (slice M-7)

- Owner, verbatim (D232): *"Q4: guidance first, but build the button too please and all that goes with it."* and *"Q7: I agree with you. Build the auto confirm too and all that goes along with it so it's ready."*
- **Held-card monitor** (G-84): the shop's `/api/health` lists each uncaptured card hold (order ref, age, amount); Merch Health H-15 names them; the morning run emails staff once at day 3 and once at day 5 per hold; the order page coaches Capture / Cancel with the exact Stripe link.
- **Merch alerts inbox** (G-85): the shop posts every owner alert to `/api/merch-alerts` (catalog token); table `merch_alerts` (migration **0361**); shown on Orders, the order page and Merch Health with **Acknowledge** (audited `merch.alert_acknowledged`). Email still goes.
- **Cancel and refund** (G-86): the order page's **Stripe half** card shows both halves and the Stripe link (guidance first). The button: **Refund in Stripe** / **Release the card hold**, owner/admin (`merch.refund`), typed order reference, through the shop's `/api/payments` (re-reads Stripe, fixed Idempotency-Key), audited `merch.payment_refund` / `merch.payment_release`.
- **Auto-confirm switch** (Q-11-7): Merch Health → H-19. Built and **left off**. ON is owner-only with a reason after 20+ fulfilled orders (counted live); OFF is owner or admin any time; audited. The shop reads it from the catalog feed on each order (a failed feed means drafts).
- Rules: `merch-payments-core.ts`, `merch-alerts-core.ts`, `merch-autoconfirm-core.ts`, shop `payments-core.ts`. Test: `tests/compliance/d232-merch-m7-holds-alerts-refund.test.ts`. SOP-11 v1.8.
- **Owner steps:** apply migration **0361_merch_alerts.sql**. For the refund button: make a new random value of 32+ characters and add `MERCH_PAYMENTS_TOKEN` with the SAME value to **both** Vercel projects, then redeploy both (without it the page shows the Stripe link only). Redeploy the merch project so it posts alerts and lists holds.

### As built (slice M-8)

- Owner, verbatim (D232): *"Q6: yes."* and *"Q8: 35% is fine."*
- **Pricing guard** (G-87, Q-11-8): no fixed $35. Publish starts empty, or at the last price used for that garment, and shows a suggested price (Printful cost, card fee, shipping gap, 35% minimum) with **Use it**. **Check Printful shipping** / **Fill both from Printful + Merch Health** read Printful's STANDARD rate to Washington (`POST /shipping/rates`) and the flat price from the last Merch Health run (H-11); a **Gap** line shows when the flat price is lower. Listings under 35% margin get a warning.
- **Help everywhere** (G-90): helpers on Merch Inventory and Reports → Merch; Printful, Stripe (merch) and Resend (merch) guides on Integrations; a merch concierge topic.
- **Studio-default placements** (G-92, Q-11-6): the 8 estimates are labelled "Studio estimate - awaiting sample measurement"; Garments has **Compare with Printful's print files** (`GET /mockup-generator/printfiles/{id}`). The numbers change only after the samples are measured.
- Rules: `fulfillment-core.ts`, `listing-package-core.ts`, `printfile-check-core.ts`, `merch-health-core.ts`. Test: `tests/compliance/d232-merch-m8-pricing-help-placements.test.ts`. SOP-11 v1.9.
- **Owner steps:** no migration, no new variable. Run Merch Health once so the studio can read the flat shipping. Measure the samples and send the sizes for the 8 placements.

## D233 — SOP-11 v2.0 (second half): Creative Studio, the Banner Design Studio (Branding) and scheduling (2026-11-11)

### Owner request (verbatim)

> Thank you. While I work on setting everything up, please work on the next sop. This one is for the creative studio, and the editor in the branding page and the scheduler. Recon and audit the code. Deep research the internet. Help me optimize, enhance, harden, make more powerful and easier to use, etc. it too should have significant help. I think it already has hover help, if there is more or other helpful handholding techniques, please implement them. Something I've found is incredible difficult to deal with is the overlay objects, text, objects, effects, etc. I build the banner or image, place everything where it looks good in the editor. Then I go to the website and all the overlay objects are not where I placed them exactly, so I have to go back and forth over and over till I get it right. If there are other inefficiencies and bottle necks, please address them. This is no code edits round. Just build a roadmap strategy with everything you need to stay on track with no drift. Anchor and pin lines. Document everything, record everything. Let me know what you find and what we plan to do about it. Follow the standing rules. Thank you.

### Findings (read-only)

- Read-only recon at `main@c384a5e6` of the Creative Studio (3 tabs, FLUX results, placements, actions), Branding (6 tabs, Saved banners, Save as picture), the Banner Design Studio (canvas, shell, 9 tabs, checks, every editor that mounts it), the public `DesignedBanner` and every page that mounts it, Website Sync preview and Move mode, and all scheduling (Schedule & Releases, the 5-minute cron, home-slide repeats/fallback/calendar, Shop slide and type-card windows).
- Live probes on 2026-11-11: the home banner frame is `clamp(200px … 360px)`, menu 200 … 280, specials 200 … 260 and 160 … 360, loyalty 200 … 360; the live `--font-heading` is the system stack; no home banner box sets its own font.
- **Why overlays move (six causes, SOP-11b Appendix B.2):** the studio has no site font variables (`admin/layout.tsx` L24–29) so "Site font" is Arial in the studio and the device font live (F-11-19); the studio draws `<div>`s where the site draws h1/h2/p (F-11-20); height and text size are fluid (`interpPx`) while positions are % (F-11-21: shape 3.91 at 1408 → 3.42 at 1024, headline +15%); only 1408 and 390 are ever previewed (F-11-22); banners mount at 1344 and up to 1920 (F-11-23: Shop at 1856 headline −24%); the picture crop shifts with the shape (F-11-32).
- 14 findings (F-11-19 … F-11-32 + F-11-C2) and 14 gaps (G-94 … G-107). Research: Figma constraints (Scale), MDN container units, NN/g contextual help, tooltips and instructional overlays, Contentful release preview, Sanity scheduled publishing, WAC 314-55-155.

### Decisions

- **No feature code changed.** Only `docs/sop/SOP-11b-creative-studio-banner-studio-scheduling.md` (SOP-11 v2.0), its SOP Library catalog entry (metadata only, `src/lib/sop-library/catalog-core.ts`) and the program docs changed.
- **Owner action today (no code):** follow SOP-11b §4.9 (name a web font on every banner text box; leave room; finish the phone layout; check in Website Sync at three widths; finish with Move mode). Consider a library web font for site headings (Q-11-18).
- Phase C (C-1 … C-8, 06 plan) is **PROPOSED**, waiting for the owner's go-ahead and answers Q-11-10 … Q-11-18.

### As built

- SOP-11b v2.0: map, Creative Studio (FLUX Image, FLUX Video, Midjourney), Branding, the Banner Design Studio (tabs, keys, undo), the interim placement procedure §4.9, the real-page check §4.10, scheduling §4.11–§4.14, messages, troubleshooting, advertising rules, a banner launch check form 8.1, the real banner widths §9.3, Appendix B (findings, six causes, the numbers, strategy, gaps, build order) and Appendix C (Q-11-10 … Q-11-18).
- SOP Library: the entry sits on the **Marketing & Merch** shelf.

## D234 — SOP-11b Phase C approved; slices C-1 … C-3 (2026-11-11)

### Owner request (verbatim)

> Thank you. I want to fix everything. Q-11-10: yes. Q-11-11: yes. Q-11-12: yes. Q-11-13: yes. Q-11-14: warn with tick. Q-11-15: I agree with your recommendation. Q-11-16: yes. Q-11-17: I approve and agree. Q11-18: yes, setting not code. Please complete 3 slices. Return back with a summary report. Follow the standing rules. Thank you!

### Decisions

- **Phase C (C-1 … C-8) is APPROVED, in that order** (Q-11-17: *"I approve and agree."*). This message builds **C-1, C-2 and C-3**.
- **Q-11-10** (*"yes"*): new banners use **Scale mode**. Existing banners keep today's look and switch only when the owner presses **Switch to Scale** (with a before/after).
- **Q-11-11** (*"yes"*): Scale mode keeps a separate **Phone layout**.
- **Q-11-12** (*"yes"*): the Shop banner is capped at **1408 px**, centred, like home.
- **Q-11-13** (*"yes"*): Scale-mode text has a **12 px floor**, with a Checks warning.
- **Q-11-14** (*"warn with tick"*): the advertising check warns and needs a picture tick (C-8).
- **Q-11-15** (*"I agree with your recommendation."*): a dismissible "New here? 60-second tour" strip, re-opened from **?** (C-6).
- **Q-11-16** (*"yes"*): Shop slides and type cards get repeats and fallback (C-7).
- **Q-11-18** (*"yes, setting not code"*): the owner picks the site heading font in **Branding → Fonts**. No code.

### As built (slice C-1)

- **Studio = website fonts** (G-94, F-11-19): the five studio routes' segment layout (`StudioRulesLayout.tsx`) now reads `site.font.heading` / `site.font.body` with `getContentValues`, the same blocks and the same `fontStack` defaults as `src/app/(site)/layout.tsx`. It also adds the @font-face for an uploaded site font. The canvas container gets `--font-heading` / `--font-body` and the body font (`StudioSiteFonts.tsx`, `studio-fonts-core.ts`).
- **Same tags** (G-95, F-11-20): each canvas text box is drawn with the website's tag for its role: h2 for the headline, p for body text, span for the badge (`roleInfo(b.role).html`; the same table `DesignedBanner.tsx` uses). A headline on "Site font" now takes the Heading font in the studio too. The margin is reset by `boxStyle` (`margin: 0`), so the tag adds no space.
- **System default warning:** a new Checks message (`DEVICE_FONT`) appears when a visible text box ends up in System default on the website (the box is set to it, or it is on "Site font" and the site font is System default). It never blocks. Without the site fonts (outside the studio routes) nothing changes.
- **The website is untouched.** Test: `tests/compliance/d233-creative-c1-fonts-tags.test.ts`. Pure self-tests: `__runStudioFontsCoreTests`, plus the new `banner-design-core` cases. SOP-11b v2.1.
- **Owner steps:** no migration, no new variable. Q-11-18: open **Branding → Fonts** and pick a Heading font (and a Body font) instead of System default. While the site is on System default, the studio shows the Checks warning on banner text.

### As built (slice C-2)

- **Width slider with real stops** (G-97, F-11-22): under Computer / Phone the studio has **Banner width** (320 … 1920 px) and one-tap stops for the widths the site really shows. These are 1408 (home and Shop), 1344 (Specials and Loyalty), 1216 (1280 laptop), 960 (1024 laptop), 770 (tablet 834), 398 / 358 / 328 (phones 430 / 390 / 360). **Reference** goes back to today's 1408 / 390 view. At a width the canvas lays out with the website's own sizing (`canvasRefPx` → `fluidPxAt`, the same math as `interpPx`), so the height and text sizes are what visitors see there. Below 768 the phone layout applies, like the site's container query, and moves write that layout. Cards keep their own shape, so they have no slider. (`studio-widths-core.ts`, `WidthBar.tsx`, `BannerStudio.tsx`, `StudioCanvas.tsx`.)
- **Check on the real page** (G-98, F-11-24): the same bar links to **Website Sync → Live preview** at the editor's page (home `/`, Shop `/menu`, Specials, Loyalty, other pages). It opens at the matching size (Phone, Tablet under 1100, else Desktop) with **Move mode on** (`?tab=preview&path=…&device=…&move=1`; `website-sync/page.tsx`, `WebsiteSyncPreviewPanel.tsx`, `PreviewFrame.tsx`). It shows the last saved draft. Branding has no single page, so it has no link.
- Nothing changes on the website. Test: `tests/compliance/d233-creative-c2-widths.test.ts` (fluidPxAt = interpPx at every stop; no width = today's reference size). Pure self-tests: `__runStudioWidthsCoreTests`. SOP-11b v2.2.
- **Owner steps:** none. Try the stops before publishing; use **Check on the real page** for the last few pixels.

### As built (slice C-3)

- **Scale mode** (G-96, F-11-21; Q-11-10 *"yes"*, Q-11-11 *"yes"*): a banner can carry `frame.scale: true`. Then the frame keeps the shape of the design (1408 × computer height; 390 × phone height, as `aspect-ratio`), and text and button sizes are container units of that design (`banner-design-core.ts` `sizingOf`, `dualSize` → `--gs-*`, `frameStyle` → `--gs-ar-*`). Everything grows and shrinks together, like a picture, so items stay where they were put at every width. The phone sizes and shape swap in with the same container query as the phone layout (`globals.css`, `@container gwb (max-width: 767px)`), so the Phone layout stays separate. The studio canvas uses the same shape at every width (`studio-widths-core.ts` `canvasRefPx`).
- **New banners start in Scale** (Q-11-10): the shared editor shell wraps every new design in `withScale` (`BannerEditorShell.tsx`). Cards keep their own card scaling. **Existing banners are unchanged** until the owner presses **Switch to Scale…** in the studio. That opens a before / after at 1856, 960 and 328 px. **Switch back to fixed sizes** (or Undo) restores the old design exactly (`ScaleSwitch.tsx`, `withScale` / `withoutScale`).
- **12 px floor + Checks warning** (Q-11-13 *"yes"*): Scale text is `max(12px, …cqw)` (a box designed smaller keeps its own size as the floor), and buttons are at least 28 px tall. Checks shows *"Scale mode: N text boxes get smaller than 12 px on a tablet (770 px banner) or a 360 phone (328 px banner) …"* (`SMALL_TEXT`, `smallScaleBoxes`).
- **Shop banner capped at 1408 px, centred** (G-100, F-11-23; Q-11-12 *"yes"*): `ShopBannerCarousel.tsx` uses `max-w-[88rem]`, the same as the home banner (`Hero.tsx` L96). The rest of the Shop page keeps `--shop-max`.
- **Existing banners render exactly as before** (B.5): a stored design without the flag is sized "fluid", and its styles are byte-identical to the pre-C-3 call (test `tests/compliance/d233-creative-c3-scale.test.ts`). Pure self-tests: new `banner-design-core` cases (180 total) and `studio-widths-core` (22). SOP-11b v2.3.
- **Owner steps:** no migration, no new variable. For each existing banner you want to stop "moving", open it, press **Switch to Scale…**, compare, then **Switch to Scale** and save. The Shop banner is now no wider than the home banner on big screens.

### As built (slice C-4)

- **Drift guard** (G-99, F-11-25): a compliance test renders the real website banner (`DesignedBanner`) and the real studio canvas (`StudioCanvas`) for five fixed designs (fixed sizes and Scale, with and without a Phone layout, a turned badge, small text) and compares the frame height and every text box and button (left, top, width, text size) at every width stop: 1408, 1344, 1216, 960, 770, 398, 358, 328. They must agree within 1% of the width (`tests/compliance/d233-creative-c4-drift-guard.test.tsx`). Cards are compared at the card reference in both layouts. The test also proves it catches a moved item, and that its phone swaps are exactly the `globals.css` rules. CI has no browser, so the guard evaluates the exact inline CSS both components emit with a small CSS evaluator (px, cqw, %, em, calc, clamp, min, max, var; `studio-drift-core.ts` `cssPxAt`) instead of a Playwright run. The test header explains why.
- **Checks at every width, phone included:** the Checks tab and its counter now use `checkAllWidths` (`WarningsPanel.tsx`, `BannerStudio.tsx`). That is the old checks plus a new message (`AT_WIDTHS`) when text or a button runs past the bottom or right edge, or two items might overlap, at any stop. The message names the widths, for example *"The Subhead runs past the bottom of the banner at 398, 358, 328 px wide, so visitors at that size see it cut off. …"* and *"The A and the B might overlap at 398, 358, 328 px wide. Look at that width (Banner width bar) and move one."* Overlaps the old check already reports are not repeated. Text height is an estimate (letters × size), so it warns and never blocks.
- Nothing changes on the website. Pure self-tests: `__runStudioDriftCoreTests` (19). SOP-11b v2.4.
- **Owner steps:** none. If Checks names widths, press that stop on the Banner width bar and fix it there.

### As built (slice C-5)

- **Picture shape per placement** (G-101, F-11-32): the studio's **Picture & shade** tab has a **Picture shape** box. It gives the picture size that fits THIS banner at every width the site shows, worked out from the banner's real shape at each width stop (`picture-shape-core.ts` `pictureAdvice`, using the same `canvasRefPx` layout as the canvas). It shows one picture for computers and phones (the tallest shape, so wider widths only trim the top and bottom), plus computer-only and phone-only sizes. Example: a Scale hero (1408 × 260, phone 390 × 200) gets *"2400 × 1234 px (1.95:1)"* for both, instead of the old 1600 × 560 for every slot. After a picture is picked, the box says how it fits, for example *"… wider than this banner on a phone, so phones cut about 32% of its width …"*.
- **Upload hints follow the design:** when a placement has a studio design turned on, its Canva size hint shows **Fits this banner** (`specForDesign`). This covers the home carousel slides, page / home sections, the Shop banner and the Loyalty hero (computer and phone pictures), and the Specials day cards. With no design, the hint is exactly the old one.
- **Safe-area overlay:** the focus-point picture shows a dashed clear box. It is the part of the picture that shows at EVERY width of the current layout (computer or phone), with the site's exact crop (cover, focus point, zoom around the focus, flips; `visibleWindow`, `safeArea`). The parts cut at some width are dimmed.
- **Crop-edge hint:** *"The picture is cut close to the focus point (on the left) at 398, 358, 328 px wide, so a subject bigger than a small spot may be cut off. Zoom out, move the focus point, or use a picture shaped like the banner (see Picture shape)."* (`cropEdgeHint`; the cut is within 15% of the visible part from the focus point). A picture's own edge is not a cut.
- Nothing changes on the website. Test: `tests/compliance/d233-creative-c5-picture-shape.test.tsx`. Pure self-tests: `__runPictureShapeCoreTests` (28). SOP-11b v2.5.
- **Owner steps:** none. For new art, make it at the size in **Picture shape** and keep the subject inside the clear box.

### As built (slice C-6)

- **Help inside the Banner Design Studio** (G-106, F-11-31; Q-11-15 *"I agree with your recommendation."*):
  - **Tooltips** on the nine tabs, 🖥 Computer / 📱 Phone and the AI button. They show on hover AND keyboard focus, and the words are linked to the control with `aria-describedby`, so a screen reader reads them too. Esc hides one (`StudioHelp.tsx` `Tip`; words in `studio-help-core.ts` `TAB_HELP`, `CONTROL_HELP`).
  - **The ? sheet:** press **?** in the studio (not while typing) or the **? All keys & tour** button. It lists every key (`STUDIO_SHORTCUTS`, 14 rows) and replaces the long one-line shortcut guide. It links to the new helper.
  - **First-use tour:** a strip *"👋 New here? Take the 60-second tour of the studio."* with **Start the tour** and **Hide (press ? to see it again)**. Six short cards (`TOUR_STEPS`); hidden once dismissed (this browser, `gw-studio-tour-dismissed`).
  - **"Make a banner" step strip:** Picture → Text → Phone → Check → Publish. Each step gets a ✓ when done; the next one is gold; click a step to jump to its tab (Phone switches the layout; Publish scrolls to the editor's buttons below). Check shows *"(n to look at)"* (`makeBannerSteps`).
  - **Empty states:** Text, Buttons and Layers now say what to do when there is nothing there.
  - **Helper and concierge:** a new helper **"How the Banner Design Studio works"** (`banner-studio`, Website: Cannabis) and three concierge topics: `banner-studio`, `branding`, `content-schedule`.
- **Save to brand name dialog** (G-107, F-11-30): **Save this design to brand banners** opens a small dialog instead of the browser prompt box. The name starts as the headline's first line (else "Saved banner"); an empty name or one over 80 characters is explained; a name already used gets *"A saved banner already has this name. Saving adds another one; it does not replace it."* (`BrandNameDialog.tsx`; rules `suggestBrandName`, `brandNameError`, `brandNameNote`).
- Nothing changes on the website. Test: `tests/compliance/d233-creative-c6-help-name-dialog.test.tsx`. Pure self-tests: `__runStudioHelpCoreTests` (22). SOP-11b v2.6.
- **Owner steps:** none. Open any Design Studio and press **?** for the keys and the tour.

### As built (slice C-7)

- **One schedule everywhere** (G-102, F-11-26; Q-11-16 *"yes"*):
  - **Shop banner slides** and **type cards** now have the same schedule as home slides: start/end, **Repeat on** days, **Each day from / until** hours, and a **Fallback** tick (*"shows only when no other slide is live … Its own schedule is ignored."*). A summary line shows, for example *"Summary: Every Fri, Sat · 16:00–21:00"* (`ScheduleRepeatFields.tsx`; rules in `schedule-everywhere-core.ts`, using the home slides' `banner-schedule-core.ts`). Times are store time (Pacific).
  - **Fixed on the website:** the public Shop banner now applies each slide's schedule and the fallback rule (`shop-carousel-store.ts`, `pickLiveShopSlides`). Before this it showed every published slide, whatever its start/end said. Type cards also use the fallback rule. Staff preview still shows everything.
  - **Calendars:** the month calendar (⚠️ on days where 2+ start) is now also on the **Shop Banner** page, the **Type cards** tab, and on **Schedule & Releases** (**Calendars**, one per area; a chip opens that item).
  - The **Loyalty** and **Specials** banners have their own group in the Schedule a change picker: *"Loyalty & Specials banners (publish only)"*.
  - Old slides and cards are stored exactly as before until a repeat or fallback is used (a test proves it). No migration.
- **Preview as of** (G-103, F-11-27): on Schedule & Releases, pick a date and time (Pacific) and press **Show**. It lists which home slides, Shop slides and type cards will be showing then, and why the others are not. Every scheduled change and timed release before then is counted, in order (a Go live uses the saved draft); releases with no time yet are listed as **Not counted** (`previewAsOf`; `schedule/AsOfSection.tsx`).
- The helper (Shop banner, Schedule & Releases) and the concierge `content-schedule` topic now say this. Test: `tests/compliance/d233-creative-c7-one-schedule.test.tsx`. Pure self-tests: `__runScheduleEverywhereCoreTests` (23). SOP-11b v2.7.
- **Owner steps:** no migration, no new variable. **Check your Shop banner slides once:** any slide with an end date in the past now comes down from the Shop page (it used to stay up). If you want one slide to show whenever nothing else is scheduled, open it and tick **Fallback slide**, then Publish.

### As built (slice C-8)

- **Creative Studio → Use in a banner** (G-104, F-11-28): under every finished FLUX image there is **Use in a banner…**. Pick the banner (Shop banner, Home main banner, Home Types/Brands/more, Loyalty top banner, Specials top hero or Today's Deal banner, Vendors, About, FAQ, Locations, Price Match) and press **Open the banner editor →**. The editor opens with the picture waiting: press **Use the Creative Studio picture here** on the slide or banner you want, then **Save draft** and Publish as usual.
  - Every banner editor also has **✨ Make a picture for this banner (W × H px)**. It opens the Creative Studio at that banner's real picture size (its design's picture shape, or the slot's size, fitted to FLUX's 4 MP limit) and picks that banner and slide for you in **Use in a banner** (`BannerHandoff.tsx`, `flux/UseInBanner.tsx`, `ad-check-core.ts`).
- **Advertising check** (G-105, F-11-29; Q-11-14 *"warn with tick"*):
  - Next to Publish, every banner editor (Shop slides, home slides, page sections, Loyalty, Specials, About side panel, Type cards) shows **Advertising check (WAC 314-55-155)**. It lists banned words found in the banner's words (for example *candy*, *kids*, *cure*) and words worth a second look (for example *best*). It only warns. Prices and sale words are not flagged.
  - **Publish stays off until you tick "I checked the picture for minors appeal"** (no word check can see a picture). On Type cards the tick turns on **Save Type Cards**, because saving publishes them.
  - Scheduling a banner to **Go live** (on the editor's Schedule strip, the Schedule & Releases page, or adding it to a release) needs the same tick; the server refuses it otherwise. **Come down** never needs it. FAQ questions and page wording do not ask.
  - The Creative Studio (image and video) adds *"Advertising check: …"* warnings for the same words in your prompt.
- The concierge (`image-generator`, `banner-studio`) and the Creative Studio helper now say this. Test: `tests/compliance/d233-creative-c8-use-in-banner-ad-check.test.tsx`. Pure self-tests: `__runAdCheckCoreTests` (30). SOP-11b v2.8.
- **Phase C is complete** (slices C-1 to C-8). There are no further slices.
- **Owner steps:** no migration, no new variable. Before each Publish (or Go live schedule) of a banner, look at the picture and tick **I checked the picture for minors appeal**. Read any ⚠ advertising warnings and change the words if they apply.

## D235 — "Please help me get the merch health token issue resolved"

Owner (verbatim): *"I have properly set the "MERCH_HEALTH_TOKEN" in both projects with the same value for both. … Please recon the code and fix it if there is something blocking the two systems from communicating from the merch health token not being read or accepted."*

### As built (D235)

- **What was wrong (F-11-19):** nothing in your token. The **merch project has not deployed since 2026-10-18**. Its build rule (`merch-site/vercel.json`) only looked at the **last** commit of each merge, and that is always a docs-only "PR number" commit, so Vercel skipped every merch build: M-1 … M-8 never reached greenwaymerch.com. The live shop has **no `/api/health` at all**, so it answers the website's "page not found" to every token, right or wrong. Proof from outside: `/api/health` and `/api/payments` return the HTML 404 page, and the shop still links the old bare `greenwaymarijuana.com` address that M-1 changed.
- **Fixed:** the shop's build rule now compares with the last successful deploy and builds whenever it is unsure (`merch-site/scripts/vercel-ignore.sh`). Merch Health now says *"The shop's live build has no /api/health at all … The token is not the problem"* with the redeploy steps, instead of blaming the token. The main project now trims spaces or line breaks from `MERCH_HEALTH_TOKEN`, as the shop always did.
- Test: `tests/compliance/d235-merch-shop-deploys.test.ts`. Pure self-tests: `__runMerchHealthCoreTests` (28). SOP-11 v1.10.
- **Owner steps (once):** Vercel → the **merch** project → **Deployments** → **Create Deployment** → `main` → **Create** (or open the newest main deployment, even one marked Canceled or Ignored, → ⋯ → **Redeploy**). When it says **Ready**, open `https://greenwaymerch.com/api/health` in a browser. The short text *Not found* is right (it means the token check is now there); the big shop "page not found" page means it is still the old build. Then Merch Studio → Merch Health → **Run check now**. Expect the Stripe checks to stay red until the Stripe keys are set. This first deploy also brings M-1's feed fix, so published products can reach the shop.

## D236 — Newsletter, blog, culture and AI marketing content: recon, audit, SOP-22 and roadmap (2026-11-12)

### Owner request (verbatim)

*"Thank you. Let's move on to the next sop. I want to now work on the newsletter, blog, culture, and other misc marketing and advertising. I want extensive ai help building marketing and advertising content. We will send a newsletter out every Sunday. I want the ai to create blog and culture content. Blog content can be new vendors joining the product line up, or fresh product drops from last week, or show casing our top reviews from Google, or if we tell it we are having a special sale, or a vendor day, or a holiday, etc. the ai should have no problem using all the data from the back office system and the internet to create simple blog posts with captivating headlines and images from the media library. Culture should be current events, cannabis news, state and federal, highlighting achievements from vendors and their specific strains or products, medical benefits, etc. we will create the newsletters, but I want to make sure we have a canvas to build the newsletters. We have everything we need I believe already built, it's just a matter of now tweaking it so it can be used to create professional and outstanding content. Please recon and audit this area and record and document everything you find. Write up the sop at the same time recording everything that needs fixing and enhancing and hardening. Create a roadmap strategy. No code edits. Follow the standing rules. Thank you!"*

### Findings (read-only)

- Verified at `main@a4ccd7cb`. Written as `docs/sop/SOP-22-newsletter-blog-culture-marketing.md` (v1.0). Full findings in 03 (`F-22-1` … `F-22-20` + `F-22-C`): 2×S1, 10×S2, 7×S3, 1×S4.
- **S1 F-22-1:** the newsletter email footer says only *"For adults 21+. Keep out of reach of children."* (`src/lib/cms/newsletter-send-store.ts` L231–236). WAC 314-55-155(7) requires all four warnings in every non-outdoor ad, and the app's own campaign planner already requires them for the newsletter channel (`src/lib/marketing/campaign-rules-core.ts` L45–50, L78–96).
- **S1 F-22-14:** "medical benefits" culture content collides with WAC 314-55-155(2)(a)(vii) (no statement that cannabis has curative or therapeutic effects). There is no health-topic guard beyond the general wording check.
- **S2:** no `List-Unsubscribe` header (F-22-2); the broadcast runs inside one request, one email per call (F-22-3); bounces and complaints never suppress (F-22-4); blog **Scheduled** never publishes (F-22-5, `content-schedule-core.ts` L32–38); saving a newsletter post without a new PDF erases its PDF (F-22-6, `blog-store.ts` L215–233); no newsletter canvas (F-22-8); no Sunday cadence (F-22-9); the AI writer only sees title, category and topic (F-22-10, `ai-blog.ts` L35, L85); no "this week" facts feed although the data exists (F-22-11); no culture news desk (F-22-13).
- **What already works (F-22-C):** blog CRUD with AI draft, SEO and alt text and compliance flags; Send Center with test send, confirm tick, audit and cooldown; Resend webhook stats; unsubscribe page; marketing strategist, idea notebook and campaign planner; Regulatory Watch (WSLCB feed); grounded web search in the AI provider; the media library picker; the audited 5-minute schedule.

### Decisions

- **No feature code changed** (owner: *"No code edits."*). SOP-22 v1.0 and the ledgers only; SOP-22 is registered in the SOP Library (`catalog-core.ts`).
- Gaps `G-108` … `G-120` and **Phase N (N-1 … N-10) PROPOSED** in 05 and 06; the owner approves or reorders. Recommended start: N-1 send hardening (the S1 warnings).
- Owner questions `Q-22-1` … `Q-22-9` (SOP-22 Appendix C): medical content, Google reviews, who may broadcast, Sunday time and automation, canvas vs Canva, AI web search, where Culture lives, prices in AI posts, vendor claims.
- **Owner interim actions (until N-1):** put all four warnings in every Canva newsletter design at ≥10% of the largest type size; re-upload the PDF every time a newsletter post is saved (or check the Send Center afterwards); do not use **Scheduled** on blog posts, publish by hand; after each send, opt out hard bounces and complaints by hand; keep health topics to cited reporting with no product links and no claims.

## D237 — Phase N approved; culture on the CULTURE card; N-1 … N-3 built (2026-11-12)

### Owner request (verbatim)

*"Thank you. I approve all from serious to small along with your recommendations, with one exception. On the blog page, there is a specific card type for the culture posts. On this page it shows the blog posts and the newsletters. It also has a "products" card type. Please make sure to look at the blog page on the customer facing website so you see all the card types. I want the culture posts to go here. Please complete 3 slices, pushing and merging often, the sandbox is unstable. Follow the standing rules. Thank you."*

### Decisions

- Every recommended option in SOP-22 Appendix C is approved: Q-22-1 (a) cited reporting only, no product links, no claims; Q-22-2 (a) curated reviews; Q-22-3 (a) owner/admin broadcast only; Q-22-4 (a) AI drafts by Thursday, owner approves, automatic Sunday send (time not named, so it is a setting); Q-22-5 (a) in-app canvas, Canva optional; Q-22-6 (a) web search on demand only; Q-22-8 (a) prices only in sale and vendor-day posts, from the promotion; Q-22-9 (a) vendor claims only with a source link.
- **The exception (Q-22-7):** culture posts go on the existing `/blog` page as the existing **CULTURE** card. Checked on the live site: the page shows PRODUCTS, DEALS, CULTURE and NEWSLETTER cards (`src/lib/blog/posts.ts` L1, `src/components/blog/BlogCard.tsx` L8–12). No new tab or page.
- Three slices: N-1, N-2, N-3, each shipped and merged on its own.

### As built — N-1 send hardening (#1774)

- **G-108:** the email footer prints all four `REQUIRED_WARNINGS` at 11 px; the largest type is 24 px (`src/lib/cms/newsletter-email-core.ts` `EMAIL_FONT_PX`, `warningsFooterHtml`), so the 10% rule holds and a self-test enforces it.
- **G-109:** every email carries `List-Unsubscribe: <https://…/api/unsubscribe?token=…>` and `List-Unsubscribe-Post: List-Unsubscribe=One-Click`; new `src/app/api/unsubscribe/route.ts` (POST unsubscribes, GET goes to the friendly page).
- **G-110:** saving a newsletter post keeps the stored PDF and pages (`mergeNewsletterAsset`; `blog/actions.ts` passes `undefined` when no new file); the title and links are HTML-escaped; env values are trimmed.
- **G-111:** a hard bounce or complaint from the Resend webhook sets `email_opt_out` on the loyalty signup and is audited (`newsletter.suppress`, `ingest-store.ts`). New permission `newsletter.broadcast` = owner, admin; the Send Center hides the broadcast form for other roles.
- Test `tests/compliance/d237-newsletter-n1-send-hardening.test.ts`; pure self-test `__runNewsletterEmailCoreTests` (35). SOP-22 v1.1.
- **Owner steps:** none. (Managers and content editors can still prepare and test-send.)

### As built — N-2 reliable sending (#1775)

- **G-112 / F-22-3:** a broadcast creates one `newsletter_send_recipients` row per address (migration 0362) and is sent in batches of 100 through `POST https://api.resend.com/emails/batch`, each with `Idempotency-Key` `gw-nl-<send>-b<batch>-r<round>`. 429, 5xx and network errors retry (3 tries); other errors mark the row failed with the reason. A send is claimed with a 4-minute lease (`claimed_at`), so two workers never send the same batch and a cut-off worker is resumed.
- The worker starts right after Send (`after()` in `newsletter/actions.ts`) and the existing 5-minute `/api/cron/content-schedule` tick finishes what is left (50 s budget). No new cron.
- Send Center: progress bar ("Sending: X of N sent… You can leave this page; it keeps going."), updates every 15 s, **Retry failed** for owner/admin (audited `newsletter.retry_failed`).
- Factory reset: the new table is KEEP and is emptied with `newsletter_sends` by its own TRUNCATE trigger (the 0240 WIPE list is not reopened).
- Test `tests/compliance/d237-newsletter-n2-reliable-sending.test.ts`; pure self-test `__runNewsletterBatchCoreTests` (42). SOP-22 v1.2.
- **Owner step:** apply migration `supabase/migrations/0362_newsletter_send_recipients.sql` (rollback in `supabase/rollbacks/`). Until it is applied, broadcasts still use the old one-request send (stay on the page).

### As built — N-3 scheduling + Sunday cadence (#1776)

- **F-22-5:** `blog_post` is a content-schedule target (`content-schedule-core.ts`, `content-schedule-server.ts` `applyBlogPostChange`). The post editor has the Schedule panel (`src/app/admin/blog/[id]/page.tsx`); a publish schedule sets the post to Scheduled, cancelling it returns it to Draft, and the 5-minute cron publishes it. The bare Scheduled button is refused with a pointer to the panel.
- **F-22-9 / G-113:** table `newsletter_approvals` (migration 0363). Ready for approval (Blog access) → Approve and schedule with a Pacific time (owner/admin, `newsletter.broadcast`) → at that time the existing `/api/cron/content-schedule` tick publishes the post and sends it (claimed approved → sending first, so it sends once). Editing an approved newsletter voids the approval. A failure goes back to Ready with the reason; never retried by itself. No new cron.
- **Q-22-4:** the owner named no Sunday time, so it is a setting that starts empty (`DEFAULT_CADENCE.sendTime = null`); nothing sends by itself until a time is picked. The reminder (on by default, Friday 9:00 AM Pacific, per the SOP-22 N-3 plan) emails once that day when nothing is ready (`compliance_reminder_log` dedupe), to the addresses set or the store staff list.
- Factory reset: `newsletter_approvals` is KEEP (FK only to `blog_posts`, KEEP). Concierge `blog-newsletter` facts updated.
- Test `tests/compliance/d237-newsletter-n3-schedule-cadence.test.ts`; pure self-test `__runNewsletterCadenceCoreTests` (43). SOP-22 v1.3.
- **Owner steps:** (1) apply migration `supabase/migrations/0363_newsletter_approvals_blog_schedule.sql` (rollback in `supabase/rollbacks/`); until then the Sunday box shows a setup note and blog schedules cannot be saved. (2) In the Send Center, Sunday newsletter box, set the Sunday send time and check the reminder day, time and recipients.

### As built — N-4 "This week at Greenway" facts feed (#1777)

- **F-22-11 / G-114:** pure core `src/lib/cms/this-week-feed-core.ts` and server reader `src/lib/cms/this-week-feed-server.ts`. Window: last 7 days for new vendors and received lots (fresh drops grouped by vendor and type); published promotions running now or starting in the next 14 days; dates in the next 30 days (US federal holidays, 4/20, 7/10, local events).
- Card `src/components/admin/blog/ThisWeekFeedCard.tsx` at the top of `/admin/blog`. Read only, except the Local events box (`site_settings` `blog_calendar_events`, audited `blog.local_events_save`, Blog access).
- **Q-22-8 (a):** prices and dates come from the promotion; any deal the below-cost check flags is shown in red and left out of the AI fact lines (`feedFactLines`).
- Lots are read with `pagedAllChecked`; an incomplete read shows a "partial" note instead of guessing. No migration.
- Test `tests/compliance/d237-newsletter-n4-this-week-feed.test.ts`; pure self-test `__runThisWeekFeedCoreTests` (44). SOP-22 v1.4.
- **Owner step (optional):** type local events in the card's Local events box, one per line, `YYYY-MM-DD Name`.

### As built — N-5 grounded AI content engine, "New post from…" (#1778)

- **F-22-10 / G-115:** `src/lib/cms/post-templates-core.ts` has the 7 templates (new vendor, fresh drops, review spotlight, sale, vendor day, holiday, culture). Each item carries only its own fact lines from the This-week feed (N-4). The server (`post-templates-server.ts`) re-reads the feed with the below-cost check on every draft and on save; the browser sends only the template, item id and notes.
- The AI returns 5 headlines, an excerpt, 2 to 4 sections and a call to action (`generateJSON`, 1400 tokens). Up to 3 pictures from Digital Assets, same vendor first (`readLibraryPickerAssets`).
- **F-22-16:** rule issues and `checkCompliance` flags show in the draft at once. Create draft post refuses must-fix items on the server.
- **Q-22-8 (a):** prices and percents only in Sale and Vendor-day posts, and only the amounts in the promotion; below-cost deals are held back. **Q-22-9 (a):** superlatives are must-fix; links not in the facts are must-fix. **Q-22-2 (a):** a review spotlight uses the review staff paste. **Q-22-1 (a):** a culture post needs a source link (the news desk and the health guard are N-6).
- Drafts only: `createPost` always makes a Draft; audited `blog.ai.template_draft` and `blog.create` (with the template). No migration.
- Test `tests/compliance/d237-newsletter-n5-grounded-ai.test.ts`; pure self-test `__runPostTemplatesCoreTests` (43). SOP-22 v1.5.
- **Owner step:** AI must be configured (`AI_API_KEY` or `OPENAI_API_KEY` on the deployment).

### As built — N-6 culture news desk + health-topic guard (#1779)

- **F-22-13 / G-116:** `src/lib/cms/culture-desk-core.ts` + `culture-desk-server.ts`; `CultureNewsDesk.tsx` on `/admin/blog/new`. Sources: Regulatory Watch (WSLCB items with a link), Find news (grounded web search) and Vendor wins. Drafts are category CULTURE, so they show on the existing CULTURE card (Q-22-7).
- **Q-22-6 (a):** Find news runs only when a person presses it. Results are shown with their sources (and the Google search suggestions, never stored); an item is kept only if its link is one the live search cited; the audit stores counts only.
- **F-22-14 S1 / Q-22-1 (a):** the health-topic guard blocks therapeutic wording outright; when the text touches health it needs a cited source, the provider line ("…Talk to your healthcare provider about any health question.") and no product, menu or deal links. The desk adds the source and the provider line. The guard runs on the draft, on save, on Publish (refused, audited `blog.culture_guard_refused`) and on a scheduled publish (the schedule fails with the reason). The post editor shows the guard for every CULTURE post.
- No migration. Test `tests/compliance/d237-newsletter-n6-culture-desk.test.ts`; pure self-test `__runCultureDeskCoreTests` (44). SOP-22 v1.6.
- **Owner step:** none required beyond AI. Optional: for Google-grounded Find news set `AI_MODEL_HEAVY` to a Gemini model and `AI_GEMINI_API_KEY`. Each press is one AI web lookup inside the budget cap.

## D238 — Newsletter canvas with advanced features; N-8a built (2026-11-12)

### Owner request (verbatim)

*"Thank you! Please continue working through another 3 slices. For the newsletter canvas, please add extra features the other editors don't have, like QR code generation, the ability to ask the ai to help with building the newsletter like how canva has its ai, you can select an image and ask it to manipulate it or remove the background and other such features. It'd be great if we could use our Gemini or gpt ai to interact with and help us customize and make professional content. Maybe have a feature that lets me use flux from the editor. Other such advanced features that will really let us go big on. I want to be able to use moving elements, interactive elements, other types of advanced marketing techniques. It will also need a way to make sure it can be sent without issues, a checks process to make sure it's not too big to send or a way to compress it if needed. Follow the standing rules. Thank you."*

### Decisions

- N-8 is split in three slices: **N-8a** canvas, send checks, compression and QR; **N-8b** AI studio (AI build/improve, image edit and background removal with GPT or Gemini, FLUX images); **N-8c** moving and interactive elements (animated GIFs, countdown, per-block click report).
- Email cannot run scripts, so "interactive" means links, QR codes, buttons and per-block click tracking; "moving" means animated GIFs (Outlook on Windows shows only the first frame, so the first frame must carry the message).
- Q-22-5 (a) stands: the canvas is the email; the Canva PDF stays optional.

### As built — N-8a newsletter canvas, send checks, compression and QR (#1781)

- **F-22-8 / G-118:** `src/lib/cms/newsletter-canvas-core.ts` + `newsletter-canvas-server.ts`; editor `NewsletterCanvasEditor.tsx` on `/admin/newsletter/canvas/[id]`; **New canvas newsletter** on Blog & Newsletter and **Open the canvas** on newsletter posts.
- Sections: header, headline, text, image, button, QR code, card grids (fresh drops, new vendors, deals, from the blog, culture, custom), review, hours, divider, spacer. Fill from this week builds cards from the This week facts (below-cost deals held back).
- **"a checks process to make sure it's not too big to send":** Run send check measures the email against Gmail's 102 KB clip (must-fix over 102 KB, heads-up over 90 KB), fetches every image (weight, width, WebP/SVG, alt text, https), and checks subject, preheader, buttons and QR links. Must-fix items block the test email and the real send (broadcast and queue).
- **"or a way to compress it if needed":** Compress images makes email-sized copies (JPEG/PNG/GIF, max 1200 px wide) in Media and swaps them in; originals stay.
- **"QR code generation":** Make QR turns any link into a QR PNG in Media, with a caption.
- The four warnings and the unsubscribe link are a fixed footer that cannot be removed (F-22-1). Each block's link carries `utm_content=<block id>` for the click report in N-8c. Saving voids an approval (N-3).
- No migration (stored in `site_settings`). Test `tests/compliance/d237-newsletter-n8a-canvas.test.ts`; pure self-test `__runNewsletterCanvasCoreTests` (82). SOP-22 v1.7.
- **Owner step:** none.

### As built — N-8b canvas AI studio (#1782)

- **"the ability to ask the ai to help with building the newsletter like how canva has its ai":** the AI studio panel on the canvas. Draft the newsletter writes headline, intro, notes, button, subject and preview text from this week's facts only; Improve the selected section (presets or your own ask); Suggest 5 subjects.
- **"you can select an image and ask it to manipulate it or remove the background":** the picture studio edits the selected Image section: Remove background, Studio clean-up, Brighten and sharpen, Wide email banner, Seasonal backdrop, or any ask. With no picture selected it makes a new one.
- **"use our Gemini or gpt ai":** words use the site AI (GPT or Gemini); pictures use GPT Image or Gemini (Nano Banana). **"use flux from the editor":** FLUX is a third picture engine, polled from the browser like the FLUX studio.
- Guard rails: AI words are not applied if they invent prices, percents or links, use superlatives or health claims, or fail the compliance check; review quotes are locked; picture asks are screened (WAC 314-55-155 themes) and carry a safety note; results are new Media files (originals kept); every call checks the AI budget, is logged and audited.
- `src/lib/cms/newsletter-ai-core.ts`, `newsletter-ai-server.ts`, `src/app/admin/newsletter/canvas/ai-actions.ts`, `CanvasAiStudio.tsx`. No migration. Test `tests/compliance/d237-newsletter-n8b-ai-studio.test.ts`; pure self-test `__runNewsletterAiCoreTests` (60). SOP-22 v1.8.
- **Owner step:** Optional, only for the picture studio: GPT Image uses `OPENAI_API_KEY` (or `AI_API_KEY` when it is an OpenAI key; model `AI_IMAGE_MODEL`, default `gpt-image-2`); Gemini pictures need `AI_GEMINI_API_KEY` (model `AI_GEMINI_IMAGE_MODEL`, default `gemini-nano-banana-2.1`); FLUX uses the key already in Settings > Integrations. Words need `AI_API_KEY` (already on the to-do list).

### As built — N-8c moving and interactive canvas (#1783)

- **"I want to be able to use moving elements":** the GIF maker joins 2-10 Media pictures into an email-sized looping GIF (saved to Media); the Live countdown section is a GIF drawn by our site each time the email is opened, so it always shows the real time left. Outlook for Windows shows the first frame, so the GIF maker keeps your first picture first and the countdown prints its end time.
- **"interactive elements, other types of advanced marketing techniques":** the One-tap poll (each answer is a tracked link to our site; a tap is a vote), Clicks by section (which sections people tapped and the poll votes, from the provider's click events), and View in your browser now opening a hosted copy at `/newsletter-web/<slug>`.
- Email cannot run scripts, so nothing here uses them; the web copy is served with a no-scripts security policy. The fixed warnings and unsubscribe footer stay on every version.
- `src/lib/cms/newsletter-motion-core.ts`, `newsletter-motion-server.ts`, `/api/newsletter/countdown`, `/newsletter-web/[slug]`, `CanvasGifMaker.tsx`, `CanvasClickReport.tsx`. No migration. Test `tests/compliance/d237-newsletter-n8c-motion.test.ts`; pure self-test `__runNewsletterMotionCoreTests` (49). SOP-22 v1.9.
- **Owner step:** none.

## D239 — The last three Phase N slices: N-7, N-9, N-10 (2026-11-12)

### Owner request (verbatim)

*"Thank you! Please work on the last three slices now. Report back with what was done, and what I need to do, all steps from the first slice from this round. I will be to my computer soon. Follow the standing rules. Thank you!"*

### Decisions

- "The last three slices" are the Phase N slices not yet built: **N-7** rich posts (G-117), **N-9** reviews (G-119) and **N-10** help (G-120) (`docs/sop-program/06-FIX-PHASE-PLAN.md` L145, L147, L148).
- Q-22-7 stands: the Culture and Store filters are chips on the same `/blog` page, not a new tab or page.
- Q-22-2 (a) stands: curated reviews only (quote, first name, Google link, permission tick); no live Google block, nothing copied from Google without permission.

### As built — N-7 rich posts (#1784)

- **F-22-15:** the post body has blocks (Heading, Image from Digital Assets, Product card, Quote, Button, Source list) added from an Insert toolbar; each block is one paragraph with a short code, so old posts render exactly as before and no migration is needed. **Pick from Digital Assets** sets the hero from the library.
- **F-22-18:** `/blog` has All, Store, Culture and Newsletters chips that filter the cards in place (Q-22-7).
- **F-22-20:** each post page carries Article (BlogPosting) JSON-LD.
- `src/lib/blog/blog-blocks-core.ts`, `src/components/blog/BlogBody.tsx`, `BlogFilterGrid.tsx`; editor and save in `BlogEditorClient.tsx` and `admin/blog/actions.ts`. Test `tests/compliance/d237-newsletter-n7-rich-posts.test.ts`; pure self-test `__runBlogBlocksCoreTests` (70). SOP-22 v2.0.
- **Owner step:** none.

### As built — N-9 curated reviews (#1785)

- **F-22-12 / G-119 (Q-22-2 (a) curated):** Blog & Newsletter > **Curated reviews** (`/admin/blog/reviews`): the quote word for word, first name only, the Google review link and a **Permission given** tick with a note of how the customer said yes. No live Google feed (Google does not allow copying its reviews without permission).
- Only ticked reviews with a first name and no health-benefit wording (WAC 314-55-155) can be used: **Pick a curated review** in the canvas Customer review section, **Insert a review** in the post editor (an N-7 quote block) and the **Review spotlight** in New post from…, which refuses a review that is not on the list.
- `src/lib/cms/curated-reviews-core.ts`, `curated-reviews-server.ts` (site_settings `curated_reviews`, no migration), `src/app/admin/blog/reviews/`. Test `tests/compliance/d237-newsletter-n9-curated-reviews.test.ts`; pure self-test `__runCuratedReviewsCoreTests` (41). SOP-22 v2.1.
- **Owner step:** none (add reviews as customers agree).

### As built — N-10 help (#1786)

- **G-120:** Blog & Newsletter and the Send Center have updated helper steps and a **Sunday checklist** strip: the Monday brief (SOP-22 Form 8.1) and the 12 pre-publish checks (Form 8.2), word for word, each with a link to where it is done.
- Concierge: `blog-newsletter` corrected; new topics `newsletter-sunday` (start to send) and `culture-posts` (news desk and the health rule). Help Center newsletter answer corrected; answers added for the checklist, culture posts and curated reviews.
- `src/lib/cms/sunday-checklist-core.ts`, `src/components/admin/blog/SundayChecklistStrip.tsx`. Test `tests/compliance/d237-newsletter-n10-help.test.ts`; pure self-test `__runSundayChecklistCoreTests` (33). SOP-22 v2.2.
- **Owner step:** none.
- **Phase N complete:** N-1 … N-10 built (#1774, #1775, #1776, #1777, #1778, #1779, #1781, #1782, #1783, #1784, #1785, #1786).

## D240 — Online orders: completed-at-the-register orders show under Completed; Evergreen manifest expiry (2026-11-12)

> "Thank you. The online orders is still not right. I am not able to see completed online orders. I am only able to see total orders and canceled orders. Please fix this for me so I can filter to see online orders that were completed at the register. I have another agent running so push the fix but don't merge it until I tell you it's safe to do so. The other issue I need help with is, the most recent evergreen herbal invoice/ manifest that we received 2 days ago, was sent with a json that had the incorrect expiration date on it. They put October 4th 2026. It should be October 4th 2027. Please log in to supabase and fix the date issue so I can unlock them from the system and let me sell them. If this can be done with out merging to git, then please complete this task end to end for me. So that is, fix and push the online orders fix but don't merge it. Unlock the evergreen manifest by changing the date on the json. Follow the standing rules thank you!"

### Findings (production, read only, 2026-11-12)

- No online order has status `completed`. When an online order is rung up at the register, the register writes its own order (the sale of record) and closes the online order as `cancelled` on purpose (SLICE L-37), so revenue, excise, CCRS, the ledger, stock and points are never counted twice. The close writes an `order_events` row (`status_changed` → `cancelled`, note `PICKED UP AT THE REGISTER…`). The rows already read "Picked up (register)", but the status tabs and counts went by the stored status, so every collected order sat under Cancelled and Completed was always 0. Of the 15 cancelled online orders, 6 were collected at the register.

### As built — online orders (PR, not merged per the owner)

- New pure core `src/lib/orders/register-picked-up-filter-core.ts`. Board rule: **Completed** = status `completed` OR (status `cancelled` AND has the register pickup event). **Cancelled** = status `cancelled` AND no pickup event. The tab counts move the same way. The stored status is not changed, so reports that go by status are untouched.
- `listOrdersPaged` reads the pickup event as a filtered PostgREST embed (`rpu:order_events(id)`), only on the Completed and Cancelled tabs, and strips it from the rows. `countRegisterPickedUpOrders` is one head count (never throws; 0 means the raw counts). `/admin/orders` folds it into the tab counts. The nav badge and the cockpit are unchanged.
- The Leafly panel files collected copies under Completed (`toLeaflyPanelRows(..., pickedUpAtRegister)`).
- Query shapes checked against a local PostgREST 12.2.3 (two pickup events on one order still count once; a true cancel stays Cancelled; a note on an open order is never claimed; the search box `or=` still ANDs).
- No migration. Test `tests/compliance/d240-online-orders-picked-up-completed.test.ts`; pure self-test `__runRegisterPickedUpFilterTests` (16); `__runOrdersPanelTests` floor 112 → 116.

### Evergreen manifest M07825652483: owner's decision and what was done (2026-11-12)

> "Thank you. I only looked at the one, and assumed. Please set the dates to be one year from each lot's own date. Also activate them all again as me so we can sell them. Leave the code changes unmerged for now. Still not safe. Thank you!"

- **Found (read only):** all 19 lots (228 units, Solid/Liquid Edible) carried 2026 expiration dates from Sep 26 to Oct 28. Each date equals the lot's COA release date, so the vendor put the COA date in the expiration field. On 2026-11-12 the nightly expired-stock job (`cron:expired-quarantine`, D36/D44) moved all 19 from Active to Quarantine.
- **Done in production (one SQL transaction, run in the Supabase SQL editor; no code change, no migration):**
  - `inventory_lots`: each `expires_on` set to one year after its own date (2027-09-26 … 2027-10-28). `expires_on_source='owner_entered'`; `expires_on_set_by` and `updated_by` set to the owner (michael@greenwaymarijuana.com); `status` changed from quarantine to active.
  - `lab_results`: each lot's own `coa_expire_date` moved one year forward (19 rows, none shared with other lots).
  - `inbound_manifests.raw_payload`: the 19 `lab_result_list[].coa_expire_date` values changed from 2026 to 2027.
- **Checks before the change:** all 19 lots pass the go-live gate (CCRS ID, linked lab result, lab passed). There are no open destruction events and no recall hold on these products.
- **Undo trail:** 39 `audit_logs` rows as the owner: 19 `inventory_lot.expires_on_corrected` (before/after values), 19 `inventory_lot.status_changed`, and 1 `inbound_manifest.raw_payload_corrected` (holds the full original JSON).

## D241 — Register switches (browser registers, swap approval) and an on-screen keypad (2026-11-12)

> "Please merge the online orders work. Make sure there are no collisions before you do. Then I want to work on a few small enhancements. I want to add a toggle setting in register activity that lets me turn off or disable use of the web browser registers. I only want them on if the iPads have failed in some way. I also want a toggle for dual approval on cash swaps with the master so I can turn it off if needed. Finally, my employees would like a digital key pad for the register screen. Anytime something needs to be typed by hand, I want a keypad button to be available for them. Follow the standing rules. Thank you."

- **Merge:** PR #1780 (D240) merged after the checks passed, `git merge-tree` against main was clean, and the branch was already on top of main.
- **As built (PR not merged yet; waiting for the owner):**
  - **Where:** Admin → Registers → **Register switches** (`/admin/registers/switches`). It needs `settings.manage` (owner/admin), the same as the other register settings pages. It is saved as `site_settings` key `pos_register_switches`, so **no migration** is needed. Every save is audited as `pos.register_switches_saved` with before and after values.
  - **Defaults:** both switches start **ON**, so nothing changes until the owner flips them. To keep browser registers off, the owner must untick "Allow browser registers" once.
  - **Browser registers switch:** when off, `/api/pos/unlock` refuses unlocks from anything that is not the iPad app (the app's `capacitor://localhost` origin), returns `web_registers_off`, and audits `register.unlock_blocked_web`. The browser lock screen shows a red "browser registers are turned off" notice and its offline-unlock fallback is blocked too (using the cached menu bundle setting). Clock in/out, sync and the iPads are **not** gated, so turning it off never strands queued sales.
  - **Swap approval switch:** when off, a cash swap with the master safe needs no manager/lead PIN. This holds online (`/api/pos/till`), offline (`approvalOff` on the queued action) and at sync. The audit records `approvalNotRequired`, and `approved_by` is left blank. If the switch is turned back on before an offline swap syncs, the swap is still recorded (money already moved) but flagged as an exception. If the server says approval is needed, the register asks for the PIN again.
  - **Keypad:** a "Keypad" button appears beside any typeable field on the register screen (both the iPad app and the browser). It opens an on-screen pad at the bottom: digits for number/money/PIN fields, letters (ABC/123) for text. The iPad keyboard stays down while it is open, and a field can opt out with `data-keypad="off"`.
  - **Tests:** `register-switches-core` (22) and `register-keypad-core` (37) self-tests; `offline-till-core` floor raised to 34; `tests/compliance/d241-register-switches-keypad.test.ts`.

## D242 (research; first filed as "D224", then "D241", renumbered because main used D224-D241) — Budalerts for the vendor menu feature: research, recon and strategy (2026-11-13, read-only round)

Owner (verbatim): "thank you! I have found another great resource for us to include in our vendor menu feature. please go to this website and gather everything you need to include it in our menu builder. please first visit the site, get what you need, then recon the code, document your findings in a strategy roadmap report. report back with your strategy for including them in the vendor menu. no code edits yet please, just research, recon and reporting. thank you! https://budalerts.com/brands"

- No code edits this round. Report: docs/sop-program/D242-budalerts-strategy.md.
- Key finding: Budalerts shows RETAIL dispensary shelf prices (from Weedmaps/Leafly/Jane), not wholesale vendor menus. The plan adds it as a separate "Retail market" layer and never counts it as a vendor menu.
- Merge status: carried on branch `d241-budalerts-fetcher`, owner approved the merge on 2026-11-13.

## D242 (build) — Budalerts fetcher on the Vendor Menus page (2026-11-13)

Owner (verbatim): "thank you. I have received permission from them to use their brand photos and descriptions and prices for the brands I carry currently. so long as we do not advertise or sell the info, we are fine to use it internally. we want the images and descriptions and prices. please build the fetcher so it is respectful with its scraping. I want all the product data for the remaining vendors we cant get data from on cultivera or growflow or leaflink. please build this so it will complete our internal records. we have the green light to build a fantastic fetcher to complement our vendor menu branch. if you are fine with this. please begin building it. I want everything to be included on the same vendor menu page, so its all in one place. vendors who are in the top table can be moved out to a done table after having gathered their data. if you agree with all of this and accept the permission given, then please begin building everything. push work often, but do not merge any slices, another agent is working. just get the work done and safely out of the sandbox. I will let you know when it is safe to merge. follow the standing rules. thank you."

Permission as stated by the owner, accepted and recorded:
- Budalerts allows us to use brand photos, descriptions and prices for the brands Greenway currently carries.
- Use is INTERNAL ONLY: never advertised, never sold.
- The build enforces this. Budalerts data only shows in the back office, it is never sent to the public site, Leafly, Weedmaps or any feed, and the fetcher only fetches brands linked to a vendor we carry.

Verified facts that shape the build:
- The public brand, product and dispensary pages carry name, size, price, $/g, category, strain, store and image. They carry NO description text (checked on 3 product pages, a brand page and a strain page, 2026-11-13). A description column is kept and filled only when a page provides one; it is never invented.
- Each brand page shows at most the 24 best-priced listings. The fetcher widens coverage by also reading the brand's per-category pages from the WA sitemap.

Merge status: owner said "Please merge. Make sure there are no collisions before doing so." (2026-11-13). Merged after renumbering D241 -> D242 (main had used D241 for register switches); migration 0364 is still the next free number on main.

As built (branch d241-budalerts-fetcher, slices S1-S4):
- S1 `src/lib/purchasing/budalerts-core.ts` (PURE, 81 self-tests, registered in run-pure-selftests): robots-allowed URL guard, 3 s gap, 7-day cache, stop on 429/503/403, brand/category/product/sitemap parsers checked against saved real pages, prices in cents, exact-slug suggestions only, the done rule, row board, media labels.
- S2 migration `0364_budalerts_menus.sql`: budalerts_brand_links, budalerts_brand_snapshots, budalerts_menu_items (price_minor, price_per_gram_minor), budalerts_fetch_state (shared request clock, one lease, brand-list cache). Service role only, RLS on. Rollback + pg-check + registers. Background fetching is OFF by default (auto_enabled false) and no Vercel cron was added.
- S3 server: budalerts-store.ts (named columns, paged reads, "run migration 0364" message when the tables are missing), budalerts-fetch.ts (one request at a time, 3 s apart across all instances, honest User-Agent, 20 s / 2 MB caps, no redirects followed, at most 40 requests a run), budalerts-media.ts (photos saved as DRAFTS, platform "other" so they are never auto-published, tagged budalerts + internal-only, credited "Budalerts (internal use only)", NOT written to the product knowledge base that feeds public text), menus/budalerts-actions.ts (7 actions, all inventory.manage, all audited; kept out of menus/actions.ts).
- S4 one page: on /admin/purchasing/menus a Budalerts toolbar ("Fetch all due brands", "Refresh brand list"), a Budalerts column on "Still need a menu" (link suggestions, Link by slug, Fetch, View listings, unlink), and a new "Done - data gathered from Budalerts" table. A vendor moves there once a linked brand has a pull with at least one listing. Listings browser /admin/purchasing/menus/budalerts/[id]: photo, retail price, $/g, size, strain, store, "Save photo" / "Save all photos". No purchase-order hand-off (these are retail prices at other stores, not wholesale).
- Category pages are taken from the brand page's own category links (same set the sitemap lists), at most 8 per brand.
- Owner steps: run 0364 in the Supabase SQL editor, open Vendor Menus, click "Load Budalerts brand list", then "Link + fetch" on the suggested rows.

## D243 — Phase E "Email Studio": the newsletter editor, upgraded (2026-11-13)

Owner (verbatim): "Thank you. I want to build these, just not yet. I want to enhance the email newsletter builder first. I don't really like the way it is built right now. I was hoping to have more creative freedom. I want the editor to be the same one used for building banners and other content from the website editors. But with added features like QR codes and the other things requested earlier. I like the idea of having a formatted header and footer and title and logo and such so every newsletter has the same format, with a customized body. For the ai help, I wanted to be able to generate an image or gif using the ai. Or, use it to remove the background of an image I add to the canvas. Or stretch or extend or other types of advanced features you'd find in canva or adobe. The ai is meant to assist the build process. Change the color, remove this from the image, etc. various image styles and transformations. I should be able to ask it a question and it does the thing I need on the canvas, by visually inspecting the canvas and then doing the request. I want the website editors plus all the above plus more. Use your advanced knowledge to add value and features and techniques and methods to boost creativity while being professional. We want it to look good and cool. We want it to wow them. Please give the newsletter editor a massive upgrade so it is fully capable and completely packed with useful and expert level features. The website editor on steroids. Follow the standing rules. Thank you."

Owner approval (verbatim): "Thank you. I want to go with your recommendations. I have all ai keys set. I want to use powerful models. Complete all slices back to back. Push often to protect the work. Follow the standing rules. Thank you."

Decisions (the recommendations the owner approved):
1. Free-form design sections are turned into pictures in the email (with alt text and a link). Prices, dates, the four warnings and the footer stay live HTML text.
2. One locked brand header and footer for every newsletter, editable only by the owner or an admin in Newsletter settings.
3. FLUX for erase (flux-pro-1.0-fill with a painted mask) and extend (flux-pro-1.0-expand); GPT Image or Gemini for the rest.
4. "Ask the canvas" shows the proposed changes first; the user presses Apply (with Undo).
5. Order E-1 → E-6, back to back, one report at the end.

Slices: E-1 brand frame (G-121) · E-2 Banner Studio as an email "Design section" (G-122) · E-3 full-page editor, layouts, templates and inbox previews (G-123) · E-4 AI picture tools (G-124) · E-5 Ask the canvas (G-125) · E-6 polish: animated sections as GIFs, dark-mode-safe logos, contrast, inbox size, first-name merge tags (G-126). Every AI call keeps the WAC 314-55-155 checks and the monthly AI budget. Old canvases keep working.

### As built — E-1 brand frame (#1790)

- **G-121:** Newsletter Send > **Brand frame** (`/admin/newsletter/frame`), owner or admin only (others see it read-only). One header and footer for every canvas newsletter, saved in `site_settings` key `newsletter_brand_frame` (no migration).
- Header: the Greenway wordmark (white on the dark look, dark ink on the light look; new email-sized PNGs in `public/brand/email/`) or an uploaded logo (one for dark, one for light), the newsletter title, a tagline, the issue number (newsletters counted in the app plus "issues before the app") and the date. Three styles: Classic, Bold (colour band) and Minimal.
- Footer: social icons (Instagram, Facebook, Google, Yelp, Leafly), address, hours, phone, a 21+ badge and a note. The four warnings and the unsubscribe link are always printed, whatever is switched off.
- The frame is used by the canvas preview, the send check, the test email, every send and the web copy. With the frame on, the old Header section is hidden. Frame off or missing = the pre-E-1 email, byte for byte (a test proves it).
- `src/lib/cms/newsletter-frame-core.ts` (pure, 64 self-tests), `newsletter-frame-server.ts`, `src/app/admin/newsletter/frame/{page,actions}.ts(x)`, `src/components/admin/newsletter/BrandFrameEditor.tsx`. Test `tests/compliance/d243-email-studio-e1-frame.test.ts`. Concierge fact added. SOP-22 v2.3.
- **Owner step:** open Newsletter Send > Brand frame, pick a style, check the title and tagline, set "Issues before the app" if any went out before, press Save frame.

### As built — E-2 design sections (#1791)

- **G-122:** a new canvas section, **Design section (Banner Studio)**. It opens the same Banner Studio the website banners use (text boxes, fonts, effects, shapes, icons, layers, brand kit, saved designs) in a full-screen editor, at email shapes: wide, banner, strip, square and tall.
- **Save picture** turns the design into one picture (rendered in the browser at 1200 px, saved to the Media Library as PNG or JPEG, whichever is smaller; tags `newsletter`, `design-section`), shown in the email with alt text and a link (decision 1). A fingerprint of the design is kept; an edit after saving is a must-fix “out of date” until **Update picture** is pressed.
- Extras: **QR code** drawn onto the design (a white card plus the code, from the link); **menu products** searched from the live menu and added as live rows under the picture (name, brand, price in live text, link to `/menu/products/{id}`), or the name put on the picture; an optional live **countdown** under the picture; edge-to-edge or inside the margins.
- Checks (in the send check): no picture yet, out of date, missing alt text, no link, the WAC 314-55-155 ad-rule scan on the words on the picture, words so big the warnings fall under 10% (must-fix), words too small on a phone, a price or a date typed onto the picture (use live text), countdown already ended.
- `src/lib/cms/newsletter-design-core.ts` (pure, 93 self-tests), `newsletter-design-server.ts`, `src/app/admin/newsletter/canvas/design-actions.ts` (audited `newsletter.design.render`), `src/components/admin/newsletter/DesignSectionEditor.tsx`. Icon path limit raised to 16000 so a QR fits. Test `tests/compliance/d243-email-studio-e2-design.test.ts`. Concierge fact added. SOP-22 v2.4. No migration. Old canvases load unchanged.

### As built — E-3 full-page editor (#1792)

- **G-123:** the canvas is now a three-pane, full-page editor. **Pane 1:** the section library (click a section to add it below the selected one, or drag it onto the list), **Templates** (Weekly, Sale, Vendor day, Holiday, 4/20) and **Saved** sections; under it the section list (drag to reorder, ↑↓, ⧉ Duplicate, ✕). **Pane 2:** subject, preheader, look, then the selected section's fields plus its **Section style**. **Pane 3:** the preview (Desktop, Phone, Dark mode, Inbox, Plain text) with the selected section outlined, and the send check. **Undo** covers every add, remove, move, duplicate and template (last 30).
- New sections: **Columns** (2 or 3 side by side, picture, title, words, link; they stack under 620 px like the cards) and **Picture with words over it** (heading, words, button over a picture with a dark shade 0-80%, height 180-480 px; `background`/`bgcolor` fallbacks so Outlook for Windows shows the words on dark grey). The words stay live text (decision 1).
- **Section style** on any section: background, words colour, links and buttons colour (brand swatches plus any colour), space above and below (none, small, medium, large), rounded box, thin border. With only a background chosen the words switch to black or white automatically; links that would be unreadable switch too. A readability score shows; under 4.5:1 is a heads-up in the send check. Sections without a style render byte for byte as before.
- **Templates** fill a finished layout; words the owner must write start with "Replace:", and the send check refuses to send (must-fix `placeholder`) until every one is written. **Saved sections** (site_settings `newsletter_saved_sections`, up to 40, shared by every newsletter; the same name replaces).
- **Dark mode** preview simulates the colour inversion the Gmail app and Outlook apply; **Inbox** shows the Gmail phone, Gmail computer and iPhone Mail list rows (sender, subject, preview text cut where those apps cut it; warns when there is no preheader). Section outlines use preview-only markers (`markBlocks`), never in the sent email.
- `src/lib/cms/newsletter-style-core.ts` (30 self-tests), `newsletter-layout-core.ts` (35), `newsletter-templates-core.ts` (54), `newsletter-templates-server.ts`; canvas core 128 self-tests; `src/app/admin/newsletter/canvas/layout-actions.ts` (audited `newsletter.canvas.template`, `newsletter.sections.save`, `newsletter.sections.delete`); `src/components/admin/newsletter/CanvasStudioParts.tsx`. Test `tests/compliance/d243-email-studio-e3-editor.test.ts`. Concierge fact and help steps added. SOP-22 v2.5. No migration.

### As built — E-4 AI picture tools (#1793)

- **G-124:** a **Picture tools** panel under AI studio on the canvas works on the selected section's picture (image, design, picture-with-words, cards, columns; pick which one) or makes a new picture. Twelve tools: Make a picture, Edit with words, Remove background, **Erase** and **Replace what I paint** (a mask brush over the picture: size, un-paint, clear; coverage under 0.5% or over 90% is refused), **Extend / stretch** (any side or all sides by 25/50/100%, or out to banner 2:1, wide 3:2, square, story 4:5; at most 2,048 px per side), Change a colour (swatches or any colour), Relight (6 looks), Style look (8 looks, no cartoon looks: WAC 314-55-155 youth appeal), Variations (up to 3 at once), Enlarge 2× (local, sharp lanczos3, no AI cost, refused at 1,200 px wide or more) and AI GIF (3 or 4 frames drawn as edits of frame 1, then the existing GIF builder at 0.6 s a frame).
- Engines per decision 3: Erase and Replace use **FLUX Fill** (`flux-pro-1.0-fill`, white = repaint) and Extend uses **FLUX Expand** (`flux-pro-1.0-expand`); the browser polls the 10-minute signed result and the server saves it. The other tools use GPT Image or Gemini (FLUX also for Make and Edit). Every ask goes through the same image compliance check (`checkImageAsk`) and the KEEP-label wording, counts toward the monthly AI budget (`budgetBlock`) and is logged in the AI usage ledger (`logAiUsage`, feature `newsletter.picture.<tool>.<engine>`).
- Every result is a **new Media file**; originals are kept. A **before/after slider** compares; **Use it here** swaps the picture inside the section through the editor's undo history (Undo puts it back); with no section picture it adds a new Image section.
- `src/lib/cms/newsletter-picture-core.ts` (58 self-tests), `newsletter-picture-server.ts` (server-only), `src/app/admin/newsletter/canvas/picture-actions.ts` (`blog.manage`, audited `newsletter.picture.<tool>`), `src/components/admin/newsletter/CanvasPictureTools.tsx`; `newsletter-ai-server.ts` shares `budgetBlock`/`loadInput`/`saveResult` and accepts a ready prompt. Test `tests/compliance/d243-email-studio-e4-pictures.test.ts`. Concierge fact and help step added. SOP-22 v2.6. No migration.

### As built — E-5 Ask the canvas (#1794)

- **G-125:** **Ask the canvas** sits at the top of the AI tools on the newsletter canvas. The owner types what to do or a question (six example asks offered). The browser draws the exact email HTML in a hidden same-origin frame (no scripts) and turns it into a 640 px JPEG (modern-screenshot); the picture and a compact list of the sections (id, type, editable words, pictures, style) go to a vision model (`ASK_CANVAS_MODEL`, else `MEDIA_AI_MODEL`, else the media describer default; image detail "high").
- The model answers with a reply and up to 12 steps: words, style (hex colours, space, rounded, border), look (dark/light), subject and preview text, add (headline, text, button, divider, spacer, hours, picture-with-words, columns), remove, move, duplicate, and picture steps (make, edit, remove background, extend, recolour, relight, style, enlarge). `parseAskOps` drops unknown sections, word keys the section does not have, review quotes (the customer's own words), named colours, the painted-mask tools (erase/replace stay with the owner) and anything over 12, and lists what it dropped.
- The words in the steps go through the same checks as Improve (`checkAiCopy` against this week's facts and the email itself, plus `checkCompliance`); a must-fix refuses the whole suggestion. The header, footer, the four warnings and unsubscribe are not sections, so no step can reach them; prices and dates stay live words (decision 1).
- Decision 4: the plan is listed in plain English with a tick box per step; nothing changes until **Apply**. Section steps apply together as one undoable change (`applyAskOps`, pure); picture steps then run one by one through the E-4 picture tools (FLUX polled for extend) and each swap is its own undoable change. **Undo** goes back one step at a time; Save keeps it.
- `src/lib/cms/newsletter-ask-core.ts` (60 self-tests), `newsletter-ask-server.ts` (server-only; refused when the monthly AI budget is used up; the call is in the AI usage ledger as `newsletter.ai.ask`), `src/app/admin/newsletter/canvas/ask-actions.ts` (`blog.manage`; audited `newsletter.ai_ask` and `newsletter.ai_ask_apply`), `src/components/admin/newsletter/CanvasAskPanel.tsx`; the editor's `extraTools` api gains `html`. Test `tests/compliance/d243-email-studio-e5-ask.test.ts`. Concierge fact and help step added. SOP-22 v2.7. No migration.

### As built — E-6 polish (#1795)

- **G-126:** **First-name merge tags.** `{{first_name}}` or `{{first_name|friend}}` works in the subject, preview text and any words. `renderCanvasEmail` and `canvasPlainText` merge them last (`applyMergeTags`; the name is cleaned by `cleanFirstName` to its first word, letters only, at most 30, escaped in HTML), so braces never reach an inbox. A member with no usable name, previews, test sends and the web copy get the fallback ("there" when none is written). The direct send reads `first_name` with the recipients (`getNewsletterRecipients`). The queue worker looks names up per batch of 100 by the unique unsubscribe token, and only when the canvas uses the tag (`canvasEmailFor().usesNames`). The subject is merged per member on both paths. No migration (the names stay in loyalty_signups). Any other `{{...}}` and a tag typed onto a design picture are must-fix; a tag inside a link is a heads-up.
- **Contrast and readability** (heads-ups in `checkCanvas`): button words under 4.5:1, a button that blends into the section behind it (under 1.5:1), paragraphs over 90 words, long ALL-CAPS headlines. These sit alongside the E-3 styled-section contrast check.
- **Dark-mode-safe logos:** the frame wordmark is now `greenway-wordmark-white-halo.png` / `greenway-wordmark-ink-halo.png` (720 px, with a thin ring in the other colour), so it stays readable when the Gmail app or Outlook forces dark mode. The old files stay. A custom logo gets a heads-up in the editor send check (`frameDarkIssues`).
- **Inbox size check:** the send check lists Gmail (102 KB clip, warns over 90 KB), the whole download (words plus weighed pictures after Run send check) and about how long it takes on 1 Mbps phone data (`inboxSizeReport`).
- **Moving design sections:** Make it move (GIF) on a Design section. `designGifPlan` turns the entrances of the design (or reading order when none are set) into at most 10 frames. Frame 1 is the finished design (held 3 s), because Outlook for Windows shows only the first frame. The browser draws each frame with the same `DesignedBanner` (items hidden via `designFrameAt`) and uploads JPEG frames to `saveDesignGifAction` (`blog.manage`, audited `newsletter.design.gif`). `buildDesignGif` joins them with sharp at 600 px and shrinks colours, then width, until it is under 1 MB (refused over 3 MB).
- `src/lib/cms/newsletter-polish-core.ts` (84 self-tests); wiring in newsletter-canvas-core, -canvas-server, -send-store, -queue-server, -motion-server, -frame-core, design-actions, DesignSectionEditor, NewsletterCanvasEditor; tests/compliance/d243-email-studio-e6-polish.test.ts.

## D244 (first filed as "D243", renumbered because main used D243 for Email Studio) — Budalerts lookup on "Menus on file" (vendors already found on Cultivera / GrowFlow / LeafLink) (2026-11-13)

Owner (verbatim): "thank you, that worked great. I want to use it on my vendors I already looked up on cultivera and growflow and leaflink so I can fill the remaining gaps. the bottom table needs the same lookup feature, I love the way it works currently for the ones I couldnt find menus for. follow the standing rules. thank you"

- "The bottom table" = the "Menus on file" table (one row per vendor whose menu was pulled from Cultivera, GrowFlow, LeafLink or email). It gets the same Budalerts column as "Still need a menu": exact-name suggestions, "Link + fetch", link by slug, Fetch/Refetch, View listings, unlink.
- Same rules as D242: internal use only, same polite fetcher (3 s gap, 7-day cache, robots-allowed pages), same audited actions. No new migration (0364 tables already hold any vendor's links).
- These vendors keep their wholesale menu row; they do NOT move to the "Done" table (that table stays for vendors with no wholesale menu). The Budalerts data fills the gaps (photos, retail prices) next to the wholesale menu.
- As built (branch `d243-budalerts-done-table`): pure helpers `budalertsLookupVendorIds` and `budalertsVendorNames` in budalerts-core.ts (self-test floor 70 -> 86). The board store builds row info for "Still need a menu" + "Menus on file" vendors; suggestions also use the seller names the wholesale menus used (still exact-slug only). "Menus on file" has a Budalerts column with the same BudalertsRowControls; rows whose menu is not linked to a vendor say "link a vendor first". The Done table rule is unchanged. No migration, no new actions. Test: tests/compliance/d244-budalerts-menus-on-file.test.ts.
- Merge status: owner said "thank you. please merge it." (2026-11-13). Collision check: main had moved (Email Studio, which used D243 and touched run-pure-selftests and this doc), so this slice was renumbered D243 -> D244 and main merged in. No migration in this slice; main still ends at 0364.

## D245 — Dashboard: "Revenue before discounts" + "Total discounts" cards first; compare-with at the same time of day (2026-11-15)

Owner (verbatim): "I need your help adding two new cards to my main admin dashboard page. I want to have a revenue before discounts, and a total discounts cards. These two new cards should be the first cards in the line up. Another small detail that would be really great is for the system to show how we performed at that exact same time when using the compare with options. Right now it compares how we are doing right now with how we did at the end of the comparison day/ period. It would be great to compare both days/ periods at the same time as what we are doing today. Please clone the repo, read agents.md, the standing rules, then read and recon the relevant code, then proceed to build it. Report back with a summary report and anything I need to do. Follow the standing rules. Thank you!"

- **Cards:** "Today's sales" on `/admin` now leads with **Revenue before discounts** (Revenue + Total discounts, i.e. what today's goods would have rung up at regular price) and **Total discounts** (sum of regular price minus price charged per line — the same figure Reports → Sales shows as "Discounts given"; on the register this includes deals, price overrides, loyalty, specials and the medical tax exemption, because each lowers the charged price). Then Revenue, Orders, Units sold, Avg. order. Row is 2 / 3 / 6 across (phone / tablet / wide). Both new cards carry the same comparison hint as the others.
- **Same time of day:** every compare-with basis (yesterday, same day last week, 4/12-week weekday averages, trailing 7/28, 4 weeks ago, a year ago, best weekday) now cuts each baseline day at the current Pacific minute (e.g. "▲ 8% vs yesterday by 2:35 PM"). Closed-day rule kept: no orders all day = no data (dropped); traded but nothing sold yet by that minute = a real $0 (its average order is left out). If a cut cannot be made the page says "complete past day(s)" as before rather than claiming same time.
- How: `SalesReport.byDayClock` (per day, each completed order's minute, revenue, units, discount in compact arrays) and `byDay[].discountMinorUnits`; pure `src/lib/admin/same-time-core.ts` (36 self-tests); `buildComparison(..., cutMinute)` with two new measures; the cut happens after the cached whole-day read so cache keys stay date-only; `COCKPIT_CACHE_VERSION` v2 → v3. Register oversight still uses whole-day yesterday (unchanged); the phone dashboard was updated in D245b below. Test `tests/compliance/d245-cockpit-discounts-same-time.test.ts`. No migration.

### D245b — phone dashboard too (2026-11-15)

Owner (verbatim): "Thank you. Please update the phone dashboard too. medical discounts being included in the discounts total is fine as is. Thank you."

- `/admin/mobile` "Today" now shows the same six tiles in the same order as the desktop row: **Before discounts**, **Total discounts**, Revenue today, Orders, Units sold, Avg. order. Each delta compares with yesterday cut at the same Pacific time (e.g. "▲ 8% vs yesterday by 2:35 PM"), from the same `snap.comparison` the desktop uses; if a measure is missing it falls back to the whole-day yesterday delta and says "vs yesterday".
- Medical tax exemptions stay in Total discounts (owner confirmed). Register oversight's online-sales delta is unchanged. Pure `mobileKpis` (mobile-core self-tests 17). No migration.

## D246 — Pre-roll rings as a concentrate; vendor data rebuilt from the manifests (2026-11-16)

Owner (verbatim): "I need your help with some new issues I am encountering, and it will require you logging back in to supabase to query the database. the first issue, there is a product that has been miscategorized, a preroll that the system thinks is a concentrate. it is a 20 pack of .5g prerolls, 10g total. the register wont let us sell it because it is over 7g, the legal max for concentrates. I have found the exact product the register says has the issue, making sure to use the lot number to find the item in the back office, and changed its category from concentrate to preroll, type was already set to flower, it still shows up on the register as a concentrate. I have refreshed the register, closed the app and relaunched it, the register itself says it is up to date, and online and synced. the product is, "Full Flower Little Snappers - Blueberry Jaeger - 20pk (20x0.5g)
Lot 21575412712446329 · Heavenly Buds"
it also says it is linked to, "product key 21575412712446329".
the other issue I am having is regarding the vendors. we need a new and better approach to assigning vendors and brands to the products. we now have google gemini and its powerful modals, we should be using these powerful resources, in addition to the hundreds of manifests/ invoices of historical data, to link vendors and brands to the products. right now, our state of vendor data and their products, in my opinion, is horrid. lets use the manifests/ invoices as authoritative sources to first link vendors to products, and use that data first to fill out their profiles, the license number, the ubi, the phone and email, the website, etc. all of these details are on these docs, and we have every one of them stored in our database. and we have read everyone of them, I think. so lets overhaul and remodel the vendors page. we cant start from scratch per se, because I have scrapped so many menus and websites and google searches. but we need a way to take all of the "facts"  I have assigned to vendors as of right now and change them to be accurate. please query the database looking at the vendors, the vendor menus, the manifests and invoices and jsons that show the products actual vendor, the actual brands, the actual license and ubi numbers, and all that info from the real manifests so you can see how bad the vendor database is right now. I think the best way to do this is to go back through the 600 invoices/ manifests/ jsons we have stored and extract all of real and actual vendor data for the products we have on hand. please deep recon the code and do some deep research on the internet to find the proper method and technique based on our industry, based on our real data we have, and utilizing the powerful resources we have built and have at our disposal. I think this will solve the other issue where the image set on a vendor does not reach the website because there are two to three duplicates for all vendors. we need a better way to clean all of that up, its horrible. but I have you inside the database, you can actually see the discord in there, and then find the right solution that is highly tailored towards our specifically pinpointed issue. we have all the data, lets use it properly. for the first product issue, the preroll set as concentrate, please help me understand why that happened, and how I can fix it myself in the future. I always want to incorporate methods in the back office itself to fix things that get discovered through use of the system. please complete all tasks before returning back with a summary report of what was done, why, and what I need to do. please follow the standing rules. thank you. If you need help logging into supabase, stop immediately with the login page open on your browser, I will log you in. thank you."

### D246 As-built

**Why the pre-roll rang as a concentrate.** At Product Onboarding the draft for product key 21575412712446329 was approved with website category **Infused Pre-roll** (stephen@, ~2026-11-05). The register's legal-limit bucket comes from the published card's category: `infused-*`, cartridges, concentrates and RSO count against the **7 g concentrate** limit (`categoryToBucket`, sales-limits-core.ts). One 20 × 0.5 g pack is 10 g, so every sale was refused. The owner's re-file to Pre-roll on the lot page saved a `product_classification_overrides` row, but before D246 those rows were applied only on the public website. The register bundle (`loadLiveMenuAll`), order pricing and the completion gate never read them, so Refresh/relaunch changed nothing.

**Fix (no migration).**
- `loadLiveMenuAll` and `getLiveMenuItemByIdDirect` (src/lib/pos/live-menu.ts) now apply every override. They use `listAllOverrides()`, a paged read that is never cached, through the pure `applyClassificationOverrideRows`. So /api/pos/menu, order pricing, the completion gate's line category, the DOH registry and inventory tags all see the re-file.
- The lot page gets a new **"At the register"** panel (pure `register-limit-explain-core`, 18 self-tests). It shows the category the register uses, where it came from (back-office re-file vs published card), the legal bucket and limit, and whether one unit is over that limit. It flags flower-type products filed in a concentrate bucket with no infusion word in the name.
- Fix-it-yourself path: open the lot, read the panel, re-file the category, then tap **Refresh menu** on the register.
- Live check: no other on-hand Usable-Marijuana products sit in a concentrate bucket without an infusion word.

**Vendors: paperwork is the authority.**
- New pure `vendor-ledger-core` (34 self-tests). It takes every parsed manifest/invoice in `cultivera_mail_docs` (4,317 docs with a sender license) plus imported WCIA transfer JSON, and works out which license shipped each lot (barcode = lot_code).
- Authority order: document license → UBI (first 9 digits = the legal business; one business can hold several licenses) → our card.
- Measured: 2,575 lots appear on paperwork and 594 (23%) sit on a card whose license is not the document's:
  - 462: same business, second card;
  - 105: license on no card;
  - 8: genuinely the wrong business.
- 56 UBIs are spread over 118 live cards. 1,263 live lots have no brand.
- New page **/admin/vendors/ledger ("What the paperwork says")**, linked from the Vendors page. It covers, in order:
  1. lots on the wrong business (one-click move);
  2. licenses no card has (save on the chosen business: fill a blank license, or add an archived "license card" merged into it, plus a manifest alias so receiving follows it);
  3. cards that are one business (same UBI/license), using the existing audited merge;
  4. brand fills where the paperwork-confirmed business has exactly one brand.
- Every action requires vendors.manage, re-reads the paperwork first, refuses on a partial read, writes only where the row still has the value the ledger saw, is audited, and deletes nothing.
- Vendor detail page: new **"What the paperwork says"** panel (licenses seen, printed names, doc counts, last seen, UBI, misfiled lots).
- Public /vendors: `collapseMergedVendorProfiles` folds merged cards into the survivor. A logo or text set on an archived duplicate now shows on the live card when the live card has none (pure, 13 self-tests).

**Not done (needs owner go-ahead).** Contact details (phone/email/address) from the 8,663 invoice PDFs that have no text layer would need Gemini to read each PDF. Those would land as drafts in the existing AI-drafts review, and the accept allow-list would need phone/email/website added. This was deliberately not run against production in this PR.

**Checks.** Scoped tsc clean; eslint clean on changed files; 248 vitest files on the affected surface pass (two source pins updated for the deliberate D246 changes, plus the new d246 plumbing test); ALL PURE SELF-TESTS PASSED.

## D247 — Fast back-office saves (no more 300-second clicks); hand-picked vendor merge that keeps brands; Gemini batch reader for unreadable invoice PDFs (2026-11-16)

Owner (verbatim): "thank you. yes lets have gemini batch read these pdfs if you think it is the better option to use over llama parse. I want this feature to be something that I run from the back office, and runs on the server so it doesn't prevent me from continuing my work. I want this to help with the merge vendor logic. there are a couple of vendors with a brand or few brands, and the system is treating the brands as standalone vendors. I need a way to manually select two or more vendors to merge into one, with each brand absorbed getting added to the vendors profile. please build this enhancement, then I want to move on to a more important issue I am having. I need you to log into supabase, and query the database looking for why the back office is having such a hard time saving data from button clicks, specifically speaking about the onboarding page, but it is not limited to that page by any means. why is it taking so long? is there a way to click the apply or save or whatever button, it goes onto the server or where ever, and then we move on? right now several times it will get all the way to 300 seconds and then die. we need to either move these saves and button clicks on to a thread that does not prevent us from moving through the products onboarding them or doing whatever in the back office. the enrichment page is terrible too. surely there is a better way to enhance and improve on this. is there deep research that can be done to find the right solution? is there community resources and solutions to the same or similar problems that they worked out collectively? are there more professional expert approaches to improving speed and efficiency while working through the products? we have thousands to get through, so it needs to be more efficient somehow. we have to speed it up so a button click does not hold us back. please do your very best to fix this issue. go above and beyond. follow the standing rules. thank you."

### D247 As-built

**(C) Fast saves: heavy work moved off the click.**
- **Approve on Product Onboarding** (/admin/inventory/drafts) no longer rebuilds the whole live menu inside the click.
  - `approveDraftWithPrice(..., { backgroundStaging: true })` queues the delivery on a new coalesced background queue: pure `menu-restage-queue-core` (31 self-tests) plus the server `menu-restage-queue.ts`.
  - The queue holds one site_settings row (`menu_restage_queue`) written by compare-and-swap, with a lease and retries.
  - The rebuild starts right after the response. The every-minute worker `/api/cron/lookup-jobs` is the fallback (`restageIfTime`, only when the route has budget plus slack left).
  - An approval that lands during a rebuild is rebuilt again (never lost). A failed rebuild stays queued with its error.
  - Any queue failure falls back to the old inline rebuild. `MENU_RESTAGE_BACKGROUND=off` switches back to inline.
  - The page shows a "menu updates" status line, and only the clicked row is greyed while it saves (`PendingRowMark`, `tr[data-row-pending]`).
- **Publish / Accept on Enrichment** (/admin/products): the knowledge-base writeback runs after the response (`writeBackOnPublishAfterResponse`, audited `product.kb_writeback`).
- **Migration 0366_media_search_fast** (owner applies by hand): a trigram index on media_assets text, and `media_search` narrows candidates through indexed lookups first. Results and thresholds are the same as 0352. A rollback is included. No editor-safe copy is needed: the file has no transit hazards.

**(B) Hand-picked vendor merge that keeps brands** (/admin/vendors/merge, "Merge vendors you pick").
- Search any live vendors (name, legal name, DBA, license or website), add 2 to 5, pick the one to keep, preview, and tick confirm.
- With "Add the merged-in vendors as brands" (on by default), each merged-in card that has no brand becomes a brand on the kept card before the merge runs:
  - the brand is published if the vendor was published;
  - it copies the website, about, mission, philosophy and logo;
  - an orphan brand with the same name is claimed instead of duplicated;
  - a brand owned by another vendor is never taken.
- Products, drafts, enrichments and lots of the merged-in vendor that had no brand get that brand. Existing brand ids are never overwritten.
- Pure `merge-brand-absorb-core` (23 self-tests) plus `merge-brand-absorb.ts`. Absorption failures stop the merge ("Nothing was merged"). The merge itself is the existing audited `merge_vendors_v2`.

**(A) Gemini reads the unreadable vendor PDFs, from the back office, on the server.** Live count at build time: 8,663 waiting, 93 of them over 14 MB (marked "too large", never sent).
- New panel **"Read the unreadable PDFs with Gemini"** at the top of /admin/vendors/ledger, with Start, Pause, a live status line and an auto-refresh while it runs.
- Start queues every `cultivera_mail_docs` row with status 'unreadable', kind 'pdf' and a stored file (8,663 measured), then reads them on the server:
  - the first run starts right after the click (200 s budget);
  - after that, the every-minute worker carries on in quiet minutes (300 s per run), until all are read;
  - it runs four PDFs at a time.
- Each PDF goes to Gemini (`AI_PDF_READ_MODEL`, default `gemini-3.5-flash-lite`) with a strict JSON schema: sender name, sender license, UBI, document type/number/date, and package ids.
  - The answer is cleaned: only an exact 6-digit license, never our own 413541, never "Greenway" as the sender.
- The answer is written to the row's `vendor_label` / `vendor_license` / `barcodes`. The note becomes "Gemini read <date> (<model>): …", with the old note kept.
  - The row stays 'unreadable', so menu import is unaffected.
  - Each row is written once: too-large (>14 MB), missing or rejected files are marked and never resent.
- Safety:
  - a compare-and-swap state row (`pdf_gemini_read_bg`) and a lease (one run at a time);
  - Pause takes effect between pages;
  - the monthly AI budget is checked before every page, and usage is logged as `vendor.pdf_read`;
  - a Gemini outage (no key, 401/403/429/5xx, network) never marks a PDF, and after 3 failed runs in a row the reader pauses itself and shows the reason.
- Pure `pdf-gemini-read-core` (32 self-tests) plus `pdf-gemini-read.ts`.
- **Feeds the merge logic:** the vendor ledger now reads parsed manifests **plus** Gemini-read PDFs with a sender license, so more lots, licenses and duplicate cards show up on /admin/vendors/ledger and on each vendor's "What the paperwork says" panel. The summary line counts them separately.

**Owner actions.**
1. Paste `supabase/migrations/0366_media_search_fast.sql` into the Supabase SQL editor and run it. Checks and rollback are in docs/MIGRATIONS_TO_RUN.md.
2. Press **Start reading** on Vendors → What the paperwork says.
3. Optional settings: `AI_PDF_READ_MODEL`; `MENU_RESTAGE_BACKGROUND=off`.

**Checks.** d247-fast-saves (28 tests: queue, absorption, PDF reader with fake database/storage/Gemini, wiring pins) plus the affected cron, ledger, onboarding and product suites; pure self-tests; scoped tsc; eslint on changed files.

## D248 — Payroll command center: hours, time cards, adjustments, gross and taxes to compare with Sage (no journals, no forms) (2026-11-17)

Owner (verbatim): "Thank you! I will apply that now and test. I’m the meantime, we need to work on a new area, employee hours and payroll. I don’t want to use our payroll setup yet, but I do want to test it to see if it can generate the proper gross amount, and roughly the right amounts for the majority of the taxes based on the w2 data I entered into the system. I need a way to set the pay Friday and pay period. I need a much better, more enterprise way of managing time cards, adjustments, stats, charts, graphs, anything that an expert, professional enterprise grade system would have for managing payroll. Sick time, breaks, overtime, total hours per week, total per period, gross pay, rough fed tax, all other taxes should be accurate. Please make sure I have the proper hub/ command center for owner and admin to manage all things employee payroll. Look for all things in the system repo. I want to utilize all payroll features. We just don’t need to book any journals or worry about reports and forms. I just want to take the hours worked and calculate all things employee payroll for me to compare with sage. Please break this up into several slices. Push and merge often, the sandbox is very unstable, protect the work at all costs. Go above and beyond. Put on your cpa cfo accounting cap and give me the best employee payroll solution imaginable. It should fit in perfectly with our back office. Please make sure to add as much value as you can. Follow the standing rules. Thank you!"

Also asked (same thread, answered, no code): whether to stay on Supabase Small compute after the bulk onboarding / enrichment / image work ends. Answer given: stay on Small, apply 0366, re-check Reports in a month (cache hit 99.95%, DB 987 MB, files in storage not memory).

### D248 slice 1 as-built — pay schedule, workweek, pay calendar, command center hub

- `/admin/payroll-center` (Employee menu, owner + admin via `settings.manage`): where payroll stands today (next payday, current period, who is ready to calculate, calendar coverage), a set-up checklist (schedule, workweek, periods, pay rates, W-4s), and every payroll tool in the order the work is done (books-side screens listed for the owner only).
- `/admin/payroll-center/schedule`: set the pay Friday (one real payday), weekly/biweekly, days from period end to payday, and the bank-holiday rule (one `site_settings` row `payroll_pay_schedule`); set the workweek (`company_profile.workweek_starts_on`, the column the timesheet engine reads, with advice when it disagrees with the period start); preview any year's pay calendar against what is on file and add the missing periods as **planned** rows in `pay_periods`. Existing periods are never changed; clashes are skipped and listed.
- Pure core `src/lib/payroll/pay-schedule-core.ts` (51 self-tests): wages taxed in the year PAID (a Fri Jan 1 2027 holiday payday moves to Thu Dec 31 2026 and is flagged as 2026 wages), never pays before the period ends, unknown holiday years flagged not assumed open, no field ever defaulted.
- Every save audited (`payroll.schedule.save`, `payroll.workweek.save`, `payroll.periods.generate`). No journals, no forms, no money moved. No migration.

### D248 slice 2 as-built - Time cards

- New screen `/admin/payroll-center/time-cards` (owner + admin, `settings.manage`; new "Time cards" tab and hub tile). Pick any pay period (defaults to the one containing today).
- KPIs: hours worked, regular / overtime (over 40 per fixed workweek, 1.5x), sick hours used, unpaid break hours, ready-to-approve count, meal-break flags, manager edits; the pay engine's straight-time + OT gross for clean cards.
- "Hours by day" bar chart for the whole store; an "Everybody this period" grid (per-workweek hours, regular, OT, total, breaks, sick, flags, period totals), fix-first rows on top.
- One card per employee: each workweek (partial weeks marked, progress bar to 40h) and each day with every punch (breaks in gold, open punches in red, manager edits tagged), meal-break flags (WAC 296-126-092) on the day, work / break / sick minutes per day.
- Exceptions per card: open punch and over-24-hour punch (block, same as the pay engine's IMPLAUSIBLE_SHIFT), 12h+ shift, meal-break flags, partial workweek (warn), overtime / near-overtime / manager edits (info), no hourly rate (block), and a cross-check against the pay engine (`computeTimesheetForPeriod`) that prints any disagreement instead of hiding it.
- Fix in place: "Adjust" on any punch and "+ punch" on any day call the existing audited time-clock actions (`editPunchAction` / `createPunchAction`, `staffing.manage`, reason required, audited `timepunch.edited` / `timepunch.created`). No new punch writer.
- "Approve hours" (`approveTimeCardsAction`, audited `payroll.hours.approve`) re-runs the pay engine at the moment of the click and refuses while any employee is refused; it calls the same `approvePayPeriod` as the owner's timesheet screen (never a locked period). Approval books and pays nothing.
- Pure core `src/lib/payroll/time-card-core.ts` (54 self-tests, registered); read-only store `time-card-store.ts`; vitest `tests/compliance/d248-time-cards.test.ts`. No migration.
- Live data note (2026-11-17): several register punches run past 24 hours (e.g. Zachary Smith 55.8h from Nov 13, 31.9h from Nov 2, 24.0h from Nov 11) - missed clock-outs. The time-card screen shows them as "Fix first" and the pay engine will not compute those employees until they are corrected with a reason.

### D248 slice 3 as-built - Pay preview (calculated register to compare with Sage)

- **Page:** `/admin/payroll-center/pay-preview` (owner + admin, `settings.manage`), "Pay preview" tab + hub tile. Calculate-only banner.
- **Source of every number:** the existing pay-run engine via `loadPayRun(periodId)` (Pub. 15-T worksheet 1A federal, FICA with wage base + additional Medicare, WA PFML split, WA Cares, L&I per hour, FUTA, SUTA, garnishments). The new code calculates no tax; it lays the engine's answer out and checks it re-adds.
- **Register:** one row per employee, columns in Sage paystub order (regular/OT hours, regular/OT pay, gross, federal, Social Security, Medicare, addl. Medicare, PFML, WA Cares, L&I, garnishments, other deductions, net), employer-side table (ER SS, ER Medicare, FUTA, SUTA, ER PFML, ER L&I, employer taxes, total cost), totals row over computed rows, "Adds up" check per row, single-employee paystub view (`?emp=`), effective-rate bars, CSV download (titled "CALCULATED FOR COMPARISON ONLY").
- **Beside gross, never added:** sick hours taken with an estimate at the regular rate, and tips from drawer closes - adding them would change every tax and the engine has not taxed them.
- **Refusals shown, not guessed:** a firm-wide stop (e.g. RATES_NOT_ON_FILE) names each missing rate; employees the engine could not compute are listed with its reason and kept out of totals; statutory-default W-4 employees are named (Sage will differ if it holds a W-4 for them).
- **Files:** `src/lib/payroll/pay-preview-core.ts` (pure, 40 self-tests, registered), `src/lib/payroll/pay-preview-store.ts` (read-only), `src/app/admin/payroll-center/pay-preview/page.tsx`, `tests/compliance/d248-pay-preview.test.ts` (10 tests).
- **Live note (2026-11-17):** no pay periods exist yet, so the page shows "No pay periods yet" until the schedule is set and periods generated. All 2026 pay dates have every rate on file; 2027 pay dates are refused until the 2027 rates are added to the rate registry. No migration.

### D248 slice 4 as-built - Compare with Sage

- **Page:** `/admin/payroll-center/compare` (owner + admin, `settings.manage`), "Compare with Sage" tab + hub tile. Calculate-only banner.
- **How:** pick a period, pick an employee, type Sage's figure on each paystub line (same 23 lines as the pay preview), save. Or download the pay-preview CSV, type Sage's numbers over ours, and paste it back - names must match exactly, any unknown name or bad amount stops the save (nothing partial, nothing guessed).
- **Verdict per line:** Match (to the cent), Within tolerance, Off, Not entered, Not computed - with ours, Sage's, the difference (ours minus Sage) and the tolerance + reason on screen. Tolerances follow the owner's words: hours and gross exact (1 cent rounding), federal income tax "rough" (within $5 - Sage may use the wage-bracket table, we use the percentage method, both lawful), every flat-rate tax within 2 cents, net within $6 (it carries the federal difference).
- **Summary:** employees compared, lines matched / within / off, and a per-line table of where the differences are.
- **Storage - MIGRATION 0367 (owner applies by hand):** `payroll_sage_comparisons`, one row per pay period, service role only (RLS on, revoked from anon/authenticated) because per-employee pay must not be readable by every staff login as `site_settings` is. No FK (pay_periods is emptied by the factory reset; this table is KEEP). Until applied, the page shows the calculated side and says "One database step first". Every save audited (`payroll.sage_compare.save` / `.paste`).
- **Files:** `src/lib/payroll/sage-compare-core.ts` (pure, 41 self-tests, registered), `src/lib/payroll/sage-compare-store.ts`, actions `saveSageEmployeeAction` / `pasteSageCsvAction`, `src/app/admin/payroll-center/compare/page.tsx`, `tests/compliance/d248-sage-compare.test.ts` (11 tests), migration + rollback, MIGRATIONS_TO_RUN entry, factory-reset KEEP rule, schema-tables regenerated, migration-order guards bumped to 0367.
- **CI note:** the DB contract (`db-contract.generated.json`) was regenerated for the new table, and the client-bundle-purity sweep was given a 60 s timeout (a slow CI runner tripped the 5 s default at 5.2 s - not a real reach).

### D248 slice 5 as-built - Stats and charts

- **Page:** `/admin/payroll-center/stats` (owner + admin, `settings.manage`), "Stats" tab + "Stats and charts" hub tile. Calculate-only banner. Works straight from the time clock - no pay period needed.
- **Range:** last 4 / 8 / 13 / 26 workweeks (default 8; core clamps 1-52), oldest first, weeks start on the company workweek day.
- **What it shows:** KPIs (total hours, overtime hours and share, estimated labor, break compliance, sick used / balance); bar charts of hours per week (regular vs overtime), estimated labor per week, average hours by weekday and coverage by hour of day (Pacific, DST-aware); a person-by-week heat table (over 40 / near 40 highlighted); a per-employee table (hours, OT, weeks over 40, weeks near OT, long shifts, break compliance, estimated labor, sick used and balance); and a weekly detail table.
- **Never guessed:** open punches and punches over 24 hours are left out and counted on screen ("fix these first"); employees with no hourly rate on file are named and left out of the labor estimate; with no workweek set, weeks fall back to Sunday and overtime is shown as not split (it is a per-workweek rule). Labor is an estimate (straight time + half-time OT premium at the current rate) - the pay preview is the real number.
- **Files:** `src/lib/payroll/payroll-stats-core.ts` (pure, 43 self-tests, registered), `src/lib/payroll/payroll-stats-store.ts` (read-only, every punch and sick-ledger read paged in full with `pagedAllChecked` - a failed page stops the stats rather than showing a short list: company_profile, employees, employee_pay, time_punches, sick_leave_ledger - a sick read failure is a warning, not a crash), `src/app/admin/payroll-center/stats/page.tsx`, `tests/compliance/d248-payroll-stats.test.ts` (9 tests). No migration.

## D249 - Migration 0366 fails in the SQL editor; PR #1838; make sure 0367 runs (2026-11-17)

> "thank you. I tried to apply migration 366, and it fails, "Error: Failed to run sql query: ERROR: 42501: permission denied to set parameter "pg_trgm.similarity_threshold". also, there is an open pr in my git repo, pr #1838, can you look at that and do what needs to be done with it. fix the migration and make sure migration 367 is fine to run and wont produce any errors. follow the standing rules. thank you."

### D249 As-built

- **Cause:** 0366 declared `set pg_trgm.similarity_threshold = '0.29'` (and the word variant) as function `SET` clauses. Postgres refuses that for a non-superuser when the setting is an extension placeholder (the Supabase SQL editor login is not a superuser), giving 42501. Reproduced on a local Postgres as a non-superuser.
- **Fix (0366 edited in place, never applied successfully):** the two `SET` clauses were removed. The function body now saves the caller's values, sets both thresholds to 0.29 with `set_config(..., true)`, runs the same candidate + ranking query, and puts the values back. Ranking, arguments, columns and the service-role-only grant are unchanged.
- **Proof:** on a fresh local Postgres as a non-superuser, 0366 applies, re-runs cleanly, and on 3,000 synthetic photos the ids, scores and totals for 14 searches (including paging, limit 200 and the archived filter) are identical to the 0352 body taken from the rollback file. A plain login calling it in a fresh session gets the right results, and its own threshold is back to 0.3 afterwards. Live (read-only) check: the index from the failed attempt already exists, and `media_search` is still the 0352 body. Re-running 0366 skips the index and replaces the function.
- **0367:** applied twice as a non-superuser on a fresh local Postgres with no errors. Its check SQL returns RLS on and 0 rows; anon and authenticated cannot read it, service_role can, and a non-object `entries` is refused by the check constraint. It is not yet on the live database (`to_regclass` confirms), and no transit hazards were found.
- Test pin updated in `tests/compliance/d247-fast-saves.test.ts`: no `set pg_trgm.` clause may return, and the set and restore `set_config` calls must be present. MIGRATIONS_TO_RUN 0366 entry notes the fix and adds a `fixed_body` check.


## D250 - Full examiner data set: load it, make the last two weeks ready, finish the cleanup (2026-11-17)

> "Ok, this should now be the full data set we need to start uploading to ccrs and begin the clean up process. please get these records in the system along with the last set I uploaded earlier. then work on anything needed for me to make the last two weeks worth of uploads are ready to go and accurate. recon and fix and update and enhance the clean up process. make the process incredibly easy for me. brian has given us every answer we need to clean it all up quickly. so reference those answers if needed. lets finish this branch off once and for all. I have now passed all 13 tests in preprod, so the system is fully capable of communicating with the states ccrs system. please make sure to go slow and do not miss anything. everything needs to be properly connected so we can have a clean and accurate ccrs that matches what we carry physically. please break it up into slices, push and merge often to keep the work safe from the unstable sandbox. return back when you have completed all tasks with a summary report of what was done and what i need to do. follow the standing rules. thank you."

Files received: `11_17_datarequest.xlsx`, `Data_Request_11_17_26_inventory.csv`, `Data_Request_11_17_26_sales.csv` (and the 11/13 pair, `Data_Request_11_13_26_inventory.csv` / `_sales.csv`). Hashes and measured facts are in `docs/ccrs-bible/evidence/2026-11-17-examiner-delivery/README.md`; the data itself is LCB data and is not committed (public repo).

### D250 As-built

- **Slice 1 (evidence):** delivery README (md5 + sha256, exact headers, measured profile, the Name join and twin finding, U-68 answered, week 11/01-11/07 cross-check); bible Parts 13, 12, 09 and the cutover checklist updated.
- **Slice 2 (pure delivery core):** `ccrs-delivery-core.ts` reads the four delivered CSV layouts and the three xlsx sheets by exact header and plans the merge on top of the 9/18 seed. It never writes a row our files touched, and every change carries a STALE guard. Tests: d250-delivery-core (vitest), the self-test, and mutations M533-M542.
- **Slice 3 (the load):** migration 0368 (delivery-load tables + the guarded `ccrs_apply_delivery`, PG check registered first), the "Load the examiner's delivery" panel on the CCRS Records page (drop the five files, review the check, type LOAD) and the CLI `scripts/compliance/load-ccrs-delivery.ts` (plan, then `--expect` + `--sql-file`/`--apply`). End-to-end on scratch Postgres with the real files: 68,581 new rows and 5 provenance files; a second run plans nothing. 18 tests; mutations M543-M550 all killed.
- **Slice 4 (the two late weeks):** `ccrs-late-weeks-core.ts` plus the hub panel "Late weeks: ready to upload?" give each unrecorded week since 11/01 (oldest first) one verdict and the exact steps: load the delivery first, answer waiting files, fix blocking errors, then upload in group order with the examiner's spacing `[EXAM2 L0029]` and record. Every held row has a named reason and a next step, and the groups the load releases are marked. Hand-over day: Cultivera filed 93 lines dated 11/01; ours are 89 different sales with our own GWY- ids, so they are sent as they are (`[G L1390]`, `[EXAM2 L0008-L0009]`). Tests d250-late-weeks (20), M551-M560 killed.
- **Slice 5 (the clean-up, made easy):** one switch, `--brian`, carries the examiner's answers: nominal cost 0.01 (4c `[EXAM2 L0033]`), the strain already filed kept unchanged (4d `[EXAM2 L0035]`), Update first and Reconciliation after its email at most 15 minutes apart (4a `[EXAM2 L0029]`), and lots already at 0 left alone (4b `[EXAM2 L0031]`). `--composite 2026-11-17` reads the whole CCRS picture (9/18 seed + loaded delivery) from the ledger, so no copy files are needed; it refuses until the delivery is loaded and never zeroes a lot we hold or our files touched. U-56/U-57/U-58 marked answered. Tests d250-cleanup (16), self-test floor 30, M561-M569 killed.
- **Slice 6 (owner checklist):** `docs/ccrs-bible/evidence/2026-11-17-examiner-delivery/OWNER-CHECKLIST.md` gives the seven steps in order: 0368, the load, the late weeks, the count list, the clean-up, the adjustments, and the fresh copy and its check. It is linked from the evidence README, Part 09 and the cutover checklist. The email asking Brian for an updated copy after the clean-up (the owner's wish above) is drafted outside the repo.

Owner follow-ups during D250 (verbatim):

> "Please continue. Will you real quick in the chat as you work tell me what all it is you are working on. The system was already ready to submit to CCRS, I passed all 13 tests with real data generated from real activity. You have been working on things for many hours now, several slices worth. What is going on? Did you find something drastic or something? I just want to be more in the loop about what's happening. I didn't think it'd be this much work. All I gave you was the updated CCRS account info. Please continue. Follow the standing rules. Thank you."

> "Thank you, I appreciate you letting me know all of this. Please complete slice 5 and 6. I just wanted to make sure all was well. I am looking forward to emailing Brian to send us an updated CCRS report after we do the clean up to see that it worked. Follow the standing rules. Thank you!"

## D251 - Fix the lots held back from week 11/01; combine the duplicate ids; explain the 8 unknown lots (2026-11-18)

> "Thank you! Please fix the issues you can fix. It'll take Brian 2 weeks to get back about it. Let's just combine and test uploading them. Please explain better what the 8 unknown lots are. These show up in our system, but not CCRS? So, I should make sure they exist physically and if not remove them from our system doing nothing in CCRS about it? I will work on my tasks while you work on yours. Follow the standing rules. Thank you!"

Context: production week 11/01 succeeded except Sale (`Sale__20261117T231541807.csv`).

### D251 As-built

- **S1 (held-back fixes):** `ccrs-held-back-fix-core.ts`. Restock lots get their own Product from their visible card; E8 lots send CCRS's filed InitialQuantity; re-used CCRS ids become one combined row; blank strains take the strain CCRS filed; on production, silence after 60 minutes records success. Tests d251-held-back-fixes (13), self-test (23), mutations M570-M579. The 8 unknown lots: check physically; gone → zero them in our system, nothing in CCRS; present → a deliberate Insert release is still needed.

## D252 - Production answers hours later; what broke in the 11/17 files (2026-11-18)

> "thank you. i was wrong again. ccrs does send confirmation emails for both success and fail, just hours later. so now I know about more failed files. I will upload them for you to see and help me work through. log back in to supabase so you can help me if needed. here are the success emails, [Area_413541_20261117220514_20261118T148392.csv processed (submitted 11/17 10:43:18 PM), Product_413541_20261117220515_20261118T148408.csv, InventoryAdjustment_413541_20261117220517_20261118T159563.csv (submitted 11:15:37 PM), InventoryTransfer_413541_20261117220518_20261118T159579.csv] I will upload the failed files. now that we have the complete picture with the status of every file uploaded. help me understand what broke and what needs fixing, or if everything is fine and we just needed to wait longer before uploading the next batch. let me know what you think about this. follow the standing rules. thank you."

Context: error files `Inventory__20261118T020015199.csv`, `Strain_20261118T014836797.csv` and (earlier) `Sale__20261117T231541807.csv`.

### D252 As-built

- **S1 (order and names):** Sale's 313 refusals were timing (checked before Inventory was processed); the walkthrough now waits for each group's email (`ccrs-upload-gate-core.ts`). The 7 Inventory refusals were garbled Product names from the examiner's export; ledger names are repaired on read (`ccrs-name-repair-core.ts`). Strain's 11 duplicates are harmless. Error and success subjects recognized (U-65, U-66 answered); D251's silence = success reverted. Tests d252-order-and-names (10), self-tests 17 + 11, mutations M578, M580-M587. U-84 opened.

## D253 - Our own CCRS upload automation, assisted (option A) (2026-11-18)

> "Thank you. I will finish the week 1 upload. We probably won't be given integrator access. So I want to build our own automation system. I will enter my credentials into the back office and it will do everything for me. Please build this for me now. Enterprise grade. Professional expert grade. Go above and beyond. Follow the standing rules. Thank you!"

After the risks were laid out (CCRS has no API for licensees; option A = the owner logs in, option B = stored credentials):

> "thank you. my wa.gov account only requires a username and password. there is no two factor authentication on my account right now. I am fine with option a first until we are granted integrator status. the reason I want to automate is obviously, waiting hours in between uploads is ridiculous. I will log in, and then you can upload the three batches, waiting for each email response before uploading the next set. please build it this way for me. please draft the email for brian. follow the standing rules. thank you."

> "you are logged in now. please continue. follow the standing rules. thank you."

Later (2026-11-19), mid-build:

> "please continue. follow the standing rules. Also, just a heads up. all of week 1 has been uploaded and accepted. I am now working through week 2. at the end of this round. please let me know what I need to do to set up the partial automation, as well as what I or we need to do to begin the clean up process. thank you."

Owner authorization recorded (AGENTS.md rule 3 exception): while a run the owner started is running, the system uploads the files of that run to CCRS from the owner's own logged-in CCRS tab, and applies CCRS's emails about that run's environment through the same Apply the owner's button uses, so the next group can go. Credentials are never stored (option A).

## D254 - Keep the CCRS login alive while a run waits; log-in alert; PREprod test files (2026-11-19)

Owner question (no code edits asked for in it):

> "Thank you. I have a question/ concern. I have noticed that it takes so long between uploads, that we get auto logged out. Is there a way to add to the upload logic to do something that will keep the site alive while we wait for the emails to arrive. The second thing I need help understanding is about the cleanup. I did a full store inventory count on October 30th, scanning every single item. It’s how I migrated from Cultivera to our new platform. My understanding was we were going to use this audited inventory report to clean up CCRS. Can you please let me know your opinion on this. No code edits."

After the answer (keep-alive plus a log-in alert; the 10/30 count drives the clean-up):

> "thank you. yes, please build the keep alive and alert system as a back up plan. also, please update the email to brian with that question. I will let you know when week 2 is finished. please provide for me 7 test files to upload to the preprod env to test the autobot. one for each batch. please complete all tasks before returning back with a summary report. follow the standing rules. thank you."

## D255 - Uploader refused to start on 21 hidden CCRS emails; held-back reminder; clean-up walkthrough (2026-11-19)

> "thank you. week 2 is now completed with out error. I have the chrome extension set up and connected to the back office. when I try to use it, I get this error, "21 CCRS email(s) wait to be applied (first: PRE: CCRS Processing Successful; PRE: CCRS Processing Successful; PRE: CCRS errors for file: Area_413541_20261020163351_20261020T16440.csv). Apply or set them aside in "CCRS email" first: one may answer a file this run would send again." I have cleared every email in the list. I am on preproduction on the back office and am logged into preprod ccrs. can you help me figure out what the issue is. if you need to log back into supabase to query the database, please do so. after we get this nailed down, I want you to remind me what I need to do to fix the few products that are being held back. then, please query the database again so you have an exact understanding of what all we will be cleaning up. I want you to hold my hand through the clean up. it is a very daunting thing for me to do this, so I want you to help me maintain confidence in our system. you will query the database and make sure what we are doing makes sense, and is the right thing based on the facts we have from the migration, our own intake, and our own data generated. please fix the autobot for me first, then remind me what I need to fix product wise, then query supabase for the cleanup data you need. then return back with a summary report and a handheld walkthrough of what we are going to be doing. lots of details please. follow the standing rules. thank you."


## D256 - Ready the clean-up system: reused barcode pairs, medical flag, garbled strains, clean-up panel (2026-11-19)

> "Thank you. I will look into the lots that didn’t finish being received. They could be anomalies. The $5 budtender specials are ways the vendors get around the sample limits. They sell us $2 dollar products that we sell to employees for $5. They could be added to the cart on the website by customers, so I found that if I hide them, they disappear from the menu, but I can still scan and sell them at the register. Eventually it may be worth building something more deliberate to account for this, but it’s not the concern for now. The 8 old Cultivera lots are gone. I will set the strain and recount the 4 lots. Please complete the 4 tasks to ready the cleanup system. The reused barcode pair, medical flag, repair garble, add cleanup panel. Break it up into slices and push and merge often to protect the work from the unstable sandbox. Also, we are running low on credits, this round needs to be extremely lean. I want the cleanup process, but it isn’t totally necessary. I’m hoping doing so will give Brian reason to give me api access to CCRS. If we can demonstrate a higher degree of responsible and accurate reporting, they why wouldn’t they. But very little testing please. Consume as few resources as possible completing this last hurdle. Follow the standing rules. Thank you!"

## D257 (verbatim)

"thank you. I have since cleaned up all of the lots by hand except for the 8 I need to zero out in our system. can you provide the lot numbers or a way for me to find them in inventory so I can mark them 0. will me marking them 0 in the system add them to the weekly upload? would that fail getting uploaded? as for the lot with the strain name ccrs does not know, the product's own name is "jaba", strain "jaba". can we create this strain and add it to ccrs ourselves? I dont want to change the strain name of the product because its strain name is set correctly. I have tested the autobot, and it worked flawless on preprod. but it is quick, so the real test will be this weekend with the added delays in between batches. ill let you know how that goes. back to the clean up. I tried to generate W1, and I get this error when I get to the "store the file" step. the error, "The files fail their own checks; nothing was stored. Inventory_413541_20261119134916.csv row 1311: Inventory row names Product "Refine LOUD RESIN x Fire Bros - Pavé - 1g [ H ]", which CCRS does not hold and this emission does not create ("Invalid Product" [G L0579]) | Inventory_413541_20261119134916.csv row 1609: Inventory row names Product "Full Spec Cadet Cartridge 9lb Hammer #6", which CCRS does not hold and this emission does not create ("Invalid Product" [G L0579]) | Inventory_413541_20261119134916.csv row 1617: Inventory row names Product "Full Spec Cadet Cartridge Purple Punch (I)", which CCRS does not hold and this emission does not create ("Invalid Product" [G L0579]) | Inventory_413541_20261119134916.csv row 1624: Inventory row names Product "Full Spec Elite Cartridge  MOTAvated (SH)", which CCRS does not hold and this emission does not create ("Invalid Product" [G L0579]) | Inventory_413541_20261119134916.csv row 1641: Inventory row names Product "Full Spec Elite Cartridge  MOTAvated (SH)", which CCRS does not hold and this emission does not create ("Invalid Product" [G L0579])". please log in to supabase if you need to, to query the database to help you fix it. please be as efficient as possible. test as little as needed. we are in budget savings mode. please do your best to compromise quality with cost. follow the standing rules. thank you."

## D258 (verbatim)

"I don't have access to the original inventory file uploaded to the CCRS with wave 1. Please log in to supabase to find it for me. I received an error email with the lots that failed. Please work through the list and fix what we need to fix to continue cleanup. Follow the standing rules. Thank you. Remember to be lean and efficient. Spend as little as possible. Thank you."

## D259 (verbatim) - Employees cannot log in (2026-11-19)

"thank you. I will review the new pages and get back to you about any issues. in the meantime, please log back in to supabase and query the users and user login. my employees are struggling to log in. I create the users, set the password, and email and all that. but it keeps giving me wrong credentials. can you look into what I and or we are doing wrong so we all get logged in to the back office and get work done. no code edits, just let me know what I need to do please. thank you."

### As-built (D259)

No code edits, as asked. Read-only findings delivered to the owner: every auth user is confirmed, unbanned and has a password. Accounts created in the Supabase dashboard (not Admin -> Users -> Invite) get a staff profile from the 0127 trigger as readonly with active=false, so a correct password signs in and is bounced back to the sign-in page. Fix: activate the person and set the role in Admin -> Users; always invite from Admin -> Users; do not delete and re-create accounts; use only the newest reset link (the reset email rate limit was hit).

## D260 (verbatim) - Cultivera average day of the week vs ours (2026-11-20)

"I want to change gears and add a feature to the Cultivera benchmarks reports page. I want to see the average day of the week from Cultivera. Total sales, total discounts, sales before tax, excise tax, sales tax, cost, a break down of the types/ categories that make up those numbers, etc. I want to be able to see what an average Thursday looked like on Cultivera, compared with what an average Thursday looks like on ours. And many other like kind comparisons. I want to see if our discount management system is paying off. If we are making higher margins now, if we are selling more or less now. The discounts are much more accurate on our platform, as in, we are less generous. I want to see if this system is paying off. We have all the data from Cultivera in our system already. I know their formulas are trash, but it's what I used for a long time, so it's fine if I see what I'm used to seeing from them. I just want to see if we are outperforming Cultivera and making more profit per day. Please add enterprise grade comparison analytics for me to easily see how we performed on Cultivera vs how we are performing now. Be as lean and efficient as possible. We are in budget mode. Test as little as possible. Follow the standing rules. Thank you."

### As-built (D260)

- New owner-only page Reports -> Cultivera Benchmark -> "Average day: Cultivera vs us" (/admin/reports/cultivera-benchmark/weekday), button on the benchmark page. No migration.
- Cultivera side: the archived sales_lines parts (sha256-checked), every line summed per Pacific day exactly as Cultivera's daily report (measured equal to the cent on 2026-11-20). NetSales is "sales before tax". Their one TotalTax is split excise : sales by the tax-setting rates on cannabis lines (measured 0.463 = 37% + 9.3%); non-cannabis tax is all sales tax. Cached for 7 days per archived run (read once, not per view).
- Our side: completed orders from the cut-over to today, the same pre-tax formulas as the benchmark (regular price = gross, charged = net), excise and sales tax with medical exemptions, cost from each sale's own COGS entry. Orders with no COGS entry (140 of 2,838 on 2026-11-20) count in sales; margin and profit are measured on costed sales and the page says how much was costed.
- Shows, per chosen weekday (or all days): profit per day, sales before tax, margin and discount rate cards; a full average-day table (orders, units, gross, discounts, discount rate, net, excise, sales tax, total with tax, average ticket, cost, gross profit, margin) with differences; a category-group breakdown (Cultivera's ~78 names and our 14 slugs mapped to 9 groups, unknown -> "Other"); and all seven weekdays side by side. Cultivera period: all history before the cut-over, or the same dates one year earlier.
- Tests: cultivera-weekday-core self-tests (12) in run-pure-selftests; nav-gate known list updated.

## D261 (verbatim) - Book the good lines, auto top-up short lots, owner tool for unbooked sales (2026-11-20)

"Thank you. Am I understanding this correctly, if a transaction has 3 items in it, two of which are fine and sell no problem, and one is broken. The full transaction with all three items is rejected from the system? If so we need to fix that so it records the good items. We need a system that is smarter with regard to these products. It sounds like we have all the info we need for them. If a sale brings a lot below zero, the system should automatically adjust it up to sell it. It should automatically make the product active for that transaction. It should then flag the item for me to fix. Only products where we literally have no info on them should we refuse to book. The doozie order I believe is a duplicate we fixed, but must still be lingering in the system. They sent us a duplicate json if I remember correctly. Please build the fix and the owner tool. Be lean and efficient. Test as little as possible. Spend as little as possible. Follow the standing rules. Thank you."

### As-built (D261)

- Yes: before D261 one short line (no lot on hand to draw) refused the WHOLE sale's books (revenue and cost). src/lib/accounting/sale-posting-service.ts `gatherCosts` now, for each short draw group, finds the product's newest costed non-sample lot (any status but recalled/destroyed), or failing that a lot whose lot_code / CCRS id equals the sold key (the duplicate-card case, e.g. Doozies 11025403352653570 = barcode of lot pos-a4ab8520f24a). At checkout (stock not yet decremented) the lot is topped up by the short units via applyLotDelta (autoStatus, so it goes active) with an inventory_adjustments row reason "count", note "Auto top-up (D261): ... recount this lot", and the decrement then draws it normally. On a re-post of an old sale (already decremented) it is cost-only (no stock moves). Duplicate-card matches are cost-only too.
- Only lines with no costed lot anywhere are left out; the rest of the sale books (POS total checked net of the left-out lines; an all-zero COGS entry is skipped). The posting note carries "FLAG stock: ..." and/or "FLAG left out ...".
- Owner tool: /admin/books/unbooked-sales (books access = owner): lists refused sales and flagged sales; "Re-post" releases only refused latches and re-posts 40 per click, or one order by number (e.g. GWY-PMLA3F, never attempted).
- Note: the top-up adjustment (reason "count") is reported to CCRS as Reconciliation, like any count correction.
- No migration.

## D259 (verbatim)

"Thank you. I have worked my way through W6. But either something is happening or we are all done? There was suppose to be 8 total. Please login to supabase and query the database to see what all was done, what's left, and what needs to be fixed to finish. Be as lean and efficient as possible. We are in budget mode. Spend as little as possible. Test as little as possible. Follow the standing rules. Thank you."

## D260 (verbatim)

"Thank you. Please draft an email to Brian for me letting him know we are finished with the clean up except for the 30 lots we can't zero out. Please ask him to zero them for us or send us the method to do it ourselves. Make sure he knows every detail needed about these lots. Ask him for a fresh copy to add to our system to compare the results with our system. Please let him know that we have seen processing times of up to 3-4 hours per batch, and would really appreciate giving us access to the integrator api. Ask him what we need to provide to prove we have a professional enterprise grade system capable of respecting the CCRS guidelines. Let him know we have adopted a hybrid auto posting approach in the meantime. I log in, then the system uploads one batch at a time, waiting for the confirmation email before uploading the second batch. But we really want to use the api instead. Follow the standing rules. Thank you."

## D262 (verbatim)

"I need your help improving the workflow of the back office. this request will touch every page of the back office I think. the issue I am experience is, every time I save something, or approve, or confirm, or reject, or whatever it is, the page always jumps back to where the action happened when its done doing the action. so if I scroll down to the bottom of a page to accept a few facts, then immediately scroll up to work on another part of the page, it jumps me back to where the action was executed. I want all tasks to just complete and leave me where I am on the page. I dont want to get jumped around for any reason at all. no exceptions. please slowing and meticulously go through the logic that is causing this and fix it so it stops doing this. clone the repo, read agents.md, it is the standing rules you will follow for this round of enhancements. do minimal testing, I will test it. we are in budget mode, so be as lean and efficient as possible. follow the standing rules. thank you."

- Cause 1 (next@16.4.3): server-action-reducer.js lands every redirecting/revalidating action with ScrollBehavior.Default; layout-router.js then scrolls to top or to the #hash (e.g. #ai-drafts). No opt-out exists for actions.
- Cause 2: the admin ScrollKeeper (H12e/H13a) then scrolled back to the position saved when the button was pressed - the "jumps me back to where the action was executed".
- Fix: ScrollKeeper now records nothing and restores nothing. While a server action and the page load it triggers are in flight (+4 s tail), on the same page, every programmatic scroll (Next's, AdminBlockFocus anchors, focus/autoFocus) is skipped. An action that goes to a different page behaves normally. Chat panels scroll only their own box; the audit scan box re-focus never scrolls; the strain look-up no longer scrolls to the form.

## D261 (verbatim)

"thank you. I am going to use the autobot for the first time. please give me a quick walk through. I download the zip folder and unpacked it to my desktop in a folder. I am logged in to ccrs production portal. on the back office I have the correct week selected, production is selected in the box and I have typed "UPLOAD" into the confirmation box. I set the time to 20 minutes, though I thought the logic was for the system to wait for the emails to come in before the next batch is sent. do I need to click the fetch email button and apply the confirmation emails/ failures? or will the system do these for me as well? will the system find the files it needs automatically, or do I need to put them somewhere for it to find? please improve this section so it is more clear what it is doing and what I need to do. while in there, lets clean up the page now that we are done building. lets hide the "preprod testing complete" banner at the top of the page. lets hide first day of sales and hand over sections. lets hide the late weeks: ready to upload section too. please make the ccrs files - production section show only 7 entries, then scroll through that section for the remaining. please move the migration clean up section to be in the clean up page of this page. for all the things I requested to be hidden, please dust move them to a new tab on the page or if there is already a tabbed page that these things would be belong to that makes sense, do that. I just want to make the ccrs page cleaner now that we know what we are doing and how we need to do it. the process should flow nicely. please work on all of these tasks now. in the chat while you work, please also describe what I need to do to start the upload process, or if what I described is good and all I need to do is press the start uploading button. you dont need to stop, just while you work write in the chat as you go, I will see it and follow it. follow the standing rules. thank you."

## D262 — 2026-11-22
"thank you. looking much better. I have started the autobot. the first wave was sent, and I have received two success emails and one fail, in the strain file. it did not like the Jaba strain we had a hard time with last time. can you log in to supabase and query why this strain is still failing and what we need to do to get it recorded properly. the inventory file has been uploaded by the autobot and the process continues on as intended. I am curious about this jaba strain and if there are anything else in the ccrs branch that is of concern and should be addressed. follow the standing rules. thank you. also, I notice in my github there is an open pr, #1849. will you look into it and close it or fix it then close it. thank you."

## D264 (verbatim) - iPad registers cannot download the menu (2026-11-23)

"thank you. I need you to log in to supabase and help me figure out why my ipad registers are not able to connect to it. they are telling me they have failed to download the latest menu and are using a fallback menu. please look into this and fix it as quick as possible. the menu is old and the discounts are old, so everything is broken right now. please try and be quick and efficient and get this fixed quick please."

### As-built (D264)

- Supabase was healthy: devices authenticate, every menu read returned 200 in ~3 s, no errors.
- Cause: the automated dependency bump 227bbdcd (11-22 21:46 UTC) moved Next.js 16.4.3 -> 16.4.6. Since 16.4.5 Next strips a route handler's own `Content-Encoding` header, and 16.4.6 then gzips the response again. /api/pos/menu gzips its own body (R74 S43), so the register received gzip bytes it could not parse and fell back to its saved menu (old products and old deals).
- Fix: Next pinned back to 16.4.3 (revert of the bump), the version the registers last downloaded with. The route keeps its own gzip because the plain bundle is over Vercel's 4.5 MB function response cap. Do NOT take Next 16.4.5 or later until /api/pos/menu is changed to stay under the cap another way (e.g. a trimmed or split bundle), and until vercel/next.js PR #101452 (keep Content-Encoding) ships.
- No migration. After deploy: tap Refresh menu on each iPad.

## D265

> thank you. that fixed the issue. now that we are aware of this issue. how do we prevent it and others like it from crippling the registers in the future? please build for me logic that hardens the system to prevent things of this nature from happening again. I want to be as proactive as possible so we can be ahead of these problems. please deep research the best way to protect a system like ours from these types of problems. we have tons of infrastructure built and in place already that we can add to, to make it better I think. deep research and recon this, then come back to me with your strategy for hardening the system. follow the standing rules. thank you.

### Status (D265)

- Recon and research done; hardening strategy presented to the owner for a decision on which layers to build. As-built to follow.

## D266

> I need your help enhancing the merch studio so it is easier to see and know what garment we are working with. I want to have the printful catalog available in app if possible. everything about the way our systems garment selection works now is great, I just think it would add a ton of value to see what was selected, with the color shown on the item in a preview. printful has more color options shown on their catalog then we have on our app. I want to be able to select multiple colors when available. please help me make the garment selection tab more graphical so it is easier to work with and visualize what you are about to customize. if there are dual colors available, I want them added in as well. lets start with this enhancement and then stop for the next set. please clone the repo, read agents.md, it is the standing rules you will follow when building. then recon the relevant code areas for context. research online what you need to add to the back office merch studio garment page so it is more visually appealing to work in. then enhance the code to add this new ability. we are in budget mode, so be lean, test as little as possible. I will test it. spend as little tokens as possible. you cant run full tsc in here, there is not enough memory, so dont bother trying. scoped tsc on changed files only. return back with a summary report after you are done with this slice. follow the standing rules. thank you.

### Status (D266)

- Garments tab is now graphical: photo cards per blank, a large preview of Printful's own photo of the picked colour, colour tiles with photos, two-tone swatches (Printful `color_code2`), a Solid / Two-tone filter, colour search, and multi-colour ticks that pre-fill the colour list on Publish & Ads.
- Printful's full public garment catalog is browsable in the tab (read-only preview; `GET /products`, `GET /products/{id}`, 12 h display cache).
- Colour count check (Printful public API v1, 2026-11-23): all 11 studio blanks already carry every colour Printful's API lists (e.g. 1717: 50/50, 3001: 84/84). Two-tones were already in the list as names; they now show both colours.
- Generator `scripts/merch/refresh-printful-catalog.py` now also emits `PRINTFUL_COLOR_INFO` and `PRINTFUL_PRODUCT_IMAGE`; data refreshed (snapshot 2026-11-23; two small variant-stock changes on 71 and 943).
- No migration, no DB table, nothing sent to Printful's order or product APIs.

## D267

"thank you, that is significantly better. now I need your help improving the upload artwork feature. please allow me to use images from the media library. also, the majority of the images I will use are logos, so please make it easy to select logos from my assets. also, please integrate flux into this so that it can increase pixel counts, or optimize the image in any way necessary so it works perfectly on the garment where I want it to be. I want to use images that are ideal for use with printful, so if we need to upscale them or do something to them to prep them for printful, please add this to the upload artwork/ image from library feature. please work on this, then report back with a summary report. be lean, be efficient. spend as little tokens as possible. test as little as possible. give quality work still though please. re use as much as possible, we have all the pieces already needed for this, so reuse, do not rebuild. follow the standing rules. thank you."

### Status (D267)

Done. Merch Studio > Design > Add > Artwork now has "From Media library": Brand kit logos + Media logos (logo / brand-logo / vendor-logo) first ("Logos" chip), then the rest, searchable; or upload to Media (usage "merch"). The picked picture shows its DPI at the current placement (Printful 150 min / 300 ideal) with: Prep for Printful (FLUX Deblur when too soft, then enlarge to 300 DPI), Enlarge to 300 DPI (sharp Lanczos, no cost), Sharpen (FLUX flux-tools/deblur-v1), Remove background (GPT transparent PNG), Place on garment (the same upload path as a local file). Every result is a new Media file; originals kept. Note: BFL has no image-upscale model, so enlarging is sharp Lanczos and FLUX does the sharpening. Pure core art-prep-core.ts (20 self-tests).

## D268

"thank you. I am getting this error when I try to remove the background of one of my logos. "GPT Image: Transparent background is not supported for this model." it looks like flux is not being called and gpt is instead? please fix this for me. follow the standing rules. thank you."

### Status (D268)

Fixed. Merch Studio "Remove background" no longer calls GPT Image (gpt-image-2 refuses transparent output). New merchRemoveBgAction: a logo on a flat background is keyed out on our server (border colour + edge flood-fill with a soft edge, so enclosed inside details are kept), exact pixels, free. A busy/photo background goes to FLUX Kontext Pro (put the art on flat #FF00FF), is polled, then merchKeyOutAction cuts the magenta out. FLUX never returns alpha itself, hence the key step. Pure helpers in art-prep-core.ts (29 self-tests). Checked on the Greenway logo flattened onto white: a clean cutout.

## D269

"Thank you. That's much better. Will you make it easier for me to enlarge the logo/ image to fill the full space? Either a button that maximizes the space for me or let me expand the image so that the logo in the image maximizes the space. I hope that makes sense. I don't want the square the logo is in the fill the space, I want that to be ignored and just the logo to fill the space. Or allow me to expand the square so that the logo fills the space as I need. Please add this in for me. Follow the standing rules. Thank you."

### Status (D269)

Done. Merch Studio > Design > Selected (an image) now has "Trim & fill space": it finds the logo's real edges (ignores see-through pixels and a flat border colour such as white), crops that empty margin into a new copy on this device (the original is kept), then makes the logo as big as the print area allows, centred, keeping its shape. "Fill space" (all non-text elements) does the fit without trimming. The Width/Height sliders and handles still work for manual sizing. Pure helpers contentBounds + fitInFrame in art-prep-core.ts (35 self-tests).

## D270

"Thank you. The next thing I think will make this much better is if we include a printful optimizer. I noticed that when I tried to add one of my logos, it gave me a blocker that said it can't use logos that look like photos. So we need to use flux to modify the logo so it will work perfectly with printful. I also want to add an optimizer for changing the colors of the logos so they use ones printful has available, the warnings said they'd change the colors for me, I want control over this actually. So I can see what it looks like before committing to the color change. I would like to have flux take the logo/ image I want to use, and optimize it as perfectly as it can be so there is no surprises from making the piece to receiving it. If there are blockers or warnings, I want the system and flux and other ai to help fix it so it will work. Let me choose the new font or color or whatever if needed, then fix it so it works."

### Status (D270)

Done. Merch Studio > Design > Selected (a picture) now shows the "Printful Optimizer" with a Before | After preview on the garment colour. Nothing changes until Apply / Use this, and Undo reverts it.
- Colours tab: each detected colour can be kept, set to any of the 15 Printful threads (closest one ringed), set to a custom colour (print), or removed (see-through). "Flatten to these colours" snaps every pixel to the chosen colours, which removes the photo look and gradients (this clears the embroidery "photo detail" blocker). It shows the colour count, the 6-thread limit and any non-thread colours. The preview is live; Apply works at full size.
- AI fix tab: FLUX Kontext Pro "Optimize for Printful (flat redraw)" keeps the same design and wording with N solid colours (using your Colours picks), crisp edges and no shading, on magenta. The magenta is then cut out, with optional notes (e.g. bolder text or a heavier font) that are WAC-checked. There are also Sharpen (FLUX Deblur) and Enlarge to 300 DPI. The result is previewed, saved to Media, logged against the AI budget and audited.
- Checks list: a one-click "Fix" on blockers and warnings. Some patch the element directly: move & fit inside, enlarge letters, thicken lines, opacity 100%. Others open the right tool: optimizer / colours for photo, gradient, DPI and thread issues, or Select for font and colour choices.
Pure optimizer-core.ts (33 self-tests). The art-prep actions now also accept the canvas picture directly, because artwork lives on this device.

## D271

"Thank you. I'd like to now jump over to the print studio. I'd like the ability to add an image to the canvas that does not fill the full canvas. I want to be able to move the image around and resize it. Set it to the front, or move it back, and modify it like the other images can be modified. This should be in addition to the image selector that fills the full canvas. I'd like to add to the creative studio an image size of 6'x12' so I can use full size images that print with no blur. I'd like to be able to create images to add to the canvas as directly from the print studio. I want to be able to use flux to add smaller images to the canvas. Or to take what's on the canvas and recreate it as one image. That sort of thing. The ai features like background removable or paint over or paint to remove and double the pixels and such, please make sure they all work with our ai models or system and tweak them so they work properly with our system. The print studio is meant to be a superior version of canva. So make sure you build it to be better than their service. It's very close to beating them currently I think. It just needs all of the various cherry on top types of features added."

### Status (D271)

- New element kind `image` (placed pictures): move, resize, rotate, layer order (front/forward/back/to back), lock, duplicate, flip, fit, corners, border, shadow, opacity, colour adjust. Full-canvas background picture unchanged.
- Print Studio 🧩 Images tab: library/upload/drag-drop, FLUX.2 "make a picture" (optional cut-out, selected picture as reference), "Recreate canvas as one image" (FLUX.2 with canvas snapshot), live print-DPI readout per picture.
- AI tools per picture: remove background (local key-out → FLUX Kontext magenta + server key-out), paint to erase/replace, FLUX edit, sharpen (FLUX deblur), Enlarge for print (up to 4×, 12000 px, lanczos3).
- Remove-bg fixed app-wide: GPT/Gemini now render on flat magenta and the server keys it out (no transparent-output requests).
- Creative Studio: new "Giant banner — 6′ × 12′ (2:1)" size (2880×1440, FLUX 4 MP cap) with print note → Enlarge for print to 11520×5760 (80 DPI).
- Pure core `print-layers-core` (33 asserts) wired into run-pure-selftests.

## D272

"thank you. I uploaded a new font to my branding page in the back office. will you make sure that everywhere that uses fonts, can access my uploaded fonts, and any other font the system has access to. follow the standing rules. thank you."

### Status (D272)

- One shared font list (`AllFontOptions`): your uploaded fonts first, then the site library (26), then the 120+ Google library. Used by every font picker: Branding → Heading/Body fonts, Banner/Newsletter/Print Studio text + buttons, Home slides, Shop banner, Loyalty hero, Type cards, Blog title font, Merch Studio text.
- One shared loader (`WebFonts`): every public renderer (site layout, DesignedBanner, Home hero, Promo grid, Shop banner, Loyalty hero, Blog card + article) loads uploaded + Google fonts on demand, de-duplicated.
- Rules widened: `fontStack` resolves `gf:` ids; hero font validation accepts any known font (uploads + library), script detection works for all; blog titles accept any known font.
- Merch print export now embeds Google-library fonts too (uploaded fonts already embedded).

## D273

"thank you. lets move back to merch. I created my first hat and published it on the site. I then purchased it. It is my test of the system and will be my test of the garment itself when it arrives. I need your help fixing a recommended printful permission, the "recommended: stores_list (has orders/read, orders, sync_products/read, sync_products, file_library/read, file_library, webhooks/read, webhooks). Fix: Make a new token with the missing permissions ticked (a token's permissions cannot be edited), then replace it in both projects." please walk me through how to get the right token set up in both projects. the other thing I need you to help me with is the customer facing merch site, I have changed all of the product cards to show my own mock ups, but they do not show up on the website. when I click into the card detail, the product photos show up as they should. I am changing the product cards from the back office website -> Merch Product Cards. setting these images and publishing them does not change what they look like on the customer facing website. another thing I noticed, when I hid the hat from the website, it does not hide it from the website, but rather, when you add it to your cart, it just auto removes it. this is great, but the customer needs to be told that the item is not for sale currently, or actually hide it from the menu. I like the comment option, so it shows what we have had, or will have again soon, but currently unavailable. I have another agent working right now, so please complete all work, push it out of the sandbox, but wait to merge to the repo until I tell you it is safe to do so. follow the standing rules. thank you."

### Status (D273)

- Card pictures: the feed was publishing them, and the code rendered them locally. The live shop fell back to the built-in pictures because the merch project's `MERCH_CONTENT_URL` pointed at `/api/merch-catalog`. **The owner fixed the env var (no code).** The hidden-product behaviour resolved itself once the shop read the right feeds (owner, D274: "no code changes needed").
- Printful `stores_list`: it is not in Printful's public scope table, and a single-store token cannot have it. Merch Health no longer recommends it.
  - H-2 is green for orders + webhooks.
  - H-4 is green for a single-store token that may not list stores.
  - The S-4 setup step now says to tick orders, sync_products, file_library and webhooks.
  - New self-test (merch-health-core 29).

## D274

"thank you. I had merch_content_url set to "catalog" for some reason. changing it to "content" solved the issue. Now, I need you to help me figure out if the test order I placed went through on printfuls side. stripe charged the bank account, I see it in my stripe dashboard. I can not find anywhere on my printful dashboard where this order is or how to see it. I have done nothing on printfuls side product wise. I have all my accounts set up, reseller permit is approved and active. I am guessing I need to import the orders? or import the products I created and published to my website? help me figure out this last piece of the puzzle. as for the hidden product issue, that was solved with the images issue being solved. there is no code changes needed. please help me with final pieces to the process so I can start publishing the rest of my catalog. follow the standing rules. thank you."

### Status (D274)

- Guidance only, no new order code. Nothing needs importing into Printful: the shop's Stripe webhook sends each paid Washington order to Printful through the API as a **draft**. The order body carries the catalog variant id plus the print-file URLs, so no Printful "product" or sync is needed.
- Drafts appear under Printful → Orders for the API store the token was made for, filtered by Draft. They are not charged or produced until **Confirm**, from the back office Orders → Merch → the order, greenwaymerch.com/admin/orders, or Printful.
- If the draft is missing, check:
  - Stripe → Webhooks → the endpoint's event response, plus the owner alert email or the Merch alerts inbox;
  - the store selector in Printful (the token's store);
  - Merch Health H-5 and H-16.
- Ships together with the D273 health fix on branch `d274-merch-order-guide`.

## D275

"thank you. please merge the small code fix for the stores_list. also, I found the order in my online orders panel. it was rejected by prinful. I should have copied the error message it gave, becuase I acknowledged it, then it disappeared, and I can not find it anywhere now. please merge, then visit supabase.com, I will log you in as a read only user. please locate the rejected order, read the reason, then help me fix the merch studio so it respects their limitations more properly. also, I noticed when I use certain fonts that extend beyond its own text box, fail the printful requirements. it says it falls outside the dotted lines, which it does for its own text box, but if you make the text box tiny, it still fails. so it must be due to the font going outside the text box throwing the error, as other fonts do not have this issue. I need to have a better requirements respected system so that I do not send failed products to printful. since it was rejected on printful, does that mean the stripe charge will revert as well? follow the standing rules. thank you."

"you are in. please continue. make sure to deep research printful docs and specs so we can respect their design constraints and requirements and layouts for our merch studio. follow the standing rules. thank you."

### Status (D275)

- PR #1910 (stores_list) merged (main a955f46d).
- Rejected order found in `merch_alerts`, read-only. The alert was `Printful rejected order gm-mwv5yt0q-ea69e590`. Printful's reason, verbatim: "Aspect ratio for print area …/greenway-classic-snapback/…/embroidery_front.png is invalid. Print area ratio was: 2.75 while specified print area ratio was 2.22. Acceptable aspect ratio relative difference is 2%."
  - Cause: the studio sent its 5"×2.25" frame (ratio 2.22) as `area_width/area_height`, but Printful's 6089M front print file is 5.5"×2" (1650×600 px, ratio 2.75).
- Research: Printful product "File guidelines" for each blank, Orders API `position` docs, and the printfiles API with the `technique` parameter. Hat sizes now follow Printful:
  - 6089M front 5.5×2 (the guide advertises up to 6.3×2.56; the API print file is 5.5×2);
  - 6245CM front 5.5×2, with DTF 5×2 centred;
  - Richardson 112 front 5.9×2;
  - 1501KC cuff 5×1.75;
  - every hat side and back 2×1.
- The order area is now Printful's print file for each method (`Placement.printfileIn`). A >2% ratio mismatch is a blocker, and publishing refuses any print-file blocker.
- Fonts: the studio measures each font's real glyph ink (canvas `measureText` actualBoundingBox, `MElement.inkEm`). The bounds rule, the export spill/trim and a blue/red ink outline on the canvas now use it. Designs saved before this are re-measured automatically. Unmeasured text keeps the 0.12em estimate.
- Embroidery limits from Printful's file guidelines:
  - more than 6 thread colours is a blocker;
  - more than 25K estimated stitches is a blocker, and more than 15K is a warning;
  - elements closer than 3 mm get a tip.
- Garments tab: "Compare with Printful's print files" now covers every placement of every blank. It asks Printful per technique and flags ratio mismatches as "ORDERS WILL BE REJECTED".
- Webhook: Printful now gets the order as a free DRAFT before the card is captured. If Printful rejects it, the authorization is cancelled (not charged) and the owner is alerted. Auto-confirm runs after capture.
- Stripe answer: the first order was captured before Printful saw it, so the rejection did not reverse the charge. Refund it from the back office (Orders → Merch → the order → Refund in Stripe) or the Stripe dashboard, or fix the design, re-publish and resend the event. Acknowledged alerts are listed under "Recently acknowledged" in the Merch alerts inbox.
- Self-test minimums: garment-catalog 245, print-rules 34, merch-design 48, print-export 112, printfile-check 17.

## D276

> Thank you please merge. Then explain better to me how to refund myself. I want baby steps walkthrough. Follow the standing rules. Thank you.

### Status (D276)

- PR #1911 (D275 Printful print limits, glyph ink box, ratio check, cancel-hold-on-reject) merged to main as f2d949f9.
- Refund walkthrough delivered in the report (no code change). It covers two routes for test order gm-mwv5yt0q-ea69e590, which was charged and not reversed: (A) Back office → Orders → Merch → the order → "Stripe half" card → "Open this payment in Stripe ↗", or the "Refund the customer in Stripe…" button once MERCH_PAYMENTS_TOKEN is set; (B) dashboard.stripe.com → Payments → search gm-mwv5yt0q-ea69e590 → Refund → full amount → Refund. The bank shows it in 5 to 10 business days. Stripe keeps its original processing fee.

## D277

> I was able to refund the charge on stripe. on the back office though, rejected orders that get acknowledged disappear from the table. please fix the table so it shows rejected orders in the table. follow the standing rules. thank you.

### Status (D277)

- Cause: the merch orders table reads only Printful's order list. A rejected order was never created at Printful, so it existed only as a shop alert, and acknowledging the alert hid it.
- Fix: `rejectedMerchOrders` (merch-orders-core) builds one row per gm- ref from the merch_alerts rows whose subject means "never reached Printful" (rejected / NOT sent to Printful / out-of-state auto-cancel). It covers open and acknowledged alerts and skips refs that Printful does list. An open alert shows as New (needs a person); an acknowledged one shows as Cancelled, so it stays under Cancelled / All. The label is "Rejected - not sent to Printful".
- `loadMerchOrderBoard` merges these rows in (new `listOrderAlertsForBoard` in merch-alerts-server). When Printful returns 404 for a gm- ref, `getMerchOrder` falls back to the alert, so Details opens with Printful's reason and the Stripe half card (refund / release).
- 9 new pure tests (merch-orders-core minimum 40 → 49). Scoped eslint and tsc are clean.

## D278

> thank you. will you help me make sure there is not some sort of bug in the code. before when I used the "photo mockups (printfult)" it showed my logo in color. now it shows it as grey. is this a printful visual issue, or if I publish the hat with the grey mockup logo, will i be buying a grey logo hat? also, sometimes the preview shows the logo broken, is this a visual issue or a printful mockup issue? finally, I am not sure I have a way to save and load garments, please build this in. I want to add to my catalog all Columbia products, under armour rival fleece hoodie, addidas quarter zip pull over, independent trading co sweat pants, and boxer briefs. follow the standing rules. thank you.

> Sorry to stop you. I forgot to add to the list of new products to add to our catalog socks. I want to add the embroidered crew socks, socco sc200. Please continue. Follow the standing rules. Thank you!

> Sorry to stop you again. Please login to my printful dashboard. I'll change the password when you are done. Password: [REDACTED] Username: contact@greenwaymarijuana.com I want to make sure we use the exact design requirements. Make sure all requests are being addressed and fixed. Follow the standing rules. Thank you.

> https://www.printful.com/auth/login Password: [REDACTED] User: contact@greenwaymerch.com Try one more time. If you can't get it, then find the print areas some other way, surely there is specs online somewhere. Follow the standing rules. Thank you.

### Status (D278)

- Grey logo: a bug in the studio's mockup request, not in the order. The Classic Snapback (6089M) front lists no thread-colour option in Printful's public catalog, so the ORDER sends Printful's `auto_thread_color` on the file (the hat is embroidered in colour). The MOCKUP request dropped the per-file options, so Printful's mockup generator drew default grey thread. Fixed: `mockupTaskBody` and `createMockupTaskAction` now pass the same file options as the order (allowed: auto_thread_color, full_color). Tests in print-export-core.
- Broken image: Printful mockup photos are temporary CDN links. ProofPanel `MockupImg` retries once, then says the preview photo expired and the print file is fine.
- Garments added. Sizes come from each product's Printful "File guidelines" tab, read while logged in to the owner's Printful account:
  - Under Armour 1379757 (#765): DTG front 11x11, DTFlex front/back 12x16, sleeves 3x12 / 3x14, embroidery large front 10x6, wrists 2x3, label 3x3.
  - adidas A401 (#531): left chest 4x4; wrists 2x3 marked as a studio estimate.
  - Independent PRM50PTPD sweatpants (#541): front 4x4.
  - SOCCO SC200 socks (#502): four 1.18x1.96 placements.
  - Columbia: Fleece Jacket 212478, Ascender 212483, Men's Vest 212488, Women's Vest 212471, PFG Tamiami, Bora Bora Booney, Winter Blur beanie.
  - New merch-site pages: /sweatpants and /socks.
- Columbia: Printful's public v1 API returns 404 for five Columbia products (Fleece Jacket, Ascender, both vests, Winter Blur beanie), so their data lives in `scripts/merch/printful-site-snapshot.json`. The studio shows an "order warning" on these: place one sample order first. The Booney and the Tamiami are served by v1.
- Boxer briefs (#428) are not added. They are cut-and-sew all-over print, not a placement on a blank. This is explained on the Garments tab, and they can still be saved to My garments as a shortlist entry.
- Save/load garments: "My garments" on the Garments tab saves the garment, preview colour and ticked colours. It is stored in site_settings `merch_saved_garments`, so no migration is needed. The Printful browser has "Save to My garments" for shortlist entries.
- Self-test minimums: garment-catalog 373, garment-views 421, print-export 119, saved-garments 11 (new); printfile-check studio-default count 8 → 13.

## D279

> Please merge both PRs. Will you explain better what we need to do to get underwear on my menu. Is it a big task to add that? I don't want to add it in if it's too much work. Follow the standing rules. Thank you.

### Status (D279)

- Merged PR #1913 (D277). Rebased PR #1914 (D278) on main (only conflict: this log, both entries kept), CI green, merged.
- Underwear answer (no code change): Printful's only boxer brief is #428 All-Over Print Boxer Briefs, technique CUT-SEW only, White base, XS-3XL, cost $20.76 (2XL $22.76, 3XL $24.76), all in stock. Printful has no embroidered or DTG underwear. The studio only places art inside print rectangles (DTG / DTF / embroidery), so it cannot make a cut-and-sew file.
- Estimate to add it: medium (about one focused build). It needs a new all-over "pattern" method (background colour plus a tiled logo at a chosen scale and spacing, rendered to Printful's full-panel print file), the #428 print-file sizes (the public API hides them, so a Printful API token or File guidelines lookup is needed), a boxer-brief drawing, mockups and order wiring for the new method, and a /underwear shop page. Waiting on the owner's go-ahead.

## D280

> thank you. the photo mockups still show the grey logo on the image. I am uploading the logo I am using and the mockup. [Uploaded: Untitled_design_(13).png (gold Greenway logo), classic-snapback-black-silver-front-...with_gold_logo.jpg (Printful mockup showing a white/grey logo), greenway-classic-snapback-proof.html]

### Status (D280)

- Cause (found from the proof): the Classic Snapback front is gold + old-gold **3D puff** and the back text "Greenway Marijuana" was **also set to 3D puff** (white). Printful offers 3D puff only on this cap's front (`thread_colors_3d` = front; there is no back 3D option). The studio sent the back's threads as a second `thread_colors_3d` = [White]. The mockup kept the last value, so it drew the gold front logo in white thread (grey on the photo). The order carried the same duplicate option, so this was **not only visual** - it could have made a white front logo.
- Fix: new `puffThreadOptionId` / `puffAllowed` (print-export-core). Puff only applies where Printful lists a puff thread option (hat front, large front). A puffed back/side now embroiders flat with its own `thread_colors_back/left/right` and shows a warning. `printfulItemDraft` never emits the same option id twice (merges). The 3D puff toggle in Design shows only on placements that can puff; pricing and the listing package count puff only there.
- The uploaded gold PNG itself is fine (transparent background, gold pixels); the exported front file was gold.
- 7 new pure tests reproduce the owner's design (print-export-core minimum 119 -> 126). Scoped eslint and tsc are clean.

## D281

> Thank you. Please check that all garments design constraints have this 3d puff limitation built in so I don't have this problem with the other garments in my catalog. I haven't published anything yet. Once all is confirmed and fixed, please merge. Follow the standing rules. Thank you.

### Status (D281)

- Audit of all 22 blanks against Printful's options (public catalog + the D278 site snapshot): Printful offers 3D puff only on hat FRONTS. Puff-capable fronts: 6089M snapback, 6245CM dad hat, Richardson 112 trucker, 1501KC beanie. 6089M and 6245CM back/left/right have no puff option. No shirt, hoodie, crewneck, jacket, vest, button shirt, sweatpants or socks can puff. The Columbia booney and Winter Blur beanie list a `thread_colors_3d` option on Printful's site, but the studio keeps them flat (puffAvailable false) until a sample proves it.
- One rule for everything: `puffOptionFor` / `canPuff` in garment-catalog-core (print-export-core's `puffThreadOptionId` / `puffAllowed` now call it). Used by the design checks (new `puff-placement` warning; the "Try 3D puff" tip only shows on puff-able fronts), the Design toggle, the Art check toggle, the Fulfillment estimator (toggle shows only when a puff-able front is embroidered; label "3D puff on the front"), pricing, the listing package and the order/mockup builder (no duplicate thread option ids). The catalog card says "+ 3D puff (front only)".
- A whole-catalog test asserts canPuff is true exactly for the hat fronts of puff hats (print-rules-core minimum 34 -> 38). Scoped eslint and tsc are clean; merch vitest 14 files / 117 tests pass. Merged with PR #1915 (D280), on the owner's request.

## D282

"Thank you. Next, i need you to add a button to save all mockups as published images in to the media library, with the meta data and seo set. also add a download all button. next, i need a way to add multiple images when publishing the new garment. my idea is, create a mockup of every color, then download all 4 mockup images to the media library. then when i publish, i select all the colors i will include, and add the images to the listing. i want to attach all 4 images to each of the colors in the publish list. the system should be smart and auto attach them because it knows the garment, the colors and can match the two together. then, i want you to change the behavior of the customer facing greenway merch site. on the product detail page, i want the product photo to show the first photo in the 4 image line up, where i can select each image and it shows on the page in the main large image container. then, if i select a different color option, the 4 images change to that new set of 4 product images. i want my customers to be able to see every color option in all 4 angles. please work on all of these new enhancements. return back with a summary report of what was done and what i need to do to test it. test as little as possible, be lean and efficient. we are on a budget, so conserve tokens. please follow the standing rules. thank you. you may merge at the end to, you are the only one working on the repo currently."

### Status

Done (branch d282-mockup-media-gallery). Proof & Export mockups: "Save all to Media Library" (published, usage Merch, SEO title/alt/description, tags merch-mockup/blank-/color-/view-/design-) and "Download all (.zip)". Publish: "Auto-attach saved mockups" matches saved mockups to each selected colour by garment + colour (+ design) tags; per-colour or all-colour manual add. Catalog item/feed carry `colorImages`; greenwaymerch.com PDP shows the picked colour's set (first photo large, thumbnails switch it) and swaps sets on colour change. Tests: merch-inventory-core 36, merch-site catalog-core 28.

## D283

"thank you, that works great. i now need a way to price each size individually, or at least charge a different amount if the cost is different per size. also, i want to be able to copy and paste the product description from printful to my site, so i need you to change the product detail description section so it allows special characters, like bullet points and such. any other unusual character that might end up in there needs to work too. follow the standing rules. thank you."

### Status

Done (branch d283-size-prices-description). Publish tab: optional "Price per size" box for every chosen size (shows Printful cost; empty = retail + size upcharge as before; the profit table/margin checks use the set prices). Description: limit 1000 -> 5000, bigger box, and a new cleanDescription (studio + merch site) keeps bullets, symbols, emoji, accents and line breaks; pasted HTML lists become "• " lines, entities decoded, invisible/control characters removed; rendered as plain text (no HTML injection). Tests: listing-package 42, merch-site catalog-core 29.

## D284

"I have changed the password. Before you merge, will you double check the customer facing product detail page to make sure the different prices update when that size is selected. Also, double check the merch inventory in the back office shows these numbers. Also, I want to be able to update published merch from the merch inventory page. It's details, its price, size options. Then please deep research how to know when a product is unavailable from printful, so our customers don't buy something that will get rejected. Is there a way to update the merch site when something is out of stock. Please research this then get back to me with your strategy to implement it. Follow the standing rules. Thank you."

### Status

Verified: PDP price = the picked colour/size variant's own price (PurchasePanel), checkout re-prices from the fresh feed per variant, Merch Inventory variant table shows each variant's retail/profit/margin and the product's price range. Added: Merch Inventory "Edit details, prices & sizes" (title, description, sizes offered, price per size; loss-making prices refused; audited merch.product_edited). Printful stock research + strategy reported (v2 availability endpoint / catalog_stock_updated webhook; existing 6-hour cron + stock_updated relay + checkout fresh-feed check). Strategy awaiting owner go-ahead. Tests: merch-inventory 38.

## D285

> Thank you. Please build all features including the optional one. Break it up into a couple slices. Complete all tasks before returning back with a summary report. Please merge when done. Follow the standing rules. Thank you.

### Status

Built in three slices on one branch (`d285-printful-availability`).

- **Slice A: availability.** Stock now comes from Printful API v2: `GET /v2/catalog-products/{id}/availability`, filtered to the `north_america` region and the techniques each product prints with (dtg / embroidery / dtfilm). It reads 100 variants per page and falls back to v1 `/products/{id}` if v2 doesn't answer. Only "in stock" (or the v1 "made to order") is sold. "Out of stock", "not fulfillable" and Printful's own "unknown" are hidden. Merch Inventory shows the exact state, e.g. "Not fulfillable (embroidery)". When a live variant goes from shown to hidden, the owner gets one email, claimed in compliance_reminder_log as `merch-stock:out:<day>:<ids>`.
- **Slice B: webhook and checkout.** The shop now accepts v2 `catalog_stock_updated` as well as v1 `stock_updated`, and relays the garment ids to `/api/merch-stock`, which now takes `productIds[]`. Merch Health "Register webhook" also calls `POST /v2/webhooks/catalog_stock_updated` (per event, so nothing else is replaced). The 6-hourly cron stays as the safety net. At checkout, right before Stripe, each cart variant is checked live (`GET /v2/catalog-variants/{id}/availability`, 5 s timeout). An explicit "out of stock" or "not fulfillable" returns 409 with "just sold out"; if Printful doesn't answer, checkout goes ahead.
- **Slice C: nightly cost check.** No new cron: it runs on the existing `/api/cron/merch-stock` tick at 12:40 UTC (about 4–5 am Pacific); `?cost=1` forces a run. It calls the free Printful `POST /orders/estimate-costs` for each live product's priciest variant, using its real print files and a Washington address. A move of 25c / 3% or more, or a product that can't be priced, sends one owner email with the new profit and margin. Prices are never changed automatically.
- **Tests.** Pure tests: merch-inventory-core 46, merch-site catalog-core 30, checkout-core 22, orders-core 31. The cron count is unchanged at 23.

## D286

> thank you. I am having trouble making a heavy weight hoodie, this one: Independent Trading Co. IND4000 - Heavyweight Hoodie. I will upload the mockup, proof sheet, and what the design container shows for the placement. maybe it is just the mockup, or maybe there is something wrong with our hoodie logic. when I try to set the front to embroidery, it rejects the mockup request, saying, "Printful 400: One or more provided placements are not allowed for product technique "EMBROIDERY"." Finally, my first order with printful was put on hold and I needed to approve a change to the design. I am uploading the embroidery design requirements for you to use to tune our merch studio so it respects these constraints. we can use flux or gemini or gpt to get the results we want that satisfy their design requirements. I am also pasting in their reason for the hold. "We’ve made some adjustments to your design to give the best possible embroidered outcome. Please see the embroidery preview above, which represents the size and position in the print area. The adjustments we made to the design are: 
>
> Embroidery type changes
> We switched your embroidery type from 3D puff to flat. 
>
> 3D puff needs every line between 0.2″–0.5″ thick so the foam stays contained — thinner or thicker lines can't reliably hold the 3D foam. When creating designs, we recommend making sure all lines and letters stay between 0.2″ and 0.5″ thick if you want them produced in 3D puff.
>
> Line thickness changes (flat)
> We increased the thickness of some thin lines in your design. 
>
> Thread can't hold a clean shape below 0.05″ — for the best outcome, we increased the lines to 0.05", which is the minimum line thickness for a high-quality outcome. When creating designs, please make sure that all lines and outlines are at least 0.05″ thick at the embroidered size.
>
> Distressed textures
> We replaced a distressed texture with a solid shape. 
>
> Fine texture details smaller than 0.05" can't be embroidered, and negative spaces (gaps in the design) below 0.25″ close up once stitched — distressed textures rely on both. When creating your designs, avoid distressed or grunge textures; use solid shapes for the best possible embroidered outcome.
>
> Run stitch used in the digitization
> We digitized some smaller elements and/or small text using run-stitch (a single row of stitches) to keep them in your design
>
> Run-stitch is only used as a last resort, as an alternative to removing them entirely. Lines below 0.05″ thick can't be embroidered with high-quality satin stitch, and run-stitch can produce low-quality, inconsistent results. Text that is printed using run-stitch can become illegible. When creating your designs, keep all lines at least 0.05″ thick (and text at least 0.25″ tall) so we can use a higher-quality stitch type.
>
> If you would like to proceed with these changes, select Approve design from your Printful dashboard. Once approved, the hold will be removed, and the changes will be sent into production.
>
> If you would like to request minor adjustments (e.g., thread color/size change, remove elements, etc.), select Request changes from your Printful dashboard, describe your change requests in the text box on the next screen, and click Submit.
> If you would like to replace your design, open your order and select Change order to update the order directly from your Printful account.
> For the best results, make sure your new graphic meets our Embroidery Guidelines before you submit it.
> After you update the order, you may need to request a hold removal. To do this, go to the order’s Holds and order history tab and click Request hold removal.
> If you have any issues updating the order, such as if the order is locked for updates, please select Request changes to send a message to our Graphics Support team, who will guide you through the next steps".
> "We’ve made some adjustments to your design to give the best possible embroidered outcome. Please see the embroidery preview above, which represents the size and position in the print area. The adjustments we made to the design are: 
>
> Line thickness changes (flat)
> We increased the thickness of some thin lines in your design. 
>
> Thread can't hold a clean shape below 0.05″ — for the best outcome, we increased the lines to 0.05", which is the minimum line thickness for a high-quality outcome. When creating designs, please make sure that all lines and outlines are at least 0.05″ thick at the embroidered size.
>
> If you would like to proceed with these changes, select Approve design from your Printful dashboard. Once approved, the hold will be removed, and the changes will be sent into production.
>
> If you would like to request minor adjustments (e.g., thread color/size change, remove elements, etc.), select Request changes from your Printful dashboard, describe your change requests in the text box on the next screen, and click Submit.
> If you would like to replace your design, open your order and select Change order to update the order directly from your Printful account.
> For the best results, make sure your new graphic meets our Embroidery Guidelines before you submit it.
> After you update the order, you may need to request a hold removal. To do this, go to the order’s Holds and order history tab and click Request hold removal.
> If you have any issues updating the order, such as if the order is locked for updates, please select Request changes to send a message to our Graphics Support team, who will guide you through the next steps"
> please visit this website and learn all you can from this resource so you can enhance and harden our system so it works better with printful. "https://www.printful.com/creating-embroidery-file"
> follow the standing rules. thank you.

> sorry to stop you. please look at these as well. please continue. thank you. *(attached: Printful approval sheets, order #PF189521779, Yupoong 6089M front + back)*

### Status

- **The diagnosis.** The IND4000 (Printful 1543) has no embroidered full front. Printful's catalog lists embroidery only at `embroidery_chest_left/right/center` (4″ × 4″) and `embroidery_wrist_left/right`; the full front (`default`) is DTG and `front_dtf` is DTF. The studio already blocked embroidery on the full front. The 400 came from the mockup request: one v1 mockup task carried the embroidered left chest and the DTG back together, and a v1 task runs only one technique.
- **The fix: mockups per technique.** `mockupTaskBodies()` now sends one Printful mockup task per technique, and ProofPanel runs them in turn and shows every mockup together. Orders still go to Printful as one item.
- **Placements.** The IND4000 wrists are now 2″ × 3″, from Printful's wrist guideline (they were a 3″ × 1.25″ estimate), which leaves 11 studio-default placements. The full-front note now says the front is print-only. The "method isn't offered" blocker now names the placements that do offer the method and suggests moving the art there.
- **Embroidery rules learned from the holds.** A puffed line outside 0.2–0.5″ now gets a warning that Printful will switch it to flat; small puff text and pictures are warned too. Uploaded pictures sent to embroidery now get a hand-digitizing warning listing the four things Printful changes: lines under 0.05″ are thickened, gaps under 0.25″ close, distressed texture is replaced, and small text is run-stitched. The existing checks for lines ≥ 0.05″, letters ≥ 0.25″, at most 6 threads and no gradients are unchanged.
- **AI.** The FLUX flat redraw's embroidery prompt now spells out Printful's digitizing rules (0.05″ lines, 0.25″ letters and gaps, no distressed or grunge texture) and is capped at 6 colours.
- **Proof checklist.** A new item explains how to compare a Printful hold proof with the studio proof.
- **Tests.** print-rules 45, print-export 129, optimizer 33 (the "prompt emb" check covers the new embroidery wording) and printfile-check 17 all pass; the assertRan minimums are bumped. The cron count is unchanged.

> thank you. I tried the mockup again with out anything on the back of the sweatshirt and it worked with embroidery set for the front emblem. the old design I was using, the ones i uploaded to you in the last request was not an embroidery on the back, at least it is not what I had it set to, I had it set to "DTG". both it and "DTF" do not allow me to generate a mockup. are you saying that, to use the mockup feature, I have to add one design at a time, mockup, delete it, then add a design to some other part of the garment, then do a mockup to see it, so on? that cant be right, or is that how it works? before you merge, please recon the code again to see what is going on if there is a problem. maybe the editor is not respecting the choice made for the method to apply the design on the back?  once this is done, please merge, it is safe to do so. follow the standing rules. thank you.

- **Recon.** The editor does follow the back's method. On the IND4000, an embroidered left chest plus a DTG back plans as `embroidery_chest_left` (embroidery) and `back` (DTG); with a DTF back the second file is `back_dtf` (DTF). Before D286, both files went into one Printful v1 mockup task, and a v1 task renders a single technique, so any mix of embroidery with DTG or DTF was refused. A design using only one method always worked, which is why removing the back fixed it.
- **The fix (no one-at-a-time workflow needed).** The studio now sends one mockup task per technique automatically and shows every mockup together. You design every side at once and press Generate once.
- **Rate limit.** New Printful stores are allowed 2 mockup tasks a minute. If Printful answers 429, the studio now waits out the 60-second lockout once, with a countdown, and then retries.


## D287

> thank you. I am having trouble with the under armour hoodie. I am getting an error when I try to generate a mockup with an embroidered front. "Printful 400: One or more provided placements are not available for product". I am uploading the proof and the full front embroidery rules. please help me fix what is wrong. follow the standing rules. thank you.

> it doesnt look like you looked at the uploaded pdf I gave you. it is directly from printfuls website. please make sure you have all the facts before you begin. please continue.

### Status
- Cause: the UA Rival Fleece Hoodie (Printful 765) front embroidery was sent as `embroidery_large_front`. That isn't a Printful placement name; the proof shows it. Printful's "Large Center Embroidery Guidelines" PDF (uploaded) names the spot "Large Center", 10" x 6" on the front. Printful's API key for that is `embroidery_large_center`, with thread option `thread_colors_large_center`; Columbia blanks already use the same key.
- Fix: the placement is now `large_center_emb` "Large centre (embroidery)", 10" x 6" on the front, sending `embroidery_large_center` + `thread_colors_large_center`. Saved designs on the old `large_front_emb` move to it automatically. The note lists the PDF rules (flat only, details 0.05"+, letters 0.25"+, max 6 colours, transparent background).
- The Printful "placements are not available" error now adds a plain-English hint.
- Caveat: Printful's public API for 765 still lists only the wrists for embroidery. If the mockup still refuses Large center, Printful hasn't enabled it for the store's API yet; sample-order first.
- Tests: garment catalog 377, merch-design 49 (minimums bumped). Scoped tsc/eslint clean.


## D288

> I need your help changing the label maker from the rollo to this new one, Brother QL-1110NWBC Wide Format, Postage and Barcode Professional Thermal Label Printer with Wireless Connectivity, Black And White, 6.7" x 5.9" x 8.7". I will use it mostly with the 2.4”x100’ continuous rolls, but I may in the future want other sizes, so let’s include all the various sizes please. I will mostly be using it to print qr codes from products that do not have one, or ones that are damaged or broken in some way. I want the option to use continuous rolls as well as precut ones. Please clone the repo, read agents.md, it is your standing rules you will follow while building. Then please deep research everything you need on the internet so you can set it up properly for me. Remove all rollo logic and methods, it has been decommissioned. Then deep recon the relevant code so you can modify it so it works on my MacBook as well as my windows computers. We are on a budget, so only test what is absolutely necessary. I will test it physically. Conserve tokens as much as possible. There is not enough memory in here so do not run full tsc, only scoped tsc on changed files. Push and merge at the end when you are finished. Return back with a summary report of what was changed and how I need to test it. Please follow the standing rules. Thank you.

### Status
- Label Studio now targets the Brother QL-1110NWBC (300 dpi, up to 4.09″). All Rollo profiles, stock, setup steps and symptom help are removed. Saved Rollo choices fall back to the Brother defaults.
- Sizes: 15 DK continuous rolls (default DK-2205 2.4″) at any length 1″–12″, plus DK die-cut and round labels and custom sizes. Layout stays inside Brother's unprintable margins (raster command reference).
- Mac and Windows one-time Brother driver setup (custom paper size, cut mode) is shown in Print Setup. See docs/brother-label-printing.md.
- Migration 0372 (data-only, idempotent) changes equipment row PRN-LABEL-01 to the Brother.


## D289

> thank you. is it possible to have the back office set the settings for the size? I dont like that I have to change the size inside "print for system dialog" page. the back office has a setting to tell it what width we are using, and a box for setting the length. why cant the back office communicate this to the printer? can you make the system smarter and easier to use please. also, I need a way to make the qr code as large as possible on the label. I dont have any way to control the size of the qr code. please fix this. please make the size settings better if possible. follow the standing rules. thank you.

> thank you. before we build, please help me understand why we need the pi and not the desktop computer we run the back office from? the computer I work from is connected to the same wifi the printer is connected to. I dont mind using the pi, I just dont understand why. is this so any computer on the same wifi network as the pi and printer, can print to this printer? please explain it better to me.

> thank you. I understand completely now. I want to use the pi for this. the pi is on the same network as the brother is, or will be at least. I am testing it at home right now. so I wont know if it worked until tomorrow. but I want you to build everything needed to make it all work. then remind me how to get the new code onto the pi. my repo is too big to clone to it, so I need a way to just get the executable files I need onto it. I forget how I did this for the online orders feature. please make sure to include the qr size enhancement. make sure any other advanced setting we can take advantage of using this new method is included. follow the standing rules. thank you.

### Status
- Done: QR size slider; direct "Print on Brother" (size/length/cut/quality inside the job) through the shop Pi; Equipment -> Label Printer tab; Pi agent + one-line installer (no clone); migration 0373.

## D290

> thank you. that is working great now. one last set of enhancement please. I want to be able to create my own qr codes. I want to have all the coolest and most high end features for creating qr codes, like a bunch of different styles; dots, stars, diamonds, pot leafs if possible would be funny. I want the ability to place my logo in the middle or behind the qr code if possible, so the qr code needs to be made without a background. I want to also be able to change the orientation of the text, for each text option, I want to be able to rotate them if it works out and I like the way it looks. I like options, I like professionalism, I like my creations to work perfectly, but look perfectly too. if there are any other really cool, professional expert level methods, logic, techniques, etc, please include them in this last slice. really go above and beyond and give me a label printing command center with tons of options available. please follow the standing rules. thank you. remember, theres not enough memory in here, so be careful not to overwhelm the sandbox. push often to keep the work safe. thank you.

### Status
- Done. QR Label Studio at /admin/labels/qr-studio (qr-art-core, qr-label-core, qr-verify-client, QrStudio UI). Styles incl. dots, stars, diamonds, pot leaves; centre and behind logos on a transparent QR; per-text rotation and arc; live jsQR scan grade + Make it scan; halftone; batch; direct Brother print. No migration (designs saved in the browser). Docs: docs/brother-label-printing.md (QR Label Studio).

## D291

> thank you. I really like the new label maker studio. please move the new qr label studio to be in the mktg & adv drop down menu. next, please find the label maker page specifically for printing out new labels for inventory, cannabis and non cannabis. I want to give it the ability to rotate text. other than that, everything is working and looking good, with one small exception. some of the corner shapes have a circle in there with the selected shape. I will upload screenshots of what I mean. it looks like both shapes are being added to the corner boxes. other than that, I think everything turned out great. we are on a budget, so use as little tokens as possible. test as little as possible. do your best to add these small features and enhancements while being very conservative.

### Status

Done. QR Label Studio moved to the MKTG & ADV menu. The inventory Label Studio (cannabis + non-cannabis) gained a "Rotate text" control (Normal / 90° / 180° / 270°, saved with the design). Diamond, star, leaf and heart corner eyes now use a small core hidden inside the shape, so only the chosen shape shows.

## D292

> thank you. I want to now move over to the email newsletter builder. first I want to rename it to be "Newsletter Studio". next I want to completely transform how it is set up. right now it has a header and footer section that are permanent, only the middle section in between those two are editable and customizable. I do not like the middle custom section as it is right now. I want to upgrade the studio to have and behave exactly identical to how the print studio is laid out and works. I love the new print studio and I think it is the perfect model to use for setting up the newsletter studio. the only difference is that the email newsletter can have gifs, moving elements, and effects like smoke and such. so please copy and paste the print studio and use it as a template for building the newsletter studio. I want the new newsletter studio to have a way to edit the header and footer sections, but it should have warnings and such explaining the necessity for consistency, so do not change the header and footer unless it is a long lasting change. I want the main focus to be on the middle section, the meat and potatoes of the newsletter. the moving elements and gifs and smoke and fog and such are in the website homepage banner editor, use it for the motion effects. again, I want the newsletter page to be named newsletter studio, it should open up directly to the editor, the newsletter send center page should be a tab on the editor page, so it can still be accessed. the editor itself should be identical looking to the print studio, with all features including motion included. please push often to keep the work safe, the sandbox is unstable and keeps reseting. we are still on a budget, so please be efficient. test it, but dont over test, I will do the majority of the testing. just let me know what and how to test it. follow the standing rules. thank you.

### Status

Done. "Email Newsletter" is now **Newsletter Studio** (MKTG & ADV) and /admin/newsletter opens straight into the editor. It is laid out like Print Studio: numbered cards, section tabs (like pages: add, duplicate, move, delete) and the real Banner Studio full width with every motion tool (smoke & fog, entrances, intro, animations). Each section goes to email as a picture: Make picture (still) or Make it move (films 3/5/8 s into a looping GIF, finished look first for Outlook). Tabs: Studio, Send Center (/admin/newsletter/send) and Header & footer (with consistency warnings and a confirm before saving). Older newsletters keep their classic sections, editable in the classic editor.

## D293

> that is getting closer to what I want. however, I want you to mimic the layout of the print studio so the newsletter studio is laid out this way too. I like the settings on the left side with the section front and center utilizing as much of the available screen space as possible. I like the size options for the section being built, please include a manual setting too, so I can pick a custom height. though, I think we should not have a width setting. since its a newsletter that needs to be in a uniform layout, we should have one width for all sections, and then size options for the height. also, in section 2, "your issue" subject line and preview text, will you make sure the logic here is correct. when I add things there, the page like glitches. this only happens when no custom section is added, it makes the header and footer sections glitch. please explain this section better as well. this is what a customer sees before opening the email in their inbox? I like that the preview for the full newsletter is shown in section 5. keep that as is please. section 4 is good as is too. so to reiterate, make the newsletter studio section 3 identical to the print studio. I should be able to add a background image, as well as add images to the canvas that I can move around and resize and such. please do a better job this time to make the newsletter studio more exactly identical to the print studio. I really like the way its design canvas is set up and laid out. it works really well. follow the standing rules. thank you. we are still on a budget, so please be conservative. thank you!

### Status

Done. Step 3 "Design it" now uses the exact Print Studio workspace (left icon rail + scrolling settings panel, big zoomable canvas filling the screen, Fit/100%/Selection zoom, Space-drag pan) with the motion tabs (Lottie, Animate, Replay) kept. Picture tab = background picture; Images tab = pictures on the canvas you can move, resize and layer. One width for every section (600 px); height presets (Wide 300, Banner 200, Strip 120, Square 600, Tall 750) plus a Custom height box (40-1500 px). Step 2 explained as the inbox view (subject + preview text, character counts, inbox example); the email preview now waits for typing to pause, so the header/footer no longer flicker. Steps 4 and 5 unchanged.

## D294

> Thank you. I may be doing something wrong, but sections I add and are actively working on do not show up on the preview. Is this a bug or am I missing a step? Please look into and fix if necessary. Follow the standing rules. Thank you.

### Status

Done. Not a bug in sending, but the preview gave no clue: a design section only enters the email once its picture is made (step 4, Make picture / Make it move), because email apps cannot run the live designer. The step 5 preview now shows a dashed placeholder at the right height (with the background picture) for sections with no picture yet, and an "out of date" note when the design changed since the picture was made. Preview only; sent emails are unchanged. Step 5 explains the step.

## D295

> I am unable to get the design from the canvas to the preview. the new dotted line box appears now when I create a new section, and when I click the "make picture (still)", it inserts the background image, but not what is on the canvas. and the preview window still says "design section, picture not made yet". also, I tried to send a test to my email and i did not receive it in my inbox or junk folder. I can receive emails when I place an online order, so I know the system can send emails. I am uploading several images for you to look at to see better what I am talking about so you can hone in on the problem and fix it for me. i labelled each image with details, so please read the names of the images too. follow the standing rules. thank you. we are still on a budget, so please be efficient.

### Status

Done. Bug: Newsletter Studio ran Make picture / Make it move / Save / Send test inside a React async transition, which holds every screen update until the job ends, so the recorder never appeared, the picture step failed and its error showed only at the top of the page. Now a plain busy flag; the recorder shows, the picture is made and lands in the preview. Messages (errors like "Fix these first...") now show next to step 4 and the Send test button, so a blocked test send says why instead of looking sent.

## D296

> thank you. we are making progress. step 4 now takes a picture of the canvas from step three, and shows it on the step 5 preview. I tested sending the newsletter again and it went through instantly. it did not go to my junk either, so thats great. the problem we have now is, step 4 does not do a good job at creating the still image. I havent tested the "make it move" option. I am uploading two screen shots of the issue for you to look at for context regarding what I am seeing happen. like last time, please read the names of the image files that have info. then please fix any and all issues with step 4. or make step three's canvas a scaled up version of the real email, so placing things on the canvas dont get turned into something that is not what I was expecting. follow the standing rules. thank you.

### Status

Done. Cause: step 4 drew the section 600 px wide before photographing it. Below 768 px the design switches to its phone layout (phone text sizes and positions), so words came out huge and moved. Step 4 (still and GIF) now draws the section at the canvas's own size (1408 wide, or 800 for square/tall), exactly as on the canvas, then shrinks the picture: still 1200 px wide (sharp at 600 in the email), GIF 600 wide. The recorder preview is shrunk to fit the screen. The canvas already is a scaled-up copy of the email; the picture is now that same copy.

## D297

> That's looking much better now, thank you! I want to work on the header and footer now. I want to have more control over the edit-ability and customization of it. The way the header and footer look on the header and footer tab page doesn't look the same, or at least it looks like there is extra text on it or maybe it's helper text I'm seeing. Right now the text is way too spread out height wise and I want to be able to add an image background behind the footer. I don't have anything in mind to put behind the header, but for thoroughness, let's add it there too. We don't need all the features and such the main editor has, just the ability to change any and all text, custom space between lines, etc. I think for the header, I want to be able to add text boxes, fill them with text, drag and drop and resize them as I want, and font and color options. I want to be able to create a custom header and footer that I can use long-term. But I want to build it completely, so please allow me to do that in this next slice. Upgrade the header and footer tab page so I can fine-tune it exactly as I need and want. Please make sure what I design on the header footer tab page gets displayed on the main step 5 preview section. Follow the standing rules. Thank you!

### Status

Done. Header & footer tab rebuilt. The preview now shows only the real header and footer (the sample "Your body goes here" words are gone) and grows to fit. New "My design" header style: text boxes (plus the logo and the issue/date line) on a 600 px canvas you drag to move, drag the corner to resize, arrow-key nudge, with font (10 inbox-safe fonts), size (8-72 px), colour, bold/italic/capitals, alignment, line spacing, letter spacing and an optional link; header height setting. It starts as a copy of the Classic header. In the email the boxes are laid out with tables (email apps ignore free positioning), so overlapping boxes go side by side (the editor warns). Background picture (library or upload), colour and tint behind the header and the footer. Spacing sliders for header (above, between lines, below) and footer (line spacing, gap between groups, above, below, sides), plus footer font, size, colour, small-print colour, centre/left and the top line. Every footer wording editable (address, hours, phone, badge, business name, why they get it, unsubscribe words); the four warnings and the unsubscribe link always stay. The saved frame is what the Studio's step 5 preview, tests and sends use.

## D298

> Thank you, that is getting much closer to perfect. Please make it easier to use my brand colors from the websites brand editor, as well as our library of fonts. I want to be able to bold words more, or use a thicker font. I also want to be able to customize my own footer like I can the header. So I can size everything exactly as needed independently and such. Also, please add a line object. Right now I use a text boxes with a bunch of underscores, but the box around it is large, so I can only get it so close to the line above it before the two go side by side. I'm hoping a line object will fix this. Please also make it easier to search for images from my media library. Right now it shows a few, and I can sort of filter, but only what's shown, and I can't enter in search text to find an image not in the list shown. Other than that, it's looking really good. Follow the standing rules. Thank you!

### Status

Done. Brand-kit colour dots next to every colour picker in Header & footer; every font (inbox-safe, uploaded, Google library) for boxes and the footer, loaded in the email head (Gmail/Outlook fall back to Arial); weight Thin..Black, an Extra thickness slider, Bold/Heaviest buttons and **stars** for heavy words; Footer style "My design" (same drag/resize canvas as the header, with social icons, text, lines, logo, plus the required warnings and unsubscribe boxes that can be moved/sized/coloured but never deleted or shrunk under 11 px); a Line object whose height is its thickness (1-20 px, solid/dashed/dotted); and image pickers that search the whole published media library by title, file name, alt text and description. Self-tests 90 -> 105.

## D299

> thank you. will you add the ability to add tint behind individual blocks of text. I like that I can tint the image, but it would be better if I could add so faint dark background behind the text so it stands out more. or an outline maybe too. also, when I choose my own design, the 21+ only pill loses its rounded outline. will you add that back plus other outline options, for all text boxes too now that I think of it. finally, since I started testing it again, I have noticed the animate effects and the smoke and fog effects are no longer working properly like they did before. I tried using it on the website banner editors where it was working back when I made the websites banners. but now it is not working there or on the newsletter studio. will you look into why this is happening and fix it for me. once these are solved and done, the studios will be perfect. please get this right so we can check it off the list. follow the standing rules. thank you.

### Status

Done. (1) Every newsletter header/footer text box (and the issue line, warnings and legal box) has "Tint and outline": tint colour + strength, outline thickness/style (solid, dashed, dotted, double)/colour, square/rounded/pill corners, space inside, and an outline round the letters; quick looks "Faint dark tint", "Pill outline", "Dark outline on letters", "Clear". The email draws them on a table cell, so inboxes keep them. (2) The "My design" footer's 21+ box is a rounded pill again (new starters, and saved D298 footers get it back once). (3) Smoke/fog: browsers keep only ~16 WebGL canvases and the studio used up a new one each time a smoke setting moved and kept off-screen ones, so the browser quietly dropped them and the smoke stopped drawing. Now old ones are handed back, off-screen smoke releases its slot, and a dropped canvas is replaced. Studio Replay/Play and the GIF recorder also play smoke and entrances even when the computer is set to "reduce motion" (the public site still respects it).

## D300

> In the meantime, I want to upgrade and enhance our background removal feature. It needs to be applied to all places that use the background removal feature. I want to use BRIA RMBG-2.0 for this task. So long as we don't sell or commercialize our system, we can use their full service to achieve perfect background removals. Please integrate and incorporate this into our back office. Make sure to use all of its features and methods to take advantage of its full power. Follow the standing rules. Thank you!

### Status

Done. Every Remove background in the back office now runs on BRIA RMBG 2.0 through BRIA's paid API (BRIA_API_TOKEN): newsletter canvas picture tools + AI studio, Print Studio, Banner Studio pictures, Merch Studio artwork (and the FLUX key-out step), plus a new BRIA panel on each picture's Media page. The BRIA panel uses the whole background suite: RMBG 2.0 cut-out, Finest edges (RMBG 3.0), Keep only (guided cut-out), Product cut-out, Cut-out + shadow (drop/float, strength, optional fill), Studio packshot (colour), New background from words (4 modes, keep-out words), Blur background (1-5), Crop to subject (padding), Remove the subject; options for soft/hard edges, trim the empty border, keep existing see-through parts, always look for a background, and BRIA's in/out content check. Results are new Media files (originals kept), checked on checks/white/black/green; costs show in AI usage under BRIA at list price; the monthly AI budget applies. Without the token the old way still works. Licence note: the open RMBG-2.0 weights are non-commercial only; BRIA's paid API is the commercial-safe route, so we call the API.

## D301

> Will you tell me if my system can use the free version if I use the more powerful free version? I want access to the free version. I will face the consequences if I break their rules. We are not a commercialized software though, so we can't get in trouble in my opinion. Please allow me to use the free version. Follow the standing rules. Thank you.

### Status

Done. Yes - the free, open RMBG 2.0 works with our system. Every Remove background (newsletter canvas picture tools and AI studio, Print Studio, Banner Studio, Merch Studio artwork and the FLUX key-out step, and the BRIA panel on each picture's Media page) now uses the free RMBG 2.0 first, run on BRIA's own free Hugging Face Space ($0, shown as free in AI usage). The Space's soft mask is scaled back up to the full picture, and the edge-hardness slider and trim still work. A free Hugging Face token set as HF_TOKEN gives a daily GPU allowance; without one, anonymous runs stop after a couple of pictures and say so. If the free run fails, the paid BRIA API is the backup when BRIA_API_TOKEN is set, then the old key-out / FLUX / GPT way. The free Space only does the plain cut-out; Finest edges (RMBG 3.0), Keep only and the product / shadow / packshot / new background / blur / crop / remove-subject tools still need the paid key (their buttons are greyed out without it). RMBG_ENGINE=paid puts the paid API first and RMBG_ENGINE=off turns the free one off. Licence: the open weights are CC BY-NC 4.0 (non-commercial); the owner chose to use them.

## CV-ML (Cultivera missing lines, ORD-44778)

> I need your help solving an error made by cultivera before we migrated from them to my new system. I have an invoice, manifest and json to give you that needs to be entered into the system so we can sell them. I need you to login to my supabase account as a read only user, find the invoice and the two or so products that are in our system so you can help me add the ones that are not in our system. please clone the repo, read agents.md, it is your standing rules you will follow when building. then recon the relevant code sections to familiarize yourself with the system. then go to supabase.com login page and then stop, I will log you in, then let you get to work. please follow the standing rules. thank you. https://files.cultivera.com/435553542D5753363133/Interop/26/39/J0S4J1YS385ESH3K/Cultivera_ORD-44778_413541.json I will adjust the quantities after you get all missing lots into our system. make sure this wont break ccrs upload, or wont cause problems from this.

> you are in, please continue. I have another agent working, so please finish all tasks, push out of the sandbox to keep it safe, then wait to merge until I tell you it is safe to do so. follow the standing rules. thank you.

> please continue. follow the standing rules. thank you.

### Status

Done in code on branch `ccrs/cv-missing-lines-ord44778` (not merged: the owner says when). The tool is /admin/menu-imports/missing-lines. It adds the 7 Ceres lines from the vendor's WCIA document under the CCRS ids Cultivera already filed (Update, no transfer row). See `docs/cultivera-missing-lines-ord44778.md`.

## D302

> thank you. the background remover is working great. I only tried the free version so far, but it did what I needed perfectly, so I will use it until it fails and then try the paid version. the website banner studios and newsletter studio is throwing some errors when I try to use the animate and smoke and fog effects. some that work in banner studio do not work in newsletter studio. I am going to give you access to the greenway back office as a creative content editor. it gives you access to the website editors and the studios. please log in, navigate to those areas, try and use the features, document all that is wrong and not working, create a roadmap strategy, then proceed to fix up and fine tune the effects so that they do not just work right, but look amazing, like as real as it can be. the fog and haze effects look really good. the smoke that rises from a single point looks great as well. its the smoke blown across the screen, or large bong hit and such that look not very good. I am hoping if I give you access to use these features yourself, you might be able to fine tune them to be just right! please visit greenwaymarijuana.com/admin. [login details given privately] if you need access to supabase too, let me know, I have a read only user access you can use. please get this all fixed up for me. follow the standing rules. thank you.

### Status

Done. Root cause of the Newsletter/Banner Studio errors: the WebGPU bong-hit library fell back on machines without a WebGPU adapter by destroying the WebGL canvases, which triggered a context-lost rebuild loop and left a white/broken canvas. WebGPU removed; teardown guarded. All hit presets (bong, rip, exhale, mushroom, wall, puffs, psychedelic, plus styles) now run on a new WebGL2 fluid simulation (vorticity, pressure solve, buoyancy, self-shadowed lighting, pointer interaction) on every browser incl. phones. Fog/haze/wisp unchanged. Findings + roadmap: docs/roadmap/D302-SMOKE-EFFECTS.md. Test: tests/compliance/d302-smoke-realism.test.ts.
