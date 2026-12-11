# Can the back office push straight into Sage 50? (Auto-import research)

**Short answer:** Yes, it can be done, but not from the website alone. Sage 50 US (Peachtree lineage) has **no web or cloud API**. The only supported way to *write* data automatically is the **Sage 50 SDK** (`Sage.Peachtree.API`, a .NET Framework 4.8, 32-bit library installed with Sage 50). That library must run **on the Windows PC where Sage 50 is installed**. AccuPOS worked exactly this way: a small program installed next to Sage that posted the day's sales through the SDK. The closest match to the AccuPOS workflow is a small **"Greenway Sage Agent"** on your Sage PC. It fetches batches you approved in the back office and posts them into Sage with one click (or on a schedule).

## What the research found (sources: Sage developer docs, Apideck "Sage 50 API integration" guide, Sage community)

The facts:

- **No REST/web API for Sage 50 US desktop.** (Sage Intacct, Sage Accounting and Sage 50 UK/Canada are different products with different APIs.)
- **Write path = Sage 50 SDK.** It is free and ships in the GAC with Sage 50. It needs .NET 4.8 and an x86 (32-bit) build.
- **Application ID required.** You request it from Sage (sdk.50us@sage.com). Without it, the SDK connects only to the sample companies. If the agent is recompiled, Sage may need to re-authorize it.
- **Connection flow:** `PeachtreeSession.Begin(appId)` → `CompanyList` → `VerifyAccess` / `RequestAccess`. The status is *Pending* until a Sage user approves the app inside Sage. Then `Open(company)`.
- **Settings in your Sage company:**
  - *Maintain → Company Information / Options → Global → Sage Partners*: security level (Low/Medium/High).
  - *Maintain → Users → Set Up Security*: give the agent's user **SDK Data Access = Full**.
- **No fine-grained permissions:** an approved app can read and write everything. So the agent should only ever post what the back office approved.
- **Limits:**
  - One company is open at a time.
  - Posting fails with `CompanyLocked` while Sage runs a backup, year-end close or a single-user task.
  - Cash-basis companies can't create invoices or payments applied to invoices. Greenway posts **summary journal entries, receipts and payments**, which still works.
  - Some SDK-created transactions show a thinner audit trail.
- **ODBC** is read-only, so it is useful for pulling balances back but not for posting.
- **Sage 50 "cloud" (Azure-hosted)** allows only a short whitelist of third-party apps, so a custom agent needs the normal desktop install.
- **Cost:** the SDK is free. Sage partner programs (Silver/Gold) are optional and buy developer support.

## How the AccuPOS-style workflow would look for Greenway

1. **In the back office (Sage Bridge hub):** you review the day's or week's entries in the previews and press **"Approve for Sage"**. Each batch gets an ID (for example `SB-20260115-0900`) and is locked.
2. **On your Sage PC:** the Greenway Sage Agent, a small Windows tray app:
   - checks the back office every few minutes, or when you press "Post now", using a secure per-device token;
   - downloads approved batches;
   - opens your Sage company through the SDK;
   - posts the general journal entries, cash receipts (bank transfers, cash deposits, change-fund withdrawals) and vendor payments;
   - reports back "posted" or the exact Sage error for each line.
3. **Back in the hub:** batches show *Posted in Sage ✓* or an error with a plain-English fix (the existing Import Doctor rules). Nothing is ever posted twice, because the batch ID and reference numbers are checked first.

The design rule: **the website never talks to Sage directly; the agent pulls.** Nothing has to be opened on your network, and the posting still happens on the machine and the Sage user you control.

## What it would take (roadmap, not built yet; needs your OK)

| Step | Who | Notes |
|---|---|---|
| 1. Request a Sage 50 SDK application ID | Michael (email sdk.50us@sage.com) | Name: "Greenway Sage Agent". Free. |
| 2. Back-office "approved batch" API + device token | Dev | Small: reuses the existing export builders. |
| 3. Windows agent (.NET 4.8 x86 tray app + installer) | Dev, built and tested on a Windows PC with Sage 50 | Needs a Windows build machine. The sandbox here is Linux, so this part can't be compiled or tested here. |
| 4. First-run approval inside Sage | Michael | Approve the "Greenway Sage Agent" access request; set SDK Data Access = Full for its user. |
| 5. Pilot on a **copy** of the company | Both | Restore a backup as a test company, post a week, compare to CSV results. |

Risks:

- Sage version upgrades can require an agent rebuild.
- A posting error mid-batch must be handled; the agent posts one entry at a time and records each result.
- The PC must be on with Sage installed.

## Until then: the fastest manual workflow (available today)

1. Sage Bridge → **Exports**: preview, then download the CSV for each type.
2. In Sage: *File → Select Import/Export → (type) → choose your saved template → Import*. Save each template once with the exact field ticks from the walkthroughs in **SAGE-SETUP-GUIDE.md**; afterwards each import is about 4 clicks.
3. If Sage rejects a file, paste the error into **Import Doctor**.

A monthly routine is about 10 minutes.

## Status (A2–A4 built)

The agent described above now exists. The back office side is migration 0378, `/api/sage-agent/next` and `/report`, and hub tab 7b. The Windows side is `tools/sage-agent/` (see its README). The setup check (A4) compares the owner's own Sage exports with our files, under hub tab 2 using the "Sage sample export" upload types. The first real-SDK build and approval happen on the owner's Sage server.
