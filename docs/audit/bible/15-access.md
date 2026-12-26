# Audit chapter 15: Logins, roles and doors

> **Read live:** 12/24 and 12/25/2026 (UTC), code at `d618d52` (same product code as main `89e3eb5`).
> **Evidence names** such as `s3_tie1` are queries in [`evidence/queries.md`](evidence/queries.md).
> **Fix cards are generated.** Edit `findings.json`, then run `node scripts/audit-bible/findings.cjs`.

## 1. What this chapter covers

Who can sign in, what each role can open, and which web addresses answer without a login. The database's own locks are in chapter 16.

Lists of every page, action and route with its guard: [`atlas/pass-01.md`](atlas/pass-01.md) to `pass-10.md`. Search for `**none**` to see every entry point without a guard of its own.

## 2. How it works, with anchors

```
browser ── Supabase login ──► src/lib/auth/session.ts#getStaffSession ──► staff_profiles row (role, active)
                                   │
                                   ├─ requirePermission("x.y") ──► src/lib/auth/roles.ts  (one matrix, role → permissions)
                                   └─ requireBooksAccess()     ──► src/lib/accounting/books-access  (owner only)

iPad  ── device key + employee PIN ──► /api/pos/*  (pin-throttle-store.ts limits guesses)
cron  ── Bearer CRON_SECRET, OR an owner/admin session ──► /api/cron/*
public ─ no login ──► /api/orders, loyalty-signup, unsubscribe, estimator, announcer/pair, vitals, clicks
```

- **Books** use a second, stricter door. `books.view` and `financials.view` belong to `owner` only in roles.ts.
- **Server code** talks to the database with the service key, which skips row security. So the guard at the top of each page, action and route is the real lock for the app. Row security is the lock for anyone who bypasses the app.

## 3. What was checked

| Check | Result | Evidence | Verdict |
|---|---|---|---|
| Every admin page, action and route has a guard | 3 without their own: set-password, content/carousel, settings/payees. All three are by design | atlas, scan.cjs | Pass |
| Books screens are owner only | 71 screens call requireBooksAccess | atlas | Pass |
| Older financial reports are owner only | Cost of goods, net income and the AI briefing: owner only since 12/25. Benchmarks, forecast and AI cost: owner only by his decision of 12/25. The tax pages stay on reports.view on purpose (D183) | roles.ts, access-2.test.ts | **Fixed** GW-083 |
| Cron routes need the secret | Secret, or an owner or admin login, 24 of 24 | code, access-2.test.ts | Fixed GW-084 |
| Public forms are limited | No limiter in code | code search | **Finding** GW-085 |
| Active staff logins are expected people | 2 owners, 1 admin, 3 managers, 1 content editor, 1 inactive readonly; 8 logins, 0 without a profile | `s2_staff` | Pass |
| Sign-in links stay on our site | All crafted forms go to the default page | same-site-path-core.ts | Fixed GW-124 |
| Integration keys are encrypted | One stored key was not; fixed in code 12/25, press Save once | live, first letters only | **Finding** GW-125 |
| Changes leave a trail | 104,898 audit rows; 32,063 have no person because the system made them | `s2_hist` | Partly |

## 4. What is right (do not break it)

- One permission matrix, in one file. No page invents its own rule.
- `requireBooksAccess` on all 71 books screens, and `gl_*` functions check for the owner again inside the database (migration 0392).
- PIN entry is limited per device and per person.
- Secrets are compared in constant time on the POS routes. Cron does the same since 12/25 (GW-084).

## 5. Findings and fix cards

<!-- FINDINGS:START (generated from findings.json by scripts/audit-bible/findings.cjs) -->

### 🟠 GW-083: Managers and read-only logins can open financial reports the owner reserved for himself

**Status:** FIXED: cost, income, benchmarks, forecast and AI cost are owner only

**Anchors**

- `src/lib/auth/roles.ts:72` · `reports.view`
- `src/app/admin/reports/benchmarks/page.tsx`
- `src/app/admin/reports/cogs/actions.ts`
- `src/app/admin/reports/actions.ts`

**What happens.** The books screens are owner-only and correct (71 screens call requireBooksAccess). The older reports under /admin/reports use the permission `reports.view`, which owner, admin, manager and readonly all hold. Those pages include cost of goods, net income, taxes owed, benchmarks and AI cost.

**Why it matters.** The owner decided on 2026-08-17 that financials are owner-only and that an admin may only pay vendors and employees. Two doors to the same numbers have different locks.

**Proof.** Read in roles.ts and in every page guard under src/app/admin/reports on 12/25. Live staff: 2 owners, 1 admin, 3 managers, 1 content editor, 1 inactive readonly.

**What a fix touches.** Managers may be using sales reports daily. Do not move those.

**Fix**

1. Done 12/25: cost of goods (page, actions and CSV export), net income and the AI briefing need financials.view, which only an owner holds. The tabs are hidden from everyone else.
2. Left open on purpose: taxes owed, sales tax and excise stay on reports.view because the owner decided that earlier (D183).
3. Done 12/25, owner decision: benchmarks (page and export), forecast (page and AI outlook) and AI cost are owner only. Tabs, menu row and links are hidden from everyone else.

**Tests that must fail before the fix**

- A manager session gets a refusal on each financial page, action and export route.
- Sales-floor reports still open for managers.

---

### 🟠 GW-084: Any staff login can start the scheduled jobs

**Status:** FIXED 12/25

**Anchors**

- `src/app/api/cron/coa-trust-all/route.ts:27` · `authorize`
- `src/app/api/cron/ach-notice-mail/route.ts:40` · `authorize`
- `src/app/api/cron/ach-funding-8am/route.ts:51` · `authorize`

**What happens.** Each of the 24 cron routes accepts either the cron secret or ANY active staff session. The second path was meant for a manual 'run now'. It does not check the role. POST does the same as GET.

**Why it matters.** A budtender's or content editor's login can start jobs that send bank notices, sync the ATM, trust lab results or resend CCRS mail. Most are safe to repeat, but the audit trail would say 'cron'.

**Proof.** Read in all 24 routes 12/25: same `authorize` copied 24 times. Secret comparison is a plain `===`; `constantTimeEqual` already exists in the project.

**Fix**

1. Done 12/25: all 24 job routes take the secret, or an owner or admin login. A manager or budtender login is refused.
2. Done 12/25: a job started by hand writes an audit row with the person who started it.
3. Done 12/25: the secret is compared in constant time.

**Tests that must fail before the fix**

- Each cron route returns 403 for a manager session and 200 for the secret.
- A repo test fails when a cron route does not import the shared function.

---

### 🟠 GW-085: Public forms have no speed limit in the code

**Status:** OPEN

**Anchors**

- `src/app/api/orders/route.ts`
- `src/app/api/loyalty-signup/route.ts`
- `src/app/api/unsubscribe`
- `src/app/api/announcer`
- `src/app/api/estimator/route.ts`
- `src/app/api/vitals`
- `src/app/api/clicks`
- `src/lib/security/pin-throttle-store.ts`

**What happens.** Anyone on the internet can post to these routes as fast as they like. PIN entry has a proper throttle; these do not.

**Why it matters.** Fake orders would hold real stock and fill the order screen. Sign-ups would fill the loyalty list. Each request costs money at Vercel and Supabase.

**Proof.** Searched src/app/api and src/lib for a limiter 12/25: only the PIN pad and the printer heartbeat have one. UNVERIFIED: whether Vercel Firewall rules are set in the dashboard; the audit had no login there.

**Fix**

1. Check Vercel Firewall first. A rule there may be enough and costs no code.
2. Otherwise reuse the pin-throttle-store pattern with a scope per IP and route.
3. Limit orders tightly (for example 5 in 10 minutes per phone and IP), counters loosely.

**Tests that must fail before the fix**

- The sixth order from one IP in the window gets 429 and creates no order.

**Owner does.** Look in Vercel, Firewall, for a rate limit rule and tell me what is there.

---

### 🟠 GW-135: The store site cannot take the newest Next.js security release until the register menu download is changed

**Status:** OPEN

**Anchors**

- `src/app/api/pos/menu/route.ts:128` · `gzipSync`
- `tests/compliance/r74-s43-pos-menu-transport.test.ts:19` · `D264`

**What happens.** Next.js 16.4.5 fixes seven moderate problems, but from that version it removes the compression the register menu download adds itself. The iPads would then fall back to their old saved menu. A test holds the store site at 16.4.3 on purpose.

**Why it matters.** Most of the seven are about cached pages being shown to the wrong visitor, and the store site does use that cache. An old menu on the iPads means wrong prices and stock.

**Proof.** npm audit 12/25; the D264 test failed on PR #2055 when 16.4.6 was tried. No screen runs on the edge runtime, so that one of the seven does not apply.

**Fix**

1. Send the register menu in pieces that fit without its own compression, prove it on one iPad, then take the newest 16.4 release.

**Tests that must fail before the fix**

- The register downloads the full menu on the new version; the D264 test passes because the route no longer compresses its own body.

---

### 🟡 GW-125: The Leafly webhook key is stored without encryption

**Status:** FIXED 12/25 (owner: press Save once on Integrations)

**Anchors**

- `src/lib/integrations/integration-credentials-store.ts:45` · `SECRET_COLUMNS`

**What happens.** The other integration keys are encrypted in the database. `leafly_hmac_key` was added later (migration 0225) and was never added to the list of secret columns.

**Why it matters.** That key proves an online order really came from Leafly. Anyone who can read the row could forge orders. An admin login can read the row.

**Proof.** Read live 12/25, first letters only: the menu key begins with the encryption mark, the webhook key does not. The list in code has five columns and leaves this one out.

**Fix**

1. Done: `leafly_hmac_key` and `leafly_order_integration_key` are in `SECRET_COLUMNS`. Reading accepts both forms.
2. Save the integrations page once so the stored value is encrypted.
3. Add a test that every key column in the row type is either in the list or named as not secret.

**Tests that must fail before the fix**

- Saving a webhook key writes a value that begins with `encv1:`.
- Webhook checking still accepts a correctly signed order.

**Owner does.** After the fix: Integrations, press Save once.

---

### 🔵 GW-086: A deactivated owner email could become owner again by itself

**Status:** FIXED 12/25

**Anchors**

- `src/lib/auth/session.ts:170` · `staff.first_owner_created`

**What happens.** On every page load, if the signed-in email is on the bootstrap list and its profile is missing, inactive or not owner, the session code sets it to active owner. A deliberate deactivation of that person can be undone by their next sign-in.

**Why it matters.** It matters only if a bootstrap email account is lost or stolen.

**Proof.** Read in code 12/25. Not tried live.

**Fix**

1. Done 12/25: the first-owner setup runs only when the staff table was read and has no active owner at all.
2. Done 12/25: it writes an audit row when it happens.

**Tests that must fail before the fix**

- Deactivated bootstrap profile signs in: stays deactivated.
- Empty staff table: bootstrap still works.

---

### 🔵 GW-124: A crafted sign-in link can send a person to another website

**Status:** FIXED 12/25

**Anchors**

- `src/lib/security/same-site-path-core.ts:8` · `sameSitePath`
- `src/app/auth/callback/route.ts:21` · `sameSitePath`
- `src/app/api/admin/preview/disable/route.ts:7` · `sameSitePath`
- `src/app/api/admin/preview/enable/route.ts:11` · `sameSitePath`

**What happens.** After sign-in the system goes to the address in `next`. The check refuses addresses that begin with two slashes, but browsers treat slash-backslash and slash-tab-slash the same way, and those get through.

**Why it matters.** Someone could send staff a real-looking link that ends on a copy of the login page.

**Proof.** Run in Node 12/25: `new URL('/\\evil.example', site)` gives `https://evil.example/`, and the check passes it. The redirect only happens after a valid code or token, or from the preview switch, so the risk is small. Not tried on the live site.

**Fix**

1. Done 12/25: one shared check (same-site-path-core.ts) builds the address against our own site and refuses anything that leaves it. All three routes use it.

**Tests that must fail before the fix**

- `/\\evil.example`, `/\t/evil.example` and `//evil.example` all return the default page.
- `/admin/books` still works.

<!-- FINDINGS:END -->

## 6. Not checked, or only partly

- **Vercel Firewall settings:** not visible from here (GW-085).
- **Supabase sign-up switch and password rules:** not visible from the database (GW-087).
- **Each owner-only page opened with a manager login in a real browser:** not done. The guards were read, not clicked. Add this as a test when GW-083 is fixed.
- **Passkey and password-reset flows:** guards read; not exercised.

## 7. What SHOULD never happen

- A manager, admin or read-only login sees profit, taxes, pay or draws.
- A role changes to owner without an owner doing it.
- A cron job is started by a person and logged as if the schedule did it.
- A new page or route ships without a guard. `scan.cjs` prints these; run it before each release.
