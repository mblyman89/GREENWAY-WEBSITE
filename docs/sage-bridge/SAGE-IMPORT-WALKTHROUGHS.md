# Sage 50 Quantum: step-by-step import walkthroughs

These steps are for Greenway. Every file the back office makes for Sage is covered here, along with every file Sage gives back to the back office. Do the **one-time template setup** once per file type; after that, each import takes about four clicks. All of it lives in **Accounting → Sage Bridge**.

> **Always first:** File → Back Up in Sage before any import. If an import goes wrong, File → Restore gets you back in two minutes. Never import into a company you haven't backed up today.

## Part A: Files you download FROM Sage and upload to the back office

The back office uses these to learn your real Sage setup, so its files match your Sage company exactly.

| File | In Sage | Upload in the hub |
|---|---|---|
| **Chart of accounts (CHART.CSV)** | File → Select Import/Export → General Ledger → **Chart of Accounts List** → Export. On the **Fields** tab tick *Show* for Account ID, Account Description, Account Type and Inactive. On the **Options** tab tick *Include Headings*, choose a file name such as `C:\Sage\CHART.CSV`, then Save the template as "GW Chart" and click Export. | Tab **2 · From Sage → Upload CHART.CSV** (loads the account picker everywhere) |
| **Trial balance** | Reports & Forms → General Ledger → **General Ledger Trial Balance** → set the date → Excel or CSV (the Excel/CSV button on the report toolbar). | **From Sage → Upload reports** → "Trial balance export" (debits and credits are tied out) |
| **Aged payables** | Reports & Forms → Accounts Payable → **Aged Payables** → Excel/CSV. | **From Sage → Upload reports** → "Aged Payables" |
| **Vendor list** (to copy Sage Vendor IDs) | Reports & Forms → Accounts Payable → **Vendor List** → Excel/CSV. | Read the IDs off it and type them in **Setup → Vendors**. The ID must match exactly, including the `01-` or `03-` prefix. |
| **Employee list** | Reports & Forms → Payroll → **Employee List** → Excel/CSV. | Type each Employee ID in **Setup → Employees** |
| **GL export** (optional, for history questions) | File → Select Import/Export → General Ledger → General Journal → Export. | **From Sage → Upload reports** → "Sage GL export" |

A `.ptb` backup cannot be read outside Sage, so always export a report instead.

## Part B: One-time Sage setup that makes imports succeed

Do these in order, on a backup copy first:

1. **Accounts exist.** Every account the files use must be in Maintain → Chart of Accounts: the sales, COGS and inventory trio per category; cash on hand (10000-GRNWY); each checking account; AP (30000); sales tax payable; excise payable; and every expense account you code bank lines to. Upload CHART.CSV again after adding accounts, and the Import Doctor will flag anything missing.
2. **Customers exist** (Maintain → Customers/Prospects):
   - `01-FLOWER`, `01-PREROLL`… (sales, one per category) and `07-FLOWER`… (COGS).
   - **TRANSFER**, used for cash moves. Create it once: Customer ID `TRANSFER`, Name "Bank transfers & cash moves", no tax code, Terms "C.O.D.".
3. **Vendors exist** (Maintain → Vendors) with IDs that exactly match what you typed in Setup.
4. **Sales tax:** Maintain → Sales Taxes → Set Up Sales Taxes:
   - Agencies WA_LCB01, WA_DOR01 and WA_DOR02.
   - A **Sales Tax Code ≤ 8 characters** that groups them.
   - Type that code in Hub → **Mappings → Sage export settings**.
5. **Accounting periods are open.** Maintain → Company Information shows the fiscal years. Sage only accepts dates in the current or next fiscal year and **rejects dates in a closed period**. Use Tasks → System → Change Accounting Period to move forward when needed.
6. **Payment methods:** Maintain → Default Information → Customers → Payment Methods. Make sure **Cash** and **Transfer** exist; add *Transfer* if it's missing. On the vendor side, add **Electronic**.
7. **Employees + activity item (time tickets):**
   - Maintain → Employees/Sales Reps: IDs match Setup.
   - Maintain → Inventory Items: one item of class **Activity**, for example `HOURS`. Put its ID in Setup → Time tickets.

## Part C: Importing each file (back office → Sage)

The general recipe for every type: **File → Select Import/Export → pick the program → click the template → Import**. The first time, you build the template:

1. Select the program row (for example *Accounts Receivable → Cash Receipts Journal*) and click **Import**.
2. **Fields tab:** click *Show* for **exactly** the columns listed below, **in the same order**. Unticked fields are skipped. To reorder, drag the rows or use the *Move* buttons so they match.
3. **Options tab:**
   - Tick **First Row Contains Headings**.
   - Set *Import/Export File* to the downloaded file.
   - Leave *Warn if Record Exists* ticked.
4. Click **Save** and name the template, for example "GW Receipts". Next time, click the saved template, point it at the new file and press **OK**.
5. After the import, check the matching journal (for example Reports → Accounts Receivable → Cash Receipts Journal) for the dates you imported.

### C1. Cash Receipts: daily sales + COGS (hub tab 6 · Sales & purchases → "Cash Receipts")
- **Program:** Accounts Receivable → **Cash Receipts Journal**.
- **Show, in order:** Customer ID, Reference, Date, Payment Method, Cash Account, Sales Tax ID, Number of Distributions, Quantity, Description, G/L Account, Unit Price, Tax Type, Amount.
- **Needs:** the 01-/07- customers, the trio accounts, cash on hand, and the Sales Tax Code (≤8).
- **Order:** import Purchases before Receipts so inventory has costs.

### C2. Cash Receipts: bank cash moves (hub tab 7 · Bank & time downloads → "Download Cash Receipts")
Covers cash deposits from the registers, **transfers between your three checking accounts** and **change-fund withdrawals** (small bills and coins).

- **Program:** Accounts Receivable → **Cash Receipts Journal**. Use **the same template as C1** (identical columns).
- **What each row means:**
  - *Cash Account* is the account that receives the money (debit).
  - The single distribution's *G/L Account* is where it came from (credit).
- **The three kinds:**
  - **Deposit:** Cash Account = the bank, G/L = cash on hand.
  - **Transfer:** Cash Account = the receiving bank, G/L = the sending bank.
  - **Change:** Cash Account = cash on hand, G/L = the bank.
- **Needs:** the customer **TRANSFER** (or whatever ID you type before downloading), payment methods **Cash** and **Transfer**, and every bank mapped in Setup.
- **Why no double count:** the transfer shows up in both banks' feeds. Only the "money in" half is exported, and the "money out" half is marked sent with it.
- **Reconciling:** in Account Reconciliation each receipt appears on the receiving account. The sending side shows as a credit on its account register via the distribution.

### C3. Purchases: vendor invoices (Sales & purchases → "Purchases")
- **Program:** Accounts Payable → **Purchases Journal**.
- **Show, in order:** Vendor ID, Invoice/CM #, Date, Date Due, Accounts Payable Account, Number of Distributions, Quantity, Description, G/L Account, Unit Price, Amount.
- **Needs:** vendors with matching IDs and AP account 30000.
- **Duplicates:** Sage rejects a duplicate Invoice # for the same vendor (it's already imported, so skip it).

### C4. Payments: vendor payments (Sales & purchases → "Payments", and bank lines → "Download Payments")
- **Program:** Accounts Payable → **Payments Journal** (Cash Disbursements).
- **Show, in order:** Vendor ID, Check Number, Date, Memo, Cash Account, Total Paid on Invoice(s), Detailed Payments, Number of Distributions, Invoice Paid, Discount Amount, Description, G/L Account, Amount, Payment Method.
- **Needs:** the vendors, the bank cash accounts and the payment method **Electronic**.
- The Check Number holds the batch ID (for example `SB-20261210-1530`), so you can find every line from one export.

### C5. General Journal: bank lines without a vendor, inventory adjustments, daily summary
- **Program:** General Ledger → **General Journal**.
- **Show, in order:** Date, Reference, Number of Distributions, G/L Account, Description, Amount, Recur Number, Recur Frequency.
- Each entry has two (or more) rows sharing Date + Reference. Debits are positive and credits negative, and **each entry sums to zero**. Otherwise Sage says "out of balance".

### C6. Vendor list (Sales & purchases → "Vendor list")
- **Program:** Accounts Payable → **Vendor List**.
- **Show, in order:** Vendor ID, Vendor Name, Contact, Address-Line One, Address-Line Two, City, State, Zip, Telephone 1, Vendor E-mail, Vendor Web Site.
- Import it **before** Purchases and Payments. An existing vendor triggers "record exists". Choose *Skip* to leave it unchanged.

### C7. Time tickets (Bank & time downloads → "Download time tickets")
- **Program:** Time/Expense → **Time Tickets**.
- **Show, in order:** Employee/Vendor, Recorded by ID, Ticket Number, Ticket Date, Has been used in Sales/Invoicing, Activity Item ID, Customer/Job/Adm, Pay Level, Has been used in Payroll, Manual/Timed Option, Duration, Billing Type, Billing Status.
- **Needs:** employee IDs that match Setup, and the Activity item (class *Activity*).
- **Then:** Tasks → Payroll Entry (or Select for Payroll Entry) pulls the hours in.

## Part D: When an import fails
Copy Sage's exact message and paste it into **8 · Import doctor + ask**. Most failures are one of these:
- a missing account, customer or vendor ID;
- a date in a closed period;
- an out-of-balance entry;
- a duplicate reference;
- a tax code longer than 8 characters;
- template columns in the wrong order.

Fix the cause, restore the backup if a partial import happened, and import again. Files marked sent can be re-downloaded from the "test, not marked" links only before they are marked. After that, the batch ID shows what was sent.

## Part E: Automatic posting
See SAGE-AUTO-IMPORT-RESEARCH.md. Sage 50 has no web API. An AccuPOS-style one-button flow needs a small Windows agent on the Sage PC, using the Sage SDK. It is planned, not built.
