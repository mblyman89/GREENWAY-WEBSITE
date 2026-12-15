p = "src/app/admin/books/journal/page.tsx"
s = open(p).read()
s = s.replace('import { JournalExplainer } from "./JournalExplainer";',
 'import { JournalExplainer } from "./JournalExplainer";\nimport { PageTabs } from "@/components/admin/ui/PageTabs";\nimport { resolveTab, type TabSpec } from "@/lib/admin/page-tabs-core";')
s = s.replace('searchParams: Promise<{ entity?: string }>;', 'searchParams: Promise<{ entity?: string; tab?: string }>;')
s = s.replace('''    sp.entity && isEntityCode(sp.entity) ? (sp.entity as AdvisorEntityCode) : "greenway";
''', '''    sp.entity && isEntityCode(sp.entity) ? (sp.entity as AdvisorEntityCode) : "greenway";
  const tabs: TabSpec[] = [
    { key: "write", label: "Write entry" },
    { key: "help", label: "Help" },
  ];
  const tab = resolveTab(tabs, { tab: sp.tab }, "write");
''', 1)
s = s.replace('''      </header>

      {!accountsResult.ok && (''', '''      </header>

      <PageTabs base="/admin/books/journal" tabs={tabs} active={tab} keep={sp} allow={["entity"]} ariaLabel="General journal views" />

      {tab === "help" ? <JournalExplainer /> : null}

      {tab === "write" && !accountsResult.ok && (''')
s = s.replace('{accountsResult.ok && accounts.length === 0 && (', '{tab === "write" && accountsResult.ok && accounts.length === 0 && (')
s = s.replace('{accountsResult.ok && accounts.length > 0 && (', '{tab === "write" && accountsResult.ok && accounts.length > 0 && (')
s = s.replace('''      )}

      <JournalExplainer />
    </div>''', '''      )}
    </div>''')
assert s.count("<JournalExplainer />") == 1 and s.count('tab === "write"') == 3
open(p, "w").write(s)
print("ok")
