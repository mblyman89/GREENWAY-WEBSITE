import re
p = "src/app/admin/books/accounts/page.tsx"
s = open(p).read()
s = s.replace('import { AccountsExplainer } from "./AccountsExplainer";',
 'import { AccountsExplainer } from "./AccountsExplainer";\nimport { PageTabs } from "@/components/admin/ui/PageTabs";\nimport { resolveTab, type TabSpec } from "@/lib/admin/page-tabs-core";')
s = s.replace('searchParams: Promise<{ entity?: string; inactive?: string }>;',
 'searchParams: Promise<{ entity?: string; inactive?: string; tab?: string }>;')
s = s.replace('''  const includeInactive = sp.inactive === "1";
''', '''  const includeInactive = sp.inactive === "1";
  const tabs: TabSpec[] = [
    { key: "accounts", label: "Accounts" },
    { key: "help", label: "Help" },
  ];
  const tab = resolveTab(tabs, { tab: sp.tab }, "accounts");
''', 1)
# insert tab strip after header block
s = s.replace('''        </p>
      </div>

      <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-4">
        <p className="text-[11px] uppercase tracking-wide text-white/40">Set of books</p>''',
'''        </p>
      </div>

      <PageTabs base="/admin/books/accounts" tabs={tabs} active={tab} keep={sp} allow={["entity", "inactive"]} ariaLabel="Chart of accounts views" />

      {tab === "help" ? <AccountsExplainer /> : null}

      {tab === "accounts" ? (
      <>
      <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-4">
        <p className="text-[11px] uppercase tracking-wide text-white/40">Set of books</p>''')
s = s.replace('''
          <AccountsExplainer />
        </>
      ) : null}
    </div>''', '''
        </>
      ) : null}
      </>
      ) : null}
    </div>''')
assert s.count("<AccountsExplainer />") == 1 and "PageTabs base" in s
open(p, "w").write(s)
print("ok")
