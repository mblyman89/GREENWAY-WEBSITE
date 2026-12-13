# Books overhaul — plan & progress tracker

Branch `books-overhaul` (from main cfb441c). **Pushed, never merged** (owner: "No merging to git, but push and protect work"). Commit author Greenway Dev. No prod data changed. No migrations.

## 1. Principles (from the owner's words)
- "Clean and easy to read" → the first tab shows the **work**: numbers, the table, the one form.
- "Help should be secondary in separate tabs" → explanations, statute quotes and worked examples move to a **Help** tab (always last). **Moved, never deleted**: the wording is the owner's decision record.
- Blocked/missing items go to their own tab with a count pill and the `attention` cue.
- One tab primitive: **S27 `PageTabs`** (`src/components/admin/ui/PageTabs.tsx` + `resolveTab`). Its header says "two primitives, never a third", so no new tab component. Help bodies use `src/components/admin/books/HelpProse.tsx`.
- `?tab=` links (no client JS); filters survive a tab switch via `allow`.

## 2. Work list (✔ = done on branch and pushed)

### Fixes
- ✔ F-DRAFTS-500: approval-service reads the account via `gl_accounts!inner(code,name)`. (fa2b75c)
- ✔ Blocked purchases: legacy WA concentrate inventory types (Non-Solvent based / Hydrocarbon / CO2 / Ethanol / Food-grade solvent) map like "Concentrate for Inhalation". Test: all 178 real lots of the 5 manifests map, never to a non-cannabis account. (fa2b75c)
- ✔ Refusal one-line summary + free-sample deliveries listed apart. (6c735cc)
- ✔ F-NAV-OVERFLOW: the account block is now an initials menu. (6c735cc)
- ☐ Ledger: account picker default + paging.

### Tabbed pages
| Page | Tabs | State |
|---|---|---|
| drafts | Waiting · Draft refunds · Help | ✔ |
| purchases | Bills to fix · No bill due · Freight-in · Help | ✔ |
| trial-balance | Trial balance · Help | ☐ |
| financial-statements | Statements · Help | ☐ |
| bank | Match · Charges · Deposits · Help | ☐ |
| accounts | Accounts · Help | ☐ |
| journal | Write entry · Help | ☐ |
| periods | Months · Reverse | ☐ |
| cash-moves | Drawer floats · ATM loads | ☐ |
| unbooked-sales | Refused · Flagged | ☐ |
| others / payroll | Work · Help | later |

## 3. Owner decisions needed (documented, NOT changed)
1. **Post or fix the 46 till-close drafts.** Look first at Reg 2 11-01 −$1,853.00, Reg 1 11-15 −$1,290.00, Reg 2 11-15 −$579.80.
2. **After deploy, press Retry bill** on 4 deliveries: Sungrown 12075358321394116, Bellevue 01M624SC4JCCB917, Free Rain 15525378051200700, Grow Op WA413287.TRCHWA.
3. **Book the bank feed** (140 lines on …6048).
4. **Seal deposit bags** (16 stuck at counted).
5. **Opening balance sheet at 2026-11-01** (Conversion page).
6. **Reconcile 25 closed drawers.**

## 4. Protection log
| Commit | What |
|---|---|
| 7ba354c | before-shots (62 pages) + DB findings |
| d0b1e15 | ledger shot, headings |
| fa2b75c | drafts fix + concentrate mapping + tests |
| 6c735cc | drafts/purchases tabs, refusal summary, nav menu |

## 5. Incident note
22:45 PT: the sandbox workspace was reset (repo .git, node_modules, local tools and audit files vanished). Nothing was lost, because everything was already pushed. I re-cloned branch `books-overhaul` at 6c735cc and recreated FINDINGS.md / PLAN.md. While freeing disk I mistakenly deleted the repo's `docs/` folder and restored it at once with `git checkout -- docs` (tree verified clean). Lesson: push after every step, which is now the routine.
