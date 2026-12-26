# Audit chapter 25: Scheduled jobs, backups and running the system

> **Read live:** 12/24 and 12/25/2026 (UTC), code at `d618d52` (same product code as main `89e3eb5`).
> **Evidence names** such as `s3_tie1` are queries in [`evidence/queries.md`](evidence/queries.md).
> **Fix cards are generated.** Edit `findings.json`, then run `node scripts/audit-bible/findings.cjs`.

## 1. What this chapter covers

The 24 scheduled jobs, how we learn when one stops, backups, and what the automatic checkers can and cannot see.

## 2. How it works, with anchors

Schedules live in `vercel.json` and are in **UTC**. Pacific is 8 hours earlier in winter and 7 in summer, so a daily job moves by an hour on the clock twice a year. Every job is `/api/cron/<name>` and its code is `src/app/api/cron/<name>/route.ts`.

| Job | Schedule (UTC) | Pacific, winter |
|---|---|---|
| `lookup-jobs` | every minute | same |
| `leafly-ack-sweep` | every 2 minutes | same |
| `cutover-watch` | every 5 minutes, from :02 | same |
| `exception-retry` | every 5 minutes, from :03 | same |
| `ccrs-mail` | every 5 minutes, from :04 | same |
| `content-schedule` | every 5 minutes | same |
| `coa-trust-all` | every 5 minutes, from :01 | same |
| `media-describe` | every 10 minutes, from :08 | same |
| `db-vitals` | every 10 minutes, from :09 | same |
| `leafly-menu-sync` | every 15 minutes | same |
| `shop-duty-nag` | every 15 minutes, from :06 | same |
| `inbound-reconcile` | every 15 minutes, from :07 | same |
| `ach-notice-mail` | hourly at :50 | same |
| `merch-stock` | every 6 hours at :40 | 4:40 and 10:40, am and pm |
| `expired-quarantine` | 11:20 | 3:20 am |
| `ofac-screening` | 13:30 | 5:30 am |
| `atm-sync` | 14:00 | 6:00 am |
| `ach-bank-watch` | 14:15 | 6:15 am |
| `platform-health` | 14:25 | 6:25 am |
| `ach-approvals-reminder` | 15:00 | 7:00 am |
| `ach-funding-8am` | 15:00 and 16:00 | 7:00 and 8:00 am |
| `compliance-reminders` | 16:00 | 8:00 am |
| `regulatory-watch` | 17:00 | 9:00 am |
| `ach-deadline-1pm` | 20:00 and 21:00 | noon and 1:00 pm |

The two ACH jobs run twice so that one of the runs lands on the right Pacific hour all year.

## 3. What was checked

| Check | Result | Evidence | Verdict |
|---|---|---|---|
| Every job in `vercel.json` has a route | 24 of 24 | code | Pass |
| Every job has a time limit | 24 of 24 | code | Pass |
| Every job checks a secret | 24 of 24. An owner or admin login also works, and is logged | code | Fixed GW-084 |
| We are told when a job stops | Yes, in the daily health email and on Platform health | code, test | OK (GW-116 fixed) |
| A backup has been restored | Never | none | **Finding** GW-055 |
| Code uses real tables, columns and functions | 20,578 names and 127 functions checked against the live database; 3 problems | `columns.cjs`, `rpcs.cjs` | **Finding** GW-121 (GW-080 and GW-112 fixed) |
| Failed reads are shown | A few display screens still hide them | code | **Finding** GW-060 |

## 4. What is right (do not break it)

- Jobs start on different minutes on purpose, so they do not all hit the database together. Keep the offsets.
- `exception-retry` already retries failed sale postings every 5 minutes. Extend it; do not add a second retry job.
- The name checkers found three real bugs that tests missed. Run them before every release.

### Run these before each release

```
node scripts/audit-bible/findings.cjs --check
npx tsc --noEmit
npx tsx scripts/compliance/run-pure-selftests.ts
node_modules/.bin/vitest run
```

`scan.cjs`, `atlas.cjs`, `columns.cjs` and `rpcs.cjs` need a local copy of the database schema. Each file's header says how.

## 5. Findings and fix cards

<!-- FINDINGS:START (generated from findings.json by scripts/audit-bible/findings.cjs) -->

### 🟠 GW-055: No backup has ever been restored to prove it works

**Status:** OPEN

**Anchors**

- `docs/audit`

**What happens.** Backups exist at Supabase but have not been tested.

**Why it matters.** WAC 314-55-087 asks for five years of records.

**Proof.** Carried from the strategy report.

**Fix**

1. Restore one backup to a separate project, count the rows of 10 tables, note the time it took.

**Owner does.** Decide a quiet morning in January for the test.

---

### 🟠 GW-116: Nobody is told when a scheduled job stops running

**Status:** FIXED: late and failing jobs are named in the daily email

**Anchors**

- `src/app/api/cron/platform-health/route.ts`
- `src/lib/platform/platform-health-store.ts`
- `src/lib/platform/job-watch-core.ts:65` · `lateJobs`
- `src/lib/platform/job-watch-store.ts:32` · `watchJob`
- `supabase/migrations/0402_job_last_runs.sql`

**What happens.** 24 jobs run daily or more often. None writes 'I ran'. The health email does not list them, and if the health job itself stops, no email looks like good news.

**Why it matters.** ATM sync, CCRS mail, expired stock and bank notices could stop for weeks.

**Proof.** Read all 24 routes 12/24. All have a schedule and a time limit.

**Fix**

1. Done: every job records when it last finished and when it last worked.
2. Done: the daily health email and the Platform health page name a job that is late or keeps failing. The limits come from the schedule itself.
3. Done: the reminders job checks the health job, so the health email stopping is noticed too.
4. Optional: an outside monitor. If every scheduled job stopped at once, nothing inside the site could say so.

**Tests that must fail before the fix**

- A job silent for longer than its limit is named.
- Every job in the schedule is recorded.

**Owner does.** Optional: sign up for a free outside monitor.

---

### 🟡 GW-060: A few display screens can still hide a failed read

**Status:** OPEN

**Anchors**

- `src/lib/reports`

**What happens.** They show 0 or an empty list when the database read failed.

**Why it matters.** A zero looks like a fact.

**Proof.** Carried from the strategy report. Tax pages: see GW-106.

**Fix**

1. Use the project's Loaded pattern: 'could not read' is not zero.

---

### 🟡 GW-121: Crypto prices are never saved

**Status:** OPEN

**Anchors**

- `src/lib/crypto/crypto-store.ts:589` · `price_asof`

**What happens.** The update writes a column that crypto_balances does not have. The error is skipped, so the dollar value is not saved either.

**Why it matters.** The crypto page shows no or old values. Not part of the store's books.

**Proof.** Column exists only on crypto_transactions, checked live 12/25.

**Fix**

1. Add the column by migration, or stop writing it.
2. Do not skip the error.

**Tests that must fail before the fix**

- A price refresh changes usd_value_cents.

---

### 🔵 GW-122: Some database calls cannot be checked by the scripts

**Status:** OPEN

**Anchors**

- `scripts/audit-bible/columns.cjs`
- `scripts/audit-bible/rpcs.cjs`

**What happens.** Where a table or column name is built while the program runs, the checker cannot read it.

**Why it matters.** GW-080, GW-112 and GW-121 were all wrong column names. More could hide in these places.

**Proof.** Checked: 20,578 names and 127 functions, none missing except the three findings. Not checked: about 86 selects, 437 writes, 40 tables and 27 functions.

**Fix**

1. Work through the list the scripts print.
2. Run both scripts in the test suite, so a wrong name fails the build.

**Tests that must fail before the fix**

- A made-up column name in a select fails the test.

<!-- FINDINGS:END -->

## 6. Not checked, or only partly

- **UNVERIFIED: Vercel's own run history.** The logs were not available. Jobs were judged by their code and by the data they leave.
- **UNVERIFIED: names built while the program runs.** About 86 selects, 437 writes, 40 tables and 27 functions (GW-122).
- **UNVERIFIED: a full production build** and a real-browser pass of each screen. This audit changed no product code.
- **UNVERIFIED: a restore.** See GW-055.

## 7. What SHOULD never happen

- A job stops and nobody is told.
- A database file reaches production without the owner knowing (GW-066).
- A backup is trusted without a test restore.
- A release ships with a checker error unread.
