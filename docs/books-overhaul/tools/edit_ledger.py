p = "src/app/admin/books/ledger/page.tsx"
s = open(p).read()
def rep(a, b, n=1):
    global s
    assert s.count(a) == n, (a[:60], s.count(a))
    s = s.replace(a, b)

rep('import { LedgerExplainer, LedgerFindings } from "./LedgerExplainer";',
    'import { LedgerExplainer, LedgerFindings } from "./LedgerExplainer";\nimport { PageTabs } from "@/components/admin/ui/PageTabs";\nimport { resolveTab, type TabSpec } from "@/lib/admin/page-tabs-core";\nimport { groupAccountsByType } from "@/lib/accounting/books-view-core";\n\n/** books-overhaul: rows per page. One account for 13 days was 89,217px tall. */\nconst PAGE_SIZE = 250;')
rep('''    to?: string;
  }>;''', '''    to?: string;
    tab?: string;
    page?: string;
  }>;''')
rep('''  const to = sp.to || "2026-12-31";
''', '''  const to = sp.to || "2026-12-31";
  // books-overhaul: no account chosen = show the picker, do NOT load every line
  // (the all-accounts view crashed Chrome at 3.3GB). "all" is still allowed, paged.
  const showAll = account === "all";
  const picking = account === "";
  const tabs: TabSpec[] = [
    { key: "ledger", label: picking ? "Pick an account" : "Ledger" },
    { key: "help", label: "Help" },
  ];
  const tab = resolveTab(tabs, { tab: sp.tab }, "ledger");
  const page = Math.max(1, Math.floor(Number(sp.page) || 1));
''')
rep('''  const [result, accountsResult] = rangeCheck.ok
    ? await Promise.all([
        getGeneralLedgerToDate(entity, account || null, to),
        listAccounts(entity, true),
      ])
    : [null, null];''', '''  const [result, accountsResult] = rangeCheck.ok && tab === "ledger"
    ? await Promise.all([
        picking ? Promise.resolve(null) : getGeneralLedgerToDate(entity, showAll ? null : account, to),
        listAccounts(entity, true),
      ])
    : [null, null];''')
rep('''  const rowCount = sections.reduce((n, s) => n + s.rows.length, 0);
''', '''  const rowCount = sections.reduce((n, s) => n + s.rows.length, 0);

  // Paging: flatten (section, row) positions, keep only this page's slice.
  // Running balances are already on each row, so slicing never changes a number.
  const pageCount = Math.max(1, Math.ceil(rowCount / PAGE_SIZE));
  const pageNo = Math.min(page, pageCount);
  const startAt = (pageNo - 1) * PAGE_SIZE;
  const endAt = startAt + PAGE_SIZE;
  let cursor = 0;
  const pagedSections = sections
    .map((sec) => {
      const first = cursor;
      cursor += sec.rows.length;
      const lo = Math.max(startAt, first) - first;
      const hi = Math.min(endAt, cursor) - first;
      const showHeader = first >= startAt && (first < endAt || (sec.rows.length === 0 && pageNo === pageCount));
      return { sec, rows: hi > lo ? sec.rows.slice(lo, hi) : [], showHeader, continued: lo > 0 && hi > lo };
    })
    .filter((x) => x.rows.length > 0 || x.showHeader);
  const pageHref = (n: number) =>
    `/admin/books/ledger?entity=${entity}&account=${encodeURIComponent(account)}&from=${from}&to=${to}&page=${n}`;
  const accountGroups = picking && accountsResult?.ok ? groupAccountsByType(accountsResult.data.filter((a) => a.active)) : [];
''')
rep('''          {account ? `Account ${account}` : "Every account"} — {ENTITY_LABELS[entity]}.''',
    '''          {picking ? "Pick an account to open its ledger" : showAll ? "Every account (paged)" : `Account ${account}`} — {ENTITY_LABELS[entity]}.''')
rep('''      {account ? (
        <div className="flex items-center gap-3 text-sm">
          <span className="text-white/50">Filtered to account {account}.</span>
          <Link
            href={`/admin/books/ledger?entity=${entity}&from=${from}&to=${to}`}
            className="font-semibold text-[var(--admin-accent)] hover:underline"
          >
            Show every account
          </Link>
        </div>
      ) : null}''', '''      <PageTabs base="/admin/books/ledger" tabs={tabs} active={tab} keep={sp} allow={["entity", "account", "from", "to"]} ariaLabel="General ledger views" />

      {tab === "help" ? <LedgerExplainer /> : null}

      {tab === "ledger" && !picking ? (
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <span className="text-white/50">{showAll ? "Showing every account." : `Filtered to account ${account}.`}</span>
          <Link
            href={`/admin/books/ledger?entity=${entity}&from=${from}&to=${to}`}
            className="font-semibold text-[var(--admin-accent)] hover:underline"
          >
            ← Pick another account
          </Link>
        </div>
      ) : null}

      {tab === "ledger" && picking && accountsResult && !accountsResult.ok ? <RefusalNotice refusal={accountsResult.refusal} /> : null}

      {tab === "ledger" && picking && accountsResult?.ok ? (
        <div className="space-y-4" data-testid="ledger-account-picker">
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {accountGroups.map((g) => (
              <div key={g.type} className="rounded-2xl border border-white/10 bg-white/[0.02] p-4">
                <p className="text-[11px] font-bold uppercase tracking-wide text-white/45">{g.label}</p>
                <ul className="mt-2 space-y-1 text-sm">
                  {g.accounts.map((a) => (
                    <li key={a.code}>
                      <Link
                        href={`/admin/books/ledger?entity=${entity}&account=${a.code}&from=${from}&to=${to}`}
                        className="flex gap-2 rounded px-1 py-0.5 text-white/80 hover:bg-white/[0.05] hover:text-white"
                      >
                        <span className="w-14 shrink-0 tabular-nums text-white/45">{a.code}</span>
                        <span>{a.name}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
          <p className="text-xs text-white/40">
            Want everything at once?{" "}
            <Link href={`/admin/books/ledger?entity=${entity}&account=all&from=${from}&to=${to}`} className="text-[var(--admin-accent)] hover:underline">
              Open every account
            </Link>{" "}
            ({PAGE_SIZE} lines per page). The Trial balance shows every account&apos;s total on one screen.
          </p>
        </div>
      ) : null}''')
rep('''      {result?.ok && accountsResult?.ok ? (
        <LedgerFindings''', '''      {tab === "ledger" && result?.ok && accountsResult?.ok ? (
        <LedgerFindings''')
# pager above table
rep('''      {result?.ok ? (
        <div className="overflow-x-auto rounded-2xl border border-white/10">''', '''      {result?.ok && pageCount > 1 ? (
        <nav className="flex flex-wrap items-center gap-3 text-xs text-white/55" aria-label="Ledger pages" data-testid="ledger-pager">
          {pageNo > 1 ? <Link href={pageHref(pageNo - 1)} className="font-semibold text-[var(--admin-accent)] hover:underline">← Previous page</Link> : null}
          <span>
            Page {pageNo} of {pageCount} · lines {(startAt + 1).toLocaleString("en-US")}–{Math.min(endAt, rowCount).toLocaleString("en-US")} of {rowCount.toLocaleString("en-US")}
          </span>
          {pageNo < pageCount ? <Link href={pageHref(pageNo + 1)} className="font-semibold text-[var(--admin-accent)] hover:underline">Next page →</Link> : null}
          {pageNo < pageCount ? <Link href={pageHref(pageCount)} className="text-white/45 hover:text-white">Last page</Link> : null}
        </nav>
      ) : null}

      {result?.ok ? (
        <div className="overflow-x-auto rounded-2xl border border-white/10">''')
rep('''                sections.map((s) => (''', '''                pagedSections.map(({ sec: s, rows: pageRows, showHeader, continued }) => (''')
rep('''                    <tr className="border-t border-white/10 bg-white/[0.03]">
                      <td className="px-3 py-2.5 text-xs uppercase tracking-wide text-white/40" colSpan={3}>
                        {s.accountCode} {s.accountName}
                      </td>''', '''                    {continued && !showHeader ? (
                      <tr className="border-t border-white/10 bg-white/[0.03]">
                        <td className="px-3 py-2.5 text-xs uppercase tracking-wide text-white/40" colSpan={7}>
                          {s.accountCode} {s.accountName} — continued from the previous page
                        </td>
                      </tr>
                    ) : null}
                    {showHeader ? (
                    <tr className="border-t border-white/10 bg-white/[0.03]">
                      <td className="px-3 py-2.5 text-xs uppercase tracking-wide text-white/40" colSpan={3}>
                        {s.accountCode} {s.accountName}
                      </td>''')
rep('''                        {formatCents(s.balanceForwardCents)}
                      </td>
                    </tr>
''', '''                        {formatCents(s.balanceForwardCents)}
                      </td>
                    </tr>
                    ) : null}
''')
rep('''                    {s.rows.map((r, i) => {''', '''                    {pageRows.map((r, i) => {''')
rep('''      {result?.ok ? <LedgerExplainer /> : null}
''', '')
open(p, "w").write(s)
print("ok")
