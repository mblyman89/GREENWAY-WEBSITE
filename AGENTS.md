<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

<!-- BEGIN:greenway-standing-rules -->
# Greenway Back-Office — Standing Rules (BINDING)

These rules govern ALL work in this repository. They are owner-mandated and permanent.

1. **Record every request verbatim.** Capture the owner's words word-for-word before acting.
2. **Deep-research every topic. Ground all decisions in verified fact — never guess.** Cite the authoritative source. If unsure, STOP and ask.
3. **AI / crawler / machine output is DRAFTS-ONLY.** An employee validates before it becomes truth. Never silently invent a value; surface a precise warning for the human to resolve. **Exception (owner-authorized D221, "please change agents.md to allow the ai to auto publish assets"):** media-library assets may be auto-published by the system - (a) a picture or COA saved from a vendor's own menu or website whose vendor is known (`publish_reason = vendor-source-auto`, migration 0352), and (b) AI-written image descriptions, captions, alt text, tags and SEO fields on those assets. Auto-publish only makes the file available in the library: it is always reversible (archive / set back to draft), every auto-published row records why (`publish_reason`, `field_provenance`), a person-entered value is never overwritten, and anything doubtful is flagged `review_state = needs_review` instead of published. Attaching an asset to a live product, vendor or brand card - and every fact about a product (potency, price, category, compliance) - stays drafts-only for a person to validate. **Owner authorizations (D244 R-1, verbatim):** "a product should be publish once it has a picture. the other important details like description and facts can come later." - so a product card publishes automatically right after a *person* attaches a published photo to it (`publishOnPhoto`, `src/lib/enrichment/publish-on-photo-server.ts`; never for an archived card; switch off with `ENRICH_PUBLISH_ON_PHOTO=off`). "lets drop it to 80%." - Accept all takes drafts at 80% or better (`ACCEPT_ALL_THRESHOLD`). "best guesses should auto accepted, but flagged so we can take a closer look once we have time to." - a person's Accept all click also accepts best guesses, which stay flagged (`|best-guess` without `|checked`) in "Needs a closer look" until a person presses Looks right. Every accepted value still passes the compliance gate first, the AI itself never presses Accept, and AI-drafted potency or strain type stays a draft a person accepts (D244 R-2: a potency number must match a POS / lot / COA number, a best-guess potency is never taken by Accept all, and an accepted value is written to the card stamped `reviewer`; a person may edit any draft before accepting, and the edited value passes the same checks). **Owner authorization (D253, verbatim):** "I am fine with option a first until we are granted integrator status. the reason I want to automate is obviously, waiting hours in between uploads is ridiculous. I will log in, and then you can upload the three batches, waiting for each email response before uploading the next set." - so the assisted CCRS uploader (`src/lib/compliance/ccrs-auto-upload-*.ts`, `tools/ccrs-uploader-extension/`, migration 0369) may upload CSV files the system already built, through the owner's own logged-in CCRS page in a browser he paired, and may apply CCRS's answer emails acting as the owner who pressed Start. Limits: the owner logs in himself (no password is ever stored or typed by the system); a run starts only when a person with settings.manage presses Start (production needs "UPLOAD" typed); one group at a time, the next group only after every email of the one before is applied and accepted; any refusal, unknown result, CCRS page it does not recognise, logout or lost permission stops the run and alerts the owner; nothing uncertain is ever re-sent blind; and the file contents themselves are never AI-written. Switch off with `CCRS_AUTO_UPLOAD=off`. **Owner authorization (D254, verbatim):** "yes, please build the keep alive and alert system as a back up plan." - so while a run waits for CCRS's email or the gap between groups, the extension may re-read the owner's own logged-in CCRS page (a page read only: no upload, no typing, no log-in) about every 10 minutes. This is OFF unless `CCRS_KEEPALIVE=on`, and stays off until the examiner answers the question added to the email; the log-in alert is always on.
4. **Walk the file tree repeatedly.** Do not assume something doesn't exist — verify. Reuse existing, verified work instead of rebuilding it.
5. **Ship 6 slices at a time.** Each slice: ground → PURE `*-core.ts` logic + `__run…Tests()` → verify (tsc 0, eslint 0, next build ok) → branch → PR → **rebase-merge** (rule 6) → sync main.
6. **`main` is branch-protected, and REBASE MERGE is the only way in.** Owner-authorized, permanent. Every change goes through a branch + PR, merged with `gh pr merge <n> --rebase --delete-branch --admin`. Never a merge commit, never a direct push to `main`. History stays linear, so any slice can be reverted as a unit.

   **Never squash-merge in this repository.** This is not a style preference, it is a deployment constraint, and it was established by direct experiment on this repo rather than assumed. A squash merge performed by the automation token rewrites the commit **author** to `superninja-app[bot]`, which belongs to no team member, and Vercel then refuses the deployment with **BLOCKED** and no build logs (rule 7). Measured on throwaway `zz-lab/*` branches:

   | merge method | commits in PR | resulting author | Vercel |
   | --- | --- | --- | --- |
   | squash | 2 (PR #1090) | `superninja-app[bot]` | BLOCKED |
   | squash | 1 (PR #1091) | `superninja-app[bot]` | BLOCKED |
   | rebase | 3 (PR #1092) | `Greenway Dev <dev@greenwaymarijuana.com>` on all 3 | builds |

   Rebase merge rewrites each commit's **committer** to the bot but leaves the **author** intact, and Vercel reads the author. Note that a rebase merge changes commit SHAs, so after merging, re-sync local `main` with `git fetch origin && git reset --hard origin/main` instead of assuming the branch SHAs survived. Keep Supabase migrations **idempotent** (owner applies them MANUALLY in the SQL editor).
7. **Every commit MUST be authored `Greenway Dev <dev@greenwaymarijuana.com>`.** This is a DEPLOYMENT PRECONDITION, not a preference. Vercel resolves the git author email to a GitHub account and refuses to build when that account is not a team member — the deployment shows **BLOCKED with no build logs**, which looks nothing like a build failure and cannot be diagnosed from CI. `dev@greenwaymarijuana.com` is verified on the owner's GitHub account `mblyman89`; Slice 13 was authored `superninja@ninjatech.ai`, which belongs to no GitHub account, and was blocked. **Set the identity before the first commit of every session** — git does not error on an unset identity, it silently invents one from the hostname:
   ```
   git config user.name  "Greenway Dev"
   git config user.email "dev@greenwaymarijuana.com"
   ```
   Enforced by `scripts/compliance/verify-commit-authorship.ts` in CI. Because a rebase merge (rule 6) preserves each commit's author verbatim, the branch author is exactly what lands on `main` — so the identity must be right **on the branch**, before the merge. CI cannot catch it after the fact, because a merge that rewrites authorship produces a commit that no CI run ever inspected.
8. **Money in MINOR UNITS (cents).** Convert only at the boundary.
9. **Pacific time is the business clock.** Greenway operates in `America/Los_Angeles`. Any calendar-day / reporting-period logic MUST anchor to Pacific, never raw UTC.
10. **Prefer non-blocking narrative updates;** only use `ask` for essential decisions. Use best judgment even when it's harder.
11. **🔴 RECEIVING INTAKE IS THE ONLY WAY PRODUCTS ENTER GREENWAY. THE CULTIVERA MENU IMPORT IS A ONE-TIME EVENT THAT WILL NEVER BE USED AGAIN.** Owner-mandated, permanent. Products arrive as a **vendor manifest / invoice with physical inventory** and are received through `src/lib/inventory/intake-*` → `inventory_lots` → mastering → staged menu → published menu → POS/cart. That chain is the **real, permanent, business-critical infrastructure that maintains the business** — it runs every time a truck arrives, forever.
    - **Cultivera is crap data we import ONCE to get it into our own software.** It is **not** an architecture, it is **not** the product pipeline, and we do **not** build the system around it. `src/lib/purchasing/cultivera-*` and the spreadsheet/menu import (`src/lib/pos/import-service.ts`) are **migration tools with an expiry date.**
    - **Fix order for ANY pipeline work — no exceptions:** (1) receiving intake, (2) mastering/staging/publish, (3) POS/cart/promotions, (4) Cultivera **last**, and only when it blocks the one-time import.
    - **Before shipping any "pipeline" change, verify it reaches receiving intake.** Unifying a rule across the menu half while the receiving door still has its own copy is **not** done. This rule exists because SLICE T1 unified five brand matchers and every one of them was in the promotions/menu half: the receiving resolver still used `.ilike("display_name", label)`, which ignores case ONLY. Measured over the store's 168 real brands and 771 realistic manifest spellings (`scripts/recon/receiving-brand-gap.py`): **ILIKE resolved 41.2%, the shared matcher resolved 100% — 453 spellings were silently dropped.** `inventory_lots` has no `brand_name` column, so an unresolved brand wrote `brand_id: null` with **no error**, the item reached the menu **unbranded**, and it fell off Top Shelf Thursday **at full price**.
    - Never re-implement a rule that already has a shared core. Receiving brand identity now goes through the SAME `brandKey()` as promotions (`src/lib/inventory/brand-resolve-core.ts`), enforced by `tests/compliance/receiving-is-the-real-pipeline.test.ts`. Living reference: `docs/RECEIVING-IS-THE-REAL-PIPELINE.md`.
12. **Vercel plan: PRO (required). Crons may run as often as once a minute — use that where it buys real safety, and build every cron route for it.** Owner-stated (L-34): the project cannot be deployed on Hobby, so Pro is permanent, not an experiment. Verified from Vercel's docs (cron "Usage and pricing" and "Managing cron jobs"; Functions "Usage and pricing", read 2026-09-24):
    - **Limits on Pro:** 100 cron jobs per project; minimum interval **once per minute**; **per-minute** scheduling precision (Hobby was once a day, ±59 min). Expressions are **UTC** — convert from Pacific (rule 9) and write the arithmetic in the route header, because `vercel.json` cannot hold comments.
    - **Delivery is best effort.** Vercel may deliver the same tick **twice**, a run that outlasts its interval can **overlap** the next, a failed invocation is **not retried**, and Instant Rollback does **not** roll back cron definitions. So every cron route MUST be: idempotent; guarded against concurrent runs with a real claim (compare-and-swap or insert-then-verify — a read-then-act check is NOT a lock); and redundant enough that one skipped tick loses nothing.
    - **A tick is a REQUEST TO CONSIDER, never a command.** Timing decisions live in a pure core. Rows that record a refusal ("not due", "cooldown") must never reset the clocks the decision reads, and routine refusals must not be written on every tick. L-34 found exactly these defects the moment the Leafly cadence was raised — a once-a-day cron hides them. **Before raising any cron's cadence, execute the real core at the new tick rate and compare before/after** (template: `scripts/recon/l34-cadence-probe.mts`).
    - **Cost is not the constraint:** Pro bills function invocations at **$0.60 per million** (plus active CPU only while executing). Every-2-minutes is ~21,600 invocations a month. Choose cadence by what the business needs, not by invocation count.
    - **Current schedule (pinned by `tests/compliance/leafly-certification.test.ts`, which parses every expression):** `leafly-ack-sweep` every 2 min (owner asked for 2–3; gives each order ~6 chances inside Leafly's 15-minute window); `leafly-menu-sync` every 15 min (= the finest interval the owner can pick); `lookup-jobs` every minute (R19 S13: the "Look up all N products" worker; leased by compare-and-swap, an idle tick is one indexed query); `content-schedule` every 5 min (R46 scheduled publish); `cutover-watch` every 5 min at :02/:07/… (`2-59/5`, off content-schedule's minutes; R50 A4: Cultivera harvest / import failure alerts, each alert claimed in `compliance_reminder_log` before it is sent); `compliance-reminders`, `regulatory-watch`, `atm-sync` daily; `ach-approvals-reminder` daily at `0 15 * * *` UTC (R41 S0 / D-7: emails Michael when Stephen's ACH requests or stop actions are waiting; claimed once per Pacific day in `compliance_reminder_log`). `ach-deadline-1pm` at `0 20-21/1 * * *` UTC (R41 S5: 1 pm Pacific is 20:00 UTC in PDT and 21:00 UTC in PST, so both ticks run and the pure planner `planAfternoonDeadlineReminders` sends only from 1:00 pm Pacific to the 4:00 pm cutoff on a file's deadline day; each file's `ach-deadline:<id>:1pm` key is inserted in `compliance_reminder_log` before the email). `expired-quarantine` daily at `20 11 * * *` UTC (Fix Phase 1.6b, G-24: 4:20 AM PDT / 3:20 AM PST, before the 8 AM open; moves Active expired edible, liquid edible, tincture, capsule and RSO lots to Quarantine with a compare-and-set on `active` and an audit row per lot, owner decisions D36, D44). `inbound-reconcile` every 15 min at `7-59/15 * * * *` (Fix Phase 3.2a, G-17: the vendor_intake@ mailbox check; lists Resend's received mail and the Gmail mailbox, pulls in any email the webhook missed under the 0255 insert-first delivery claim, retries temporary failures by compare-and-set on `retry_count`, each alert claimed in `compliance_reminder_log` before it is sent; a quiet tick writes nothing). `exception-retry` every 5 min at `3-59/5 * * * *` (D178 S1: retries register exceptions the pure core calls system faults, or a lower discount rate recorded as rung; each row claimed by compare-and-swap exception→pending while no order exists, at most 6 tries, `orders.pos_client_uuid` UNIQUE is the net; a quiet tick is one read). `platform-health` daily at `25 14 * * *` UTC (G-71a/G-71b: 6:25am PST / 7:25am PDT; the DB contract check, the monthly platform review and register deadline warnings, each email claimed in `compliance_reminder_log`; rules 15 and 16; G-71c adds the rolled-back money-path test and G-71d the 24-hour error digest to the same run, while error spikes alert as they happen from `src/instrumentation.ts` and the service-role fetch tap, not from a cron). `db-vitals` every 10 min at `9-59/10 * * * *` (D193 DB health B: reads the database's vital signs through 0345 `platform_db_vitals`, clears stuck APP connections through `platform_db_heal_stuck` when Greenway Partner is on Level 2, stores a compact reading at most hourly unless something is wrong, emails staff once per database restart (keyed by the new start time) or at most once an hour of trouble, each claimed in `compliance_reminder_log`; a healthy tick is one small read). `coa-trust-all` every 5 min at `1-59/5 * * * *` (D206: the overnight re-read-every-COA job; lease by compare-and-set; an idle tick is one read). `media-describe` every 10 min at `8-59/10 * * * *` (every 5-minute offset is taken; shares :08 only with exception-retry's one-read tick) (D221 M4: the media library vision + SEO worker, model `gpt-6-luna` detail high; the run row in `media_ai_runs` is leased by compare-and-set on `lease_token`/`lease_until`, stops at its budget cap, a follow-new run describes newly harvested images within one tick (about 10 minutes); an idle tick is one read and writes nothing). Changing a cadence means changing that test on purpose, with the reason.
    - **Unchanged by the plan:** rules 6 and 7. The owner may make the GitHub repository public or private depending on Actions minutes; rebase-merge and `Greenway Dev` authorship apply either way, so builds keep working when it goes private again.

13. **Staging is PAUSED by the owner. Ignore it; production is the only deploy that gates a merge.** Owner-stated (after L-45, verbatim): *"I paused the staging site. I was using too much of their usage. Don't worry about it. Add it to the standing rules please. The supabase staging db is paused too."*
    - The Vercel project **`greenway-staging`** is paused, so its PR check reports **"Deployment was blocked"** on every PR. That is EXPECTED and has no code cause. Do **not** push empty commits for it, do not investigate it, and do not wait for it.
    - The **Supabase staging database** is paused too, so the **"Supabase Preview"** check may skip or fail. Also expected; ignore it.
    - **Preview deployments are OFF for every branch except `main` (USAGE-5).** `vercel.json` carries `"git": {"deploymentEnabled": {"main": true, "**": false}}`, so a PR push creates **no** Vercel deployment and **no** `Vercel – greenway_website` PR check. This was measured before it was adopted, not assumed: on 2026-09-27 a throwaway branch carrying that block (`2bf9afd8`) produced zero deployments and zero commit statuses, while a control branch pushed 12 s later (`4bc60b12`) produced a Preview deployment on `greenway_website` within 4 minutes. Vercel bills builds per CPU-minute and the GitHub deployments API showed 10–24 Preview builds a day on `greenway_website` (2026-09-23 → 26), so every one skipped is money. Do **not** "fix" the missing PR check by pushing empty commits, and do **not** remove the block to get a preview; if a preview is genuinely needed for one branch, add that branch name as `true` in the same object for that PR only and delete it before merging.
    - **Merge gate while staging is paused and previews are off:** CI `build`, `compliance`, `migrations` green. There is no Vercel PR check to wait for at all — the probe commit carried **no** status from either Vercel project (the paused `greenway-staging` "Deployment was blocked" line disappears from PRs as well, because that project reads the same `vercel.json`). Production is verified **after** the merge, and that step is now mandatory rather than optional. After merging, verify production by reading the **`greenway_website` context itself**: `gh api repos/mblyman89/GREENWAY-WEBSITE/commits/<sha>/status --jq '.statuses[]|select(.context=="Vercel – greenway_website")|.state'` until `success`. Do NOT use the combined top-level `.state`: with staging paused it contains the blocked `greenway-staging` context and reads `failure` forever (observed on the L-45 merge `9d498a09`). If `greenway_website` fails with no code cause, one empty commit (authored per rule 7) re-triggers it.
    - Never point code, tests, scripts or docs at the staging URL or the staging database as if it were live. This rule stays until the owner says staging is back on; then delete this rule in its own PR.

14. **The root `/workspace` folder of the agent environment is yours to use, all of its space.** Owner-stated (Round 6, verbatim): *"commit work out of the sand box as much as possible, keep things in the root workspace folder if you need or want, I have nothing in there but space for you to use to keep our code safe from sandbox resets. please add to the standing rules that the main root workspace folder in this environment is available for you to use, all of its space."*
    - Keep the clone, scratch plans (`/workspace/todo.md`, never `repo/todo.md`), logs, local Postgres dumps, downloaded evidence and helper scripts there. Nothing in `/workspace` outside the clone is the owner's; there is nothing to protect from you.
    - **Commit and push early and often.** Push the slice branch after every meaningful step (a WIP commit on the branch is fine; the rebase merge keeps them, so write real messages and keep authorship per rule 7). A sandbox reset must never lose more than one step of work.
    - The space is for safety, not a second repo: anything the product or a future agent needs (evidence, checks, scripts) goes **into the repo** in the same PR.

15. **Be deliberate with the database. Never rely on it, or on the platform, to do things for us.** Owner-stated (owner message 12, verbatim): *"Update the standing rules so we don't rely on the database to do things for us and we are more deliberate about how we communicate with the database."* Why: in R-RET Supabase's 2026-10-30 change stopped granting new tables and functions to the API roles automatically, and customer returns broke at the counter with `42501`. Then, building G-71a, the 0331 PG check caught the opposite failure: 0330's default privileges had silently granted `UPDATE`/`DELETE` to `service_role` on a table meant to be append-only. A default can take a permission away or hand one out; either way we did not decide it.
    - **Every migration states its permissions in full.** For each new table, view, sequence and function: `revoke all ... from public, anon, authenticated` unless a role is meant to have it; `grant` exactly the verbs the code uses to the role that uses them (normally `service_role`); and explicitly `revoke` from `service_role` any verb a default-privilege rule may have added that the object must not have (append-only tables get `select, insert` only). Functions: `security invoker` unless definer is required and justified in the header, a pinned `set search_path`, `revoke execute ... from public` and grant it by name. Never rely on column defaults, triggers, RLS, default privileges or extension behaviour to do work the code assumes was done without a migration that creates them and a PG check that proves them.
    - **The migration's PG check proves the grants**, not just that the object exists: `has_table_privilege` / `has_function_privilege` for every role that must and must not have access (template: `scripts/recon/platform-health-0331-pg-check.sql`), wired into `scripts/compliance/verify-migrations-execute.ts`.
    - **Every table and function the code touches is in the DB contract.** After adding or removing a `.from("…")` or `.rpc("…")`, run `npx tsx scripts/platform/build-db-contract.ts` and commit `src/lib/platform/db-contract.generated.json`. `tests/compliance/g71a-db-contract.test.ts` fails if it is stale, and the daily platform-health check (G-71a) asks production every morning whether the server can still reach each one.
    - **Every database call reads its error and says what it means.** Never ignore `{ error }`. Classify the codes that mean the platform moved: `42501` (permission: a grant is missing, so ship a migration), `42883` / `PGRST202` (function missing or signature changed), `42P01` / `PGRST205` (table missing). Show staff the plain meaning and the fix (`reportForCallError` in `src/lib/platform/db-contract-core.ts` is the pattern for the first two). A call that can fail silently is a bug.
    - **Name things explicitly.** Select the columns you need, not `*`, in new money and compliance paths; write `week_key: null` and similar rather than leaning on a default; claims use a UNIQUE key and treat `23505` as "already done" (rule 12).

16. **Review the platforms every month, and keep the platform changes register current.** Owner-stated (owner message 12, verbatim): *"Let's build 1-4 first. I see real value in all of them."* Item 2 was a written list of upcoming vendor changes with a monthly review. The register is `src/lib/platform/platform-changes.ts`, mirrored in `docs/PLATFORM-CHANGES.md` (`tests/compliance/g71b-platform-changes.test.ts` keeps the two identical), and shown on **Settings → Platform health**.
    - **The reminder is automatic.** The daily `platform-health` cron emails staff the monthly review on its first run of each Pacific month, and warns 30 days, 7 days and 1 day before each open item's deadline and once when it is overdue, each claimed in `compliance_reminder_log` first (rule 12). The page flags the register as stale 45 days after `REGISTER_REVIEWED_ON`.
    - **At each review:** read every source in `PLATFORM_SOURCES` (the Supabase breaking-change and deprecation changelogs, the Vercel changelog, Next.js support dates and releases, the GitHub Actions changelog, the Node.js release schedule); add every change that touches the database, hosting, runtime or CI with its vendor link, its real deadline and what it means for Greenway, grounded in the code (rule 2), not guessed; update the .ts and the .md together; move `REGISTER_REVIEWED_ON` to the review day; ship it as its own small PR.
    - **`action-needed` items become slices before the deadline**, never after it. Mark an item `done` only when the fix is merged and verified in production, and `not-affected` only with the reason written in its impact line.
    - Any agent starting work after a vendor deadline has passed checks the register first: if an item is open and overdue, say so to the owner before anything else.

17. **Locked versions; upgrades only by pull request, through the full CI gate.** Owner-stated (owner message 14, verbatim): *"Thank you. Please now complete item 5 to close all gaps. Fit inside this slice the node.js fixes too please."* Item 5 was *"Locked versions plus upgrade pull requests through CI, Small, Surprise breakage from library updates."* (G-71e.)
    - **Every dependency is one exact version.** `package.json` and `merch-site/package.json` carry no `^`, `~` or other ranges, and agree with their `package-lock.json`. `.npmrc` has `save-exact=true` so `npm install <pkg>` keeps it that way. Install with `npm ci`, never `npm install`, unless you are deliberately changing a version.
    - **Node is pinned in the repo, not the dashboard.** `engines.node` is `"24.x"` in both package files (Vercel reads it and it overrides Project Settings). CI reads the same field (`node-version-file: package.json`); never write `node-version:` in a workflow, because it would override the file. Changing Node major means changing `PRODUCTION_NODE_MAJOR` in `src/lib/platform/version-pins-core.ts` and both `engines.node` values in one slice, with the full gate.
    - **Every GitHub Action is pinned to a full commit SHA** with its release in a comment (`uses: actions/checkout@<40-char sha> # v7.0.1`). Resolve the SHA with `gh api repos/<owner>/<action>/git/ref/tags/<tag>`.
    - **Upgrades are ordinary Greenway Dev pull requests; there is no Dependabot (G-74).** Owner-stated (owner message 16, verbatim): *"Can we go back to the old way of merging pr’s?"* `.github/dependabot.yml` was removed because Dependabot's commits are authored by `dependabot[bot]`, which fails CI's authorship check and which Vercel will not deploy (rules 6 and 7); `tests/compliance/g71e-version-pins.test.ts` fails if the file comes back. To find upgrades, run `npx tsx scripts/platform/upgrade-plan.ts` (read-only; asks registry.npmjs.org; pure logic in `src/lib/platform/upgrade-plan-core.ts`). It lists, for `/` and `/merch-site`: patch and minor releases at least 7 days old; majors; `@types/node` majors held to the Node major production runs; packages that must move together (react / react-dom, the @capacitor packages, next / eslint-config-next); deprecated pins. Run it at the monthly platform review (rule 16), and sooner for a security fix. To take upgrades: (1) read every package's release notes and note breaking changes; (2) on a new branch, set the exact versions in `package.json` (no ranges) and run `npm install` so the lockfile matches; (3) commit as Greenway Dev, push, open the PR; (4) wait for every CI job to pass, including `next build`; (5) rebase-merge (rule 6); (6) verify production (rule 13). Take patch and minor upgrades together in one PR. Take each major in its own slice with a ledger row. The GitHub Actions SHAs move the same way: resolve the new tag's SHA and update the `# vX.Y.Z` comment.
    - `tests/compliance/g71e-version-pins.test.ts` runs `version-pins-core.ts` against the real files and fails the PR on a range, lockfile drift, a missing or wrong `engines.node`, a Node literal in CI, an unpinned action, or a Dependabot config file.

18. **Speed is a requirement, not a polish step. Every change keeps the back office fast.** Owner-stated (2026-11-05, D186-D190, verbatim): *"If there is ways to pin optimization and efficiency in the test suite or code or something like that, please make it a permanent issue to address every time we add to the repo. I want optimization and efficiency to be paramount now that we are in live production."* Why: on 2026-11-05 `menu_items` held 720,000 rows for ~2,300 products (a full copy per intake stage), the facts lookup's fallback walked all of them on every timeout (3.4 hours of database time in one day), and the cockpit waited for its slowest of ~20 reads before drawing anything.
    - **Read only what you need.** Scope by key, version or id; never "read everything, filter in JavaScript". `menu_items` reads are scoped by `menu_version_id` or row `id`; "newest facts per product" goes through `loadLatestMenuFacts(admin, keys)` (one row per product), passing the keys you actually need. Pinned repo-wide by `tests/compliance/perf-guard-menu-items-scope.test.ts`.
    - **One query per list, never one per item.** Batch with `.in()` through `chunkedIn` and page with `pagedAll` (`src/lib/supabase/chunked-in.ts`); a query inside a `for` loop over rows is a bug unless the comment says why it cannot be batched.
    - **Every list read is paged or provably small.** PostgREST silently stops at 1,000 rows; a read that can pass that must page with a UNIQUE order and read its error (rule 15). A fallback must never be heavier than the thing it replaces: a timeout is reported, not answered with a bigger scan.
    - **Pages stream.** An admin page awaits only what the first paint needs (session, params) and puts each independent section in its own `<Suspense>` with a skeleton, so one slow read never holds the page. The cockpit pattern is pinned by `tests/compliance/perf-p3-cockpit-instant.test.ts`. Shared reads use React `cache()` so a request reads them once.
    - **CACHE THE DISPLAY. NEVER CACHE THE MONEY.** Display figures may sit behind a short `unstable_cache` that never stores a failed read (`src/lib/admin/cockpit-cache-core.ts`); filings, exports, tax returns and anything that moves money always read live.
    - **Data that grows forever gets a retention plan in the same PR** (what is kept, what is pruned, and who runs it), like `0344_menu_copy_retention`.
    - **Where the code runs is pinned:** `vercel.json` `"regions": ["sfo1"]`, next to the Supabase database in us-west-1 (N. California). Moving either one means moving both, on purpose.
    - **When you are unsure, measure.** Read `pg_stat_statements` (read-only) or time the page before and after, and put the numbers in the PR. A change that makes a hot path slower needs the owner's yes.
19. **Greenway is LIVE. Nothing may wipe it, and every new table or migration is KEEP.** Owner-stated (2026-12-12, BK5, verbatim): *"the factory reset is something I want to lock and hide at some point. we built it so I could test the system and database before we launched. now that we have a proven system, I no longer want that feature available to be accidentally used and wipe me out. so it may be worth adding a new standing rule about all new tables and sql migrations are on the keep list."*
    - **The factory reset stays locked and hidden.** The action and page refuse unless `FACTORY_RESET_UNLOCK=on` (`factoryResetUnlocked`, `factory-reset-core.ts`), and migration 0385 revokes `gl_factory_reset` / `reset_operational_data` from anon and authenticated (the app's role). Never re-link it, re-grant it or set the switch without the owner's written instruction in that session.
    - **Every new table is classified KEEP** in `factory-reset-core.ts` `TABLE_RULES` in the same PR, even under a WIPE family prefix (`gl_`, `atm_`, `plaid_`...), with a `because` naming this rule. A new table is never added to the reset's wipe list.
    - **Migrations never delete or truncate live business rows** to "clean up". Corrections are new rows or reversals (the ledger is append-only); a one-time data fix ships in `docs/sql/` with a dry run, its count shown to the owner, and is run by the owner.
    - The year-end books-only rehearsal wipe (bible I-01) is the only planned exception, and only with its own preview and the owner pressing it.

## 🔴 CCRS COMPLIANCE — ALWAYS CHECK AND SATISFY (BINDING)

### ⛔ MANDATORY FIRST STEP — READ THE BIBLE BEFORE YOU EDIT ANY CCRS CODE

**`docs/ccrs-bible/` is REQUIRED reading and it OUTRANKS memory, habit, and every other
doc in this repo.** Before you touch ANY file that produces, validates, schedules,
displays, or records a CCRS file — or any schema/route/component those files depend on —
you MUST, in this order:

1. Read `docs/ccrs-bible/00-INDEX.md`, then `01-standing-rules-and-handoff.md` (the
   owner's binding rules + the 8-step slice protocol), then `05-owner-decisions-log.md`
   (what the owner has already decided — do not re-litigate or "improve" on it), then
   `04-current-state-and-gap-matrix.md`, then `09-slice-plan.md` (the slice order is
   BINDING; find the slice your work belongs to and follow it).
2. Ground every CCRS rule you rely on with a pin into `02-authoritative-spec.md`
   (`[G L####]`, `[FAQ L####]`, `[API L####]`, `[LOGIN/ADMIN/SAW/MANI L####]`,
   `[TPL <File> R#]`). **A CCRS statement with no pin is an opinion; it goes in
   `12-unverified-register.md` as a `U-xx`, NOT into the code.**
3. Ground every code anchor against `03-code-anchor-atlas.md` and confirm it has not
   moved: `git diff <atlas commit> -- <file>`. If it moved, REGENERATE the atlas
   (`python3 scripts/ccrs-bible/build_atlas_part.py`) and re-pin BEFORE writing code.
4. Tests first, with the spec pin written as a comment in the test. Then implement.
   Then update Part 04 (status), Part 12 (if a `U-xx` closed), and regenerate Part 03
   **in the same PR**.
5. Run the pin checker before opening the PR:
   `python3 scripts/ccrs-bible/check_pins.py` — it must report `range_errors=0`.
6. **Test the tests.** Before opening the PR, prove your new tests can actually fail:
   `python3 scripts/ccrs-bible/mutate_check.py` — it must report `0 survived`. Add a
   mutation for each behaviour your slice introduces. A test that cannot fail is not a
   test (Part 05 D-10, D-11). Beware two false greens: a broken harness/flag that exits
   before any test runs, and an *equivalent mutant* whose arithmetic self-limits — in
   S-01 two "thorough" assertions could not fail until the fixture shape changed.

**Never guess, never assume. Never "fix" a CCRS format from memory of another state's
system. Never treat a `warning` as safe — several guide-listed hard errors are still
warnings in this codebase (Part 04 W1/W2/W4/W12/W15).** Do not test against production
CCRS; all unknowns are settled in PREproduction (`https://precannabisreporting.lcb.wa.gov`)
per Part 06. If the bible does not cover what you are about to do, STOP and add it to the
bible first — that is the whole point of the document.

Regenerate the reference volumes (never hand-edit Parts 02 or 03):

```bash
python3 scripts/ccrs-bible/build_spec_part.py    # needs the LCB sources (Part 13 §E)
python3 scripts/ccrs-bible/build_atlas_part.py   # reads this working tree
python3 scripts/ccrs-bible/check_pins.py         # every pin must resolve
python3 scripts/ccrs-bible/mutate_check.py      # your tests must be able to FAIL
```

The POS / back office MUST strictly adhere to the WA LCB **Cannabis Central Reporting
System (CCRS)** at all times. Compliance protects the owner's license. For ANY change
that touches inventory, sales, products, strains, areas, adjustments, transfers, tax,
manifests, or any file/data the LCB ingests, you MUST:

- **Ground against the authoritative spec — never guess a CCRS field, column, enum,
  format, or rule.** Verified sources (re-verify against the LIVE current versions):
  - CCRS Resources + current `.CSV` templates: https://lcb.wa.gov/ccrs/resources
  - **CCRS Data Model File Specifications Manual** (PDF) — field types, lengths,
    required flags, and **valid-value enums** (SaleType, StrainType,
    InventoryCategory/Type, AdjustmentReason, Boolean columns, etc.).
  - CCRS Upload User Guide (CIB / dated) and `docs/ccrs-data-model.md`,
    `docs/ccrs-templates/*.csv` (kept in sync with the live templates).
  - Manifests: https://lcb.wa.gov/ccrs/manifests
- **Every generated CCRS file MUST be upload-valid:**
  - The **3-row common header** (`SubmittedBy,<v>` / `SubmittedDate,<v>` /
    `NumberRecords,<v>`) with `NumberRecords` EXACTLY equal to the data-row count,
    then the exact template **column header row**, then data rows. Use `\r\n`.
  - **Exact template column names + order** (e.g. Sale uses `RetailSalesTax` /
    `CannabisExciseTax`; InventoryAdjustment includes its own `ExternalIdentifier`).
    There is ONE authoritative column spec: `src/lib/compliance/ccrs-batch-core.ts`
    `CCRS_COLUMNS`. Do not duplicate/diverge it.
  - **Valid enum values only** — validate SaleType, StrainType,
    InventoryCategory/InventoryType, AdjustmentReason, Booleans (`TRUE`/`FALSE`)
    against the Data Model Manual. Unknown values → keep the value but raise an
    **error-level sync warning** for the employee; never invent one.
  - **Text-length clamps** per the manual (e.g. Product.Name 75, Description 250).
  - **Pacific calendar dates** (`pacificDayKey`) formatted `MM/DD/YYYY` — never UTC.
  - **Stable, non-drifting external identifiers** reused consistently across files
    (`src/lib/compliance/ccrs-identifiers.ts`).
  - Respect the **order-of-operations** groups (Strain/Area/Product → Inventory →
    Adjustment/Transfer/Sale) and CCRS rules (e.g. no sale of quarantined inventory).
- **Add guardrails, not just fixes.** Prefer PURE, unit-tested normalize/validate
  layers that flag non-conformant data BEFORE it can be uploaded (CCRS only notifies
  failures by email, so catch them here).
- **Keep the spec docs current.** When the LCB updates a template/manual, update
  `docs/ccrs-data-model.md` + `docs/ccrs-templates/` and re-verify generators. Also
  re-download per `docs/ccrs-bible/13-sources.md` §E, compare md5s, regenerate Part 02,
  and re-verify EVERY pin whose line moved.
- The living audit + findings ledger is `docs/CCRS_COMPLIANCE_AUDIT.md`.
- The authoritative roadmap, gap matrix, PREprod test plan, and UNVERIFIED register are
  `docs/ccrs-bible/` (see the MANDATORY FIRST STEP above). The old
  `docs/CCRS_WEEKLY_UPLOAD_BIBLE.md` was superseded and deleted.

## 🔴 DOH MEDICAL CANNABIS COMPLIANCE — ALWAYS RESPECT (BINDING)

The medical program MUST strictly adhere to WA **DOH** (Medical Cannabis Registry / MCR)
and the medical provisions of LCB rules at all times. Compliance protects the owner's
license and the patient. For ANY change that touches medical patients, recognition
cards, authorization intake, tax exemptions (sales/excise), possession/purchase limits,
DOH-compliant products, or the medical audit trail, you MUST:

- **Ground against the authoritative sources — never guess a DOH rule, field, rate,
  limit, or date.** Verified sources (re-verify against the LIVE current versions):
  - DOH **Medical Cannabis Registry (MCR)** program page (replaced "Airlift" on
    2025-06-30). There is **NO public retailer API** — staff validate cards by logging
    into the MCR; our system stores the **validation result**, it never calls the MCR.
  - **RCW 69.51A** (esp. `.230` recognition-card unique patient identifier / dates),
    **RCW 69.50.375/.535**, **HB 1453** (DOH 608-050 FAQ), **DOH 608-048** (authorization-
    form validation checklist), **WAC 314-55-090** (recognition-card sales + the
    `(2)` excise-exempt recordkeeping, 5-yr retention; `(6)` exemption sunset
    **2029-06-30**), **WAC 246-70-040** (DOH-compliant product), **WAC 314-55-095**
    (purchase limits). The living reference is `docs/medical-doh-requirements.md`.
- **Never issue a card unless DOH 608-048 is fully satisfied.** All four form checks
  (complete/signed, tamper-resistant paper w/ security feature, identity verified,
  embossed RCW 69.51A.030 seal) MUST be verified server-side. If ANY cannot be
  verified → do NOT create a card. A UPID is required whenever the patient is marked
  in the MCR; effective ≤ expiration; never issue an already-expired card.
- **Two tax exemptions — never conflate them.** Sales tax (9.3%) exempt for a
  carded patient/DP buying ANY cannabis at a medically-endorsed store. Excise (37%)
  exempt ONLY when ALL THREE hold: endorsed retailer + valid **in-MCR** card + product
  is **DOH-compliant** (WAC 246-70-040). An expired/invalid card grants NO exemption.
- **Retain the WAC 314-55-090(2) record for every excise-exempt sale for 5 years**
  (date, UPID, card effective + expiration, product SKU, sales price). If we cannot
  produce it, excise is presumed owed. Keep the durable `medical_exempt_sales` ledger.
- **Enforce the 3× carded purchase limits** (WAC 314-55-095: 3 oz usable, 48 oz
  solid, 216 oz infused-liquid, 21 g concentrate) for carded patients.
- **Protect PHI.** Scanned authorization forms and patient data are sensitive: keep
  them in the PRIVATE `medical-forms` bucket (staff-only), never public; audit access.
- **Add guardrails, not just fixes** — PURE, unit-tested validate layers that BLOCK a
  non-compliant card/exemption before it can happen. Drafts-only for anything crawled.
- The living reference is `docs/medical-doh-requirements.md`; keep it current.
<!-- END:greenway-standing-rules -->
