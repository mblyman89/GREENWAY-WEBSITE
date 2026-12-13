/**
 * src/app/admin/inventory/scans/page.tsx  (register-scan-fixes A + B)
 *
 * The owner, verbatim: "logging failed/ all scans so we know when one failed
 * or is not in the system etc, duplicate barcode rules".
 *
 * Three tabs, one Pacific business day at a time (rule 18: scoped reads):
 *  - Failed: not in system, refused, duplicate barcode, Fix & sell, and
 *    "which size?" picks, grouped by code with the plain next step. A code
 *    whose later scan added to the cart is shown as "fixed since".
 *  - Duplicates: every barcode on two or more product cards (live data, not
 *    day-scoped), each card with its lots so a manager can merge or relink.
 *  - All: every scan of the day, newest first.
 *
 * Read-only. The register writes the rows (POST /api/pos/scan-events).
 */
import { Suspense } from "react";
import Link from "next/link";
import { requirePermission } from "@/lib/auth/session";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { Breadcrumbs } from "@/components/admin/ux";
import { Button } from "@/components/admin/ui";
import { addPacificDays, pacificToday } from "@/lib/reports/timezone";
import { readDuplicateBarcodes, readScansForDay } from "@/lib/pos/scan-log-store";
import { SCAN_RESULT_LABEL, summarizeFailedScans } from "@/lib/pos/scan-log-core";
import { readLotCountCheck } from "@/lib/inventory/lot-count-check-store";
import { readMenuNameMismatches } from "@/lib/menu/menu-name-mismatch-store";
import { fixLotStatusesAction } from "./actions";

export const dynamic = "force-dynamic";

const CARD = "rounded-2xl border border-[var(--admin-border)] bg-[var(--admin-surface)] p-5";
const H2 = "mb-3 text-sm font-black uppercase tracking-[0.14em] text-[var(--admin-text)]";
const TH = "px-2 py-1 text-left text-xs font-bold uppercase tracking-wider text-[var(--admin-text-muted)]";
const TD = "px-2 py-1 align-top text-sm text-[var(--admin-text)]";
const ALL_PAGE = 200;

type Tab = "failed" | "duplicates" | "all" | "lotcheck" | "names";

function parseTab(v: string | undefined): Tab {
  return v === "duplicates" || v === "all" || v === "lotcheck" || v === "names" ? v : "failed";
}

function parseDay(v: string | undefined): string {
  return v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : pacificToday();
}

function pacificTime(iso: string): string {
  return new Date(iso).toLocaleTimeString("en-US", { timeZone: "America/Los_Angeles", hour: "numeric", minute: "2-digit" });
}

function href(tab: Tab, day: string, page = 0): string {
  const q = new URLSearchParams({ tab, day });
  if (page > 0) q.set("page", String(page));
  return `/admin/inventory/scans?${q.toString()}`;
}

async function FailedTab({ day }: { day: string }) {
  const read = await readScansForDay(day);
  if (!read.ok) return <div className={CARD} data-testid="scans-error">{read.error}</div>;
  const groups = summarizeFailedScans(read.rows);
  return (
    <div className={CARD} data-testid="scans-failed">
      <h2 className={H2}>Failed scans on {day}</h2>
      <p className="mb-3 text-sm text-[var(--admin-text-muted)]">
        {read.rows.length} scan{read.rows.length === 1 ? "" : "s"} that day; <strong>{groups.filter((g) => !g.fixedSince).length}</strong> code
        {groups.filter((g) => !g.fixedSince).length === 1 ? "" : "s"} still need a fix.
        {read.partial ? " The list may be incomplete (a read stopped early). Refresh to try again." : ""}
      </p>
      {groups.length === 0 ? (
        <p className="text-sm text-[var(--admin-text)]">No failed scans that day.</p>
      ) : (
        <table className="w-full">
          <thead>
            <tr>
              <th className={TH}>Code</th>
              <th className={TH}>What happened</th>
              <th className={TH}>Times</th>
              <th className={TH}>Last</th>
              <th className={TH}>Next step</th>
            </tr>
          </thead>
          <tbody>
            {groups.map((g) => (
              <tr key={g.code} className={g.fixedSince ? "opacity-60" : ""}>
                <td className={`${TD} font-mono`}>{g.rawCode}</td>
                <td className={TD}>
                  {SCAN_RESULT_LABEL[g.result]}
                  {g.lastProductName ? <div className="text-xs text-[var(--admin-text-muted)]">{g.lastProductName}</div> : null}
                  {g.fixedSince ? <div className="text-xs font-bold">Fixed since (a later scan added it)</div> : null}
                </td>
                <td className={TD}>{g.count}</td>
                <td className={TD}>{pacificTime(g.lastSeen)}</td>
                <td className={`${TD} text-xs`}>{g.nextStep}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

async function DuplicatesTab() {
  const read = await readDuplicateBarcodes();
  if (!read.ok) return <div className={CARD} data-testid="scans-error">{read.error}</div>;
  return (
    <div className={CARD} data-testid="scans-duplicates">
      <h2 className={H2}>Duplicate barcodes ({read.groups.length})</h2>
      <p className="mb-3 text-sm text-[var(--admin-text-muted)]">
        Each code below is on lots of two or more product cards. The register asks the cashier to tap the right product. Most are the same
        product with two cards (an old import card and an intake card): open a lot and relink it to the right card, then the code scans
        straight into the cart again.
        {read.partial ? " The list may be incomplete (a read stopped early). Refresh to try again." : ""}
      </p>
      {read.groups.length === 0 ? (
        <p className="text-sm text-[var(--admin-text)]">No duplicate barcodes.</p>
      ) : (
        <table className="w-full">
          <thead>
            <tr>
              <th className={TH}>Code</th>
              <th className={TH}>Live lots</th>
              <th className={TH}>Cards (lots)</th>
            </tr>
          </thead>
          <tbody>
            {read.groups.map((g) => (
              <tr key={g.code}>
                <td className={`${TD} font-mono`}>{g.code}</td>
                <td className={TD}>{g.liveLots}</td>
                <td className={TD}>
                  <ul className="space-y-1">
                    {g.cards.map((c) => (
                      <li key={c.productKey}>
                        <strong>{c.productName ?? c.productKey}</strong>{" "}
                        <span className="text-xs text-[var(--admin-text-muted)]">({c.liveLots} live)</span>{" "}
                        {c.lotIds.slice(0, 6).map((id, i) => (
                          <Link key={id} className="mr-2 text-xs underline" href={`/admin/inventory/${id}`}>
                            lot {i + 1}
                          </Link>
                        ))}
                        {c.lotIds.length > 6 ? <span className="text-xs">+{c.lotIds.length - 6} more</span> : null}
                      </li>
                    ))}
                  </ul>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

async function AllTab({ day, page }: { day: string; page: number }) {
  const read = await readScansForDay(day);
  if (!read.ok) return <div className={CARD} data-testid="scans-error">{read.error}</div>;
  const pages = Math.max(1, Math.ceil(read.rows.length / ALL_PAGE));
  const p = Math.min(page, pages - 1);
  const rows = read.rows.slice(p * ALL_PAGE, (p + 1) * ALL_PAGE);
  return (
    <div className={CARD} data-testid="scans-all">
      <h2 className={H2}>
        All scans on {day} ({read.rows.length})
      </h2>
      {read.partial ? <p className="mb-2 text-sm text-[var(--admin-text-muted)]">The list may be incomplete. Refresh to try again.</p> : null}
      {rows.length === 0 ? (
        <p className="text-sm text-[var(--admin-text)]">No scans that day.</p>
      ) : (
        <table className="w-full">
          <thead>
            <tr>
              <th className={TH}>Time</th>
              <th className={TH}>Code</th>
              <th className={TH}>Result</th>
              <th className={TH}>Product</th>
              <th className={TH}>Where</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td className={TD}>{pacificTime(r.scanned_at)}</td>
                <td className={`${TD} font-mono`}>{r.raw_code}</td>
                <td className={TD}>
                  {SCAN_RESULT_LABEL[r.result] ?? r.result}
                  {r.reason ? <div className="text-xs text-[var(--admin-text-muted)]">{r.reason}</div> : null}
                </td>
                <td className={TD}>{r.product_name ?? (r.candidate_count ? `${r.candidate_count} choices` : "")}</td>
                <td className={`${TD} text-xs`}>
                  {r.screen === "price_lookup" ? "Price lookup" : "Sale"} / {r.source === "wedge" ? "scanner" : "search box"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {pages > 1 ? (
        <div className="mt-3 flex gap-2">
          {p > 0 ? (
            <Button href={href("all", day, p - 1)} variant="neutral" size="sm">
              Newer
            </Button>
          ) : null}
          {p < pages - 1 ? (
            <Button href={href("all", day, p + 1)} variant="neutral" size="sm">
              Older
            </Button>
          ) : null}
          <span className="self-center text-xs text-[var(--admin-text-muted)]">
            Page {p + 1} of {pages}
          </span>
        </div>
      ) : null}
    </div>
  );
}

const LOT_CHECK_SHOWN = 300;

async function LotCheckTab({ fixed, error }: { fixed: string | undefined; error: string | undefined }) {
  const read = await readLotCountCheck();
  if (!read.ok) return <div className={CARD} data-testid="scans-error">{read.error}</div>;
  const { rows, counts, lotsChecked } = read.summary;
  const shown = rows.slice(0, LOT_CHECK_SHOWN);
  return (
    <div className={CARD} data-testid="scans-lotcheck">
      <h2 className={H2}>Lot count check ({lotsChecked} lots)</h2>
      <p className="mb-3 text-sm text-[var(--admin-text-muted)]">
        A lot marked Sold out that still has units never comes up when its barcode is scanned, and a lot marked Active with nothing left
        is offered to the cashier and then refused. Fix statuses makes Active / Sold out follow the quantity on every lot listed as a
        status mismatch. It never changes a quantity, and every change is in the Security Log. A quantity that is wrong needs a count.
        {read.partial ? " The list may be incomplete (a read stopped early). Refresh to try again." : ""}
        {read.ledgerRead ? "" : " Counts could not be read, so lots never counted are not listed this time."}
      </p>
      {fixed !== undefined ? (
        <p className="mb-3 text-sm font-bold text-[var(--admin-text)]" data-testid="lotcheck-fixed">
          {fixed === "0" ? "Nothing needed fixing." : `${fixed} lot status${fixed === "1" ? "" : "es"} fixed.`}
        </p>
      ) : null}
      {error ? (
        <p className="mb-3 text-sm font-bold text-red-600" data-testid="lotcheck-error">
          Nothing was fixed: {error}
        </p>
      ) : null}
      <div className="mb-3 flex flex-wrap items-center gap-3 text-sm text-[var(--admin-text)]">
        <span>Status mismatches: <strong>{counts.status_mismatch}</strong></span>
        <span>Never counted: <strong>{counts.never_counted}</strong></span>
        {counts.status_mismatch > 0 ? (
          <form action={fixLotStatusesAction} className="ml-auto">
            <Button type="submit" variant="primary" size="sm" data-testid="lotcheck-fix-button">
              Fix statuses ({counts.status_mismatch})
            </Button>
          </form>
        ) : null}
      </div>
      {rows.length === 0 ? (
        <p className="text-sm text-[var(--admin-text)]">Every lot&apos;s status matches its quantity.</p>
      ) : (
        <table className="w-full">
          <thead>
            <tr>
              <th className={TH}>Problem</th>
              <th className={TH}>Product</th>
              <th className={TH}>Lot</th>
              <th className={TH}>What we see</th>
              <th className={TH}>Fix</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => (
              <tr key={`${r.kind}:${r.lotId}`}>
                <td className={TD}>{r.kind === "status_mismatch" ? "Status" : r.kind === "never_counted" ? "Never counted" : "Records"}</td>
                <td className={TD}>{r.productName ?? "(no name)"}</td>
                <td className={`${TD} font-mono`}>
                  <Link className="underline" href={`/admin/inventory/${r.lotId}`}>
                    {r.lotCode ?? "open lot"}
                  </Link>
                </td>
                <td className={TD}>{r.detail}</td>
                <td className={TD}>{r.fix}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {rows.length > shown.length ? (
        <p className="mt-2 text-xs text-[var(--admin-text-muted)]">Showing the first {shown.length} of {rows.length}; status problems first.</p>
      ) : null}
    </div>
  );
}

async function NamesTab() {
  const read = await readMenuNameMismatches();
  if (!read.ok) return <div className={CARD} data-testid="scans-error">{read.error}</div>;
  const mismatches = read.rows.filter((r) => r.kind === "mismatch").length;
  return (
    <div className={CARD} data-testid="scans-names">
      <h2 className={H2}>Menu card names ({read.rows.length})</h2>
      <p className="mb-3 text-sm text-[var(--admin-text-muted)]">
        Published menu cards whose name describes a different product than the lots behind them ({read.cardsChecked} cards checked:{" "}
        {mismatches} clear mismatches, {read.rows.length - mismatches} weak matches). Nothing is renamed automatically. Open a lot,
        check its product name against the package, and save it: the name is pushed to the card (cards whose lots disagree are skipped
        and shown on the lot page). A card shortened to the strain (for example Rove "Apricot Haze") is not listed.
        {read.partial ? " The list may be incomplete (a read stopped early). Refresh to try again." : ""}
      </p>
      {read.rows.length === 0 ? (
        <p className="text-sm text-[var(--admin-text)]">Every card name matches its lots.</p>
      ) : (
        <table className="w-full">
          <thead>
            <tr>
              <th className={TH}>Card name</th>
              <th className={TH}>Lot product name(s)</th>
              <th className={TH}>Proposed name</th>
              <th className={TH}>Lots</th>
            </tr>
          </thead>
          <tbody>
            {read.rows.map((r) => (
              <tr key={r.cardId}>
                <td className={TD}>
                  {r.cardName}
                  {r.kind === "weak" ? <span className="ml-1 text-xs text-[var(--admin-text-muted)]">(weak)</span> : null}
                </td>
                <td className={TD}>{r.lotNames.slice(0, 3).join(" / ")}{r.lotNames.length > 3 ? ` +${r.lotNames.length - 3}` : ""}</td>
                <td className={TD}>{r.proposedName ?? <em>Lots disagree: check each lot</em>}</td>
                <td className={TD}>
                  {r.lotIds.slice(0, 4).map((id, i) => (
                    <Link key={id} className="mr-2 text-xs underline" href={`/admin/inventory/${id}`}>
                      lot {i + 1}
                    </Link>
                  ))}
                  {r.lotIds.length > 4 ? <span className="text-xs">+{r.lotIds.length - 4}</span> : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

export default async function RegisterScansPage({ searchParams }: { searchParams: Promise<{ tab?: string; day?: string; page?: string; fixed?: string; error?: string }> }) {
  await requirePermission("inventory.manage");
  const sp = await searchParams;
  const tab = parseTab(sp.tab);
  const day = parseDay(sp.day);
  const page = Math.max(0, Math.floor(Number(sp.page ?? 0)) || 0);
  const tabs: { id: Tab; label: string }[] = [
    { id: "failed", label: "Failed" },
    { id: "duplicates", label: "Duplicates" },
    { id: "all", label: "All scans" },
    { id: "lotcheck", label: "Lot check" },
    { id: "names", label: "Card names" },
  ];
  return (
    <div className="space-y-5">
      <Breadcrumbs items={[{ label: "Inventory", href: "/admin/inventory" }, { label: "Register scans" }]} />
      <AdminPageHeader
        title="Register scans"
        subtitle="Every barcode scanned at the register: what failed and why, which barcodes are on more than one product, and the whole day."
      />
      <div className="flex flex-wrap items-center gap-2" data-testid="scans-tabs">
        {tabs.map((t) => (
          <Button key={t.id} href={href(t.id, day)} variant={t.id === tab ? "primary" : "neutral"} size="sm">
            {t.label}
          </Button>
        ))}
        {tab === "failed" || tab === "all" ? (
          <form className="ml-auto flex items-center gap-2" action="/admin/inventory/scans">
            <input type="hidden" name="tab" value={tab} />
            <Button href={href(tab, addPacificDays(day, -1))} variant="neutral" size="sm">
              Previous day
            </Button>
            <input
              type="date"
              name="day"
              defaultValue={day}
              className="rounded border border-[var(--admin-border)] bg-transparent px-2 py-1 text-sm text-[var(--admin-text)]"
            />
            <Button type="submit" variant="neutral" size="sm">
              Show
            </Button>
          </form>
        ) : null}
      </div>
      <Suspense fallback={<div className={CARD}>Loading scans...</div>}>
        {tab === "failed" ? (
          <FailedTab day={day} />
        ) : tab === "duplicates" ? (
          <DuplicatesTab />
        ) : tab === "names" ? (
          <NamesTab />
        ) : tab === "lotcheck" ? (
          <LotCheckTab fixed={sp.fixed} error={sp.error} />
        ) : (
          <AllTab day={day} page={page} />
        )}
      </Suspense>
    </div>
  );
}
