# Greenway Sage Agent: setup, test, and troubleshooting

This is a small Windows tray app that runs on the Sage 50 server you reach over Remote Desktop. Every minute it asks the back office whether you have approved a batch in **Sage Bridge → 7b · Sage agent**. When you have, it posts each entry into Sage 50 through Sage's own SDK and reports every entry back as posted or failed, with a "How to fix" note. It only makes outbound HTTPS calls, so no ports are opened on the server, and nothing ever posts unless you approved it.

## How it follows Sage's rules

| Sage SDK requirement | What the agent does |
|---|---|
| The SDK (`Sage.Peachtree.API.dll`) is 32-bit .NET Framework | Compiled `/platform:x86` against .NET Framework 4.x (`build.bat`) |
| Call `Sage.Peachtree.API.Resolver.AssemblyInitializer.Initialize()` before anything else | The first line of `Main` |
| Session flow `Begin(appId)` → `CompanyList()` → `VerifyAccess`/`RequestAccess` → `Open` → `Close` + `End` | `SageLink.Open` / `Dispose`. The session is released after every batch, so it never sits on a license |
| Real companies need the Application ID Sage issues (without one, only sample companies work) | Entered under Settings |
| Access is approved inside Sage per application, and is tied to this exact .exe | Approval steps are below. Rebuilding means approving once more |
| It must run as the interactive Windows user who approved it (not as a service or SYSTEM) | It's a tray app with an optional "Start when I sign in" (HKCU Run key) |
| Factory lists need `.Load()` after `.List()` | Used for the account and customer lookups |
| General Journal line amount: + is a debit, − is a credit | Same convention as our import files |
| Receive Money sales lines are positive credits | The back office flips our CSV signs. The agent checks Sage's computed total against ours **before** saving, so a surprise sales tax is never posted |

Member names were checked against a reflection dump of `Sage.Peachtree.API` 2026.0. The program also compiles cleanly as C# 5 / x86 against matching stubs. It could not be built against the real DLL outside your server, so the first build on your server is the true test.

## 1. One-time setup in Sage

1. Sign in to Sage 50 as an **administrator**.
2. Go to **Maintain → Users → Set Up Security**. For the Windows/Sage user who will run the agent, set **SDK Data Access = Full**.
3. Go to **Options → Global → Sage Partners** (the access-control level for third-party apps) and set it to **Medium**. Medium makes Sage ask you once. Low allows anything, and High blocks the agent.
4. Customers used by receipts must already exist. These are the sales customers in Mappings, plus `TRANSFER` for cash moves. Their **Sales Tax Code should be blank**, because our file carries the tax lines itself.

## 2. Build it (on the Sage server)

1. Copy the `tools/sage-agent` folder to the server, for example `C:\GreenwaySageAgent\`.
2. Double-click `build.bat`. It uses the C# compiler that ships with Windows .NET Framework 4.8, so you don't need Visual Studio. It references the SDK at `C:\Program Files (x86)\Sage\Peachtree\API\`.
3. The result is `dist\GreenwaySageAgent.exe`. If the build fails, copy the red error lines into the back office's Import Doctor.

## 3. Pair it and approve it

1. In the back office, open **Sage Bridge → 7b · Sage agent → Pair the agent**. Copy the code; it's shown only once.
2. Run `GreenwaySageAgent.exe`. A tray icon appears and Settings opens. Fill in:
   - the **pairing code**
   - the **Sage application ID** from Sage's SDK email
   - the **company name**. "List Sage companies" shows the exact names.

   Then click **Save**.
3. In the tray, choose **Check Sage access**. The first time, Sage reports *pending*. In Sage, do **File → Close Company**, reopen the company as an administrator, and click **Always Allow Access** for *Greenway Sage Agent*. Then click **Check Sage access** again until the balloon says **Sage access OK**.
4. Tick **Start when I sign in** in the tray menu. The agent only works while your Windows user is signed in to the server. A disconnected RDP session is fine, but signing out stops it.

## 4. First test (do this in order)

1. Make a backup in Sage first (**File → Back Up**).
2. In 7b, approve a small batch, such as **Daily sales General Journal** for a **single day**.
3. Within about a minute the batch shows `posted 1/1`. In Sage, open **Tasks → General Journal Entry → List** and find the entry for that date.
4. Compare it with the CSV link on the batch. The amounts and accounts should match line for line.
5. Then try one day of **Cash Receipts**, then the bank batches.
6. Never also import the same file by hand, or it posts twice.

## 5. When something fails

Each failed entry in 7b shows Sage's message and a **How to fix** note. Fix the cause, then click **Retry**. Entries that already posted are skipped (the server remembers them, and the agent keeps `posted.txt`).

| You see | Do this |
|---|---|
| *authorization pending / not granted* | File → Close Company in Sage, reopen as admin, choose **Always Allow**, then Check Sage access. This is needed after **every new agent build**. |
| *denied* / *InadequatePermission* | Security → SDK Data Access = Full; Sage Partners = Medium |
| *application ID* problem | Paste the exact ID from Sage's email into Settings |
| *account "X" was not found* | Fix the account in Mappings, or add it in Sage, then Retry |
| *customer "X" was not found* | Create the customer in Sage (for example `TRANSFER`) or fix Mappings |
| *Total mismatch* | Clear the customer's Sales Tax Code in Sage, then Retry |
| *Company locked / record in use / license* | Close that window or single-user task in Sage. The agent retries |
| *Cannot reach the back office* | Check the server's internet. The agent backs off and retries on its own |

The log is at `C:\ProgramData\GreenwaySageAgent\log.txt` (tray → Open log). The agent key is encrypted for your Windows user (DPAPI) and is never written to the log.
