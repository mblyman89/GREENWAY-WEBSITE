/**
 * /admin/registers/my-day  (D185, round slice S8; tabs + shop duties D-LIST-2 S5)
 *
 * "Daily role checklists so each shift knows exactly what it owes." Owner
 * (2026-11-05): "Cash handling, sop, opening and closing tills, daily
 * employee tasks and obligations ... This is the step you are on ... do this,
 * do this, do that, done. Validate us when we are done ... make it loud."
 *
 * D-LIST-2 S5, owner (verbatim): "Add daily shop related tasks to my day page.
 * Like cleaning the bathroom, dusting, cleaning the sales floor products and
 * cases. Setting promotions and discounts. Enrich products. Make marketing
 * content. Newsletter. Website updates. Social media posts. Thursdays sales
 * selection. Holiday related content. In store media. Seo work so it doesn't
 * go unnoticed. Check alarm batteries. Check supply of supplies and report to
 * me and the system what we need for the shop. And I can check them off as I
 * complete them." ... "give me the option to have the system text the on shift
 * employees every set frequency until they have been done and checked off the
 * list." ... "Use tabs if you need if it makes sense."
 *
 * Tabs: Shift steps (the D185 cash/SOP list, unchanged) · Shop duties ·
 * Supplies · History · Manage (owner only). Any staff login (orders.manage).
 * This page only READS; every write is a server action in ./actions.ts.
 * ?shift=opening|during|closing previews another shift's steps.
 */
import { requirePermission } from "@/lib/auth/session";
import { canReadBooks } from "@/lib/accounting/books-view-core";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { Breadcrumbs, HelpPanel } from "@/components/admin/ux";
import { Button, PageTabs } from "@/components/admin/ui";
import { MyDayPanel } from "@/components/admin/registers/MyDayPanel";
import { ShopDutiesBoard, ShopDutiesHistory } from "@/components/admin/registers/ShopDutiesBoard";
import { ShopSuppliesPanel } from "@/components/admin/registers/ShopSuppliesPanel";
import { ShopDutiesManage } from "@/components/admin/registers/ShopDutiesManage";
import { myDayNow } from "@/lib/registers/role-checklist-store";
import { SHIFT_LABELS } from "@/lib/registers/role-checklist-core";
import { resolveTab, type TabSpec } from "@/lib/admin/page-tabs-core";
import { DUTY_CATEGORIES, canResolveSupply, type DutyCategory } from "@/lib/registers/shop-duties-core";
import {
  SHOP_DUTIES_MIGRATION_PENDING,
  dutyBoardFor,
  getNagSettings,
  listRecentHistory,
  listSupplyRequests,
  onShiftPhones,
} from "@/lib/registers/shop-duties-store";
import { isSmsConfigured } from "@/lib/notifications/sms";
import {
  completeDutyAction,
  reportSupplyAction,
  saveDutyAction,
  saveNagSettingsAction,
  sendNagTestAction,
  supplyStatusAction,
  undoDutyAction,
} from "./actions";

export const dynamic = "force-dynamic";

const PREVIEW_HOUR = { opening: 8, during: 14, closing: 21 } as const;
type MyDayTab = "steps" | "duties" | "supplies" | "history" | "manage";

type SP = { shift?: string; tab?: string; cat?: string; ok?: string; error?: string };

export default async function MyDayPage({ searchParams }: { searchParams: Promise<SP> }) {
  const session = await requirePermission("orders.manage");
  const role = session.profile.role;
  const isOwner = canReadBooks(role);
  const sp = await searchParams;
  const preview = sp.shift === "opening" || sp.shift === "during" || sp.shift === "closing" ? sp.shift : null;
  const { day } = await myDayNow(preview ? PREVIEW_HOUR[preview] : undefined);
  const cat: DutyCategory | "all" = (DUTY_CATEGORIES as readonly string[]).includes(sp.cat ?? "") ? (sp.cat as DutyCategory) : "all";

  const [boardRead, supplies] = await Promise.all([dutyBoardFor(), listSupplyRequests()]);
  const board = boardRead.ok ? boardRead.data.board : null;
  const openSupplies = supplies.ok ? supplies.data.filter((r) => r.status === "open").length : null;

  const tabs: TabSpec<MyDayTab>[] = [
    { key: "steps", label: "Shift steps", icon: "👉", blurb: "Cash, drawers, deposit and the opening / during / closing sheets." },
    {
      key: "duties",
      label: "Shop duties",
      icon: "🧹",
      blurb: "Cleaning, merchandising, marketing, safety and supply checks. Check them off as you go.",
      count: board ? board.openNow : null,
      countTone: board && board.overdue > 0 ? "danger" : "neutral",
    },
    { key: "supplies", label: "Supplies", icon: "📦", blurb: "Report what the shop needs; managers mark it ordered and received.", count: openSupplies || null },
    { key: "history", label: "History", icon: "🕘", blurb: "Who checked off what, the last 14 days." },
    ...(isOwner ? [{ key: "manage" as const, label: "Manage", icon: "⚙️", blurb: "Add or edit duties and set the reminder texts." }] : []),
  ];
  const tab = resolveTab(tabs, { tab: sp.tab }, "steps");

  const pending = (r: { ok: boolean; missingSchema?: boolean; error?: string }) =>
    r.ok ? null : (
      <p className="rounded-[var(--admin-radius)] border border-[var(--admin-danger)] p-3 text-sm" role="alert">
        {r.missingSchema ? SHOP_DUTIES_MIGRATION_PENDING : `Could not load this: ${r.error}`}
      </p>
    );

  return (
    <div>
      <AdminPageHeader
        title="My day"
        subtitle="What each shift owes today, in order, plus the shop duties that keep the store sharp. Check them off as you go."
        breadcrumbs={<Breadcrumbs items={[{ label: "Register Activity", href: "/admin/registers" }, { label: "My day" }]} />}
        action={
          <Button href="/admin/inventory/checklists" variant="neutral" size="sm">
            Open the checklist sheets
          </Button>
        }
      />
      <div className="space-y-6 px-5 py-6 sm:px-8">
        <PageTabs base="/admin/registers/my-day" tabs={tabs} active={tab} keep={{}} ariaLabel="My day views" />

        {sp.ok ? (
          <p className="rounded-[var(--admin-radius)] border border-[var(--admin-accent)] p-3 text-sm" role="status" data-testid="my-day-ok">
            ✅ {sp.ok}
          </p>
        ) : null}
        {sp.error ? (
          <p className="rounded-[var(--admin-radius)] border border-[var(--admin-danger)] p-3 text-sm" role="alert" data-testid="my-day-error">
            {sp.error}
          </p>
        ) : null}

        {tab === "steps" ? (
          <>
            <nav aria-label="Preview a shift" className="flex flex-wrap gap-2 text-xs" data-testid="my-day-shift-switch">
              <a href="/admin/registers/my-day" className={`rounded-full border px-3 py-1 ${!preview ? "border-[var(--admin-accent)] font-bold" : "border-[var(--admin-border)]"}`}>
                Right now
              </a>
              {(["opening", "during", "closing"] as const).map((s) => (
                <a key={s} href={`/admin/registers/my-day?shift=${s}`} className={`rounded-full border px-3 py-1 ${preview === s ? "border-[var(--admin-accent)] font-bold" : "border-[var(--admin-border)]"}`}>
                  {SHIFT_LABELS[s]}
                </a>
              ))}
            </nav>
            {board && board.openNow > 0 ? (
              <p className="text-sm" data-testid="my-day-duties-nudge">
                🧹 {board.openNow} shop dut{board.openNow === 1 ? "y is" : "ies are"} open{board.overdue ? ` (${board.overdue} overdue)` : ""}.{" "}
                <a className="font-semibold text-[var(--admin-accent)] underline" href="/admin/registers/my-day?tab=duties">See the shop duties →</a>
              </p>
            ) : null}
            <MyDayPanel day={day} isOwner={isOwner} />
          </>
        ) : null}

        {tab === "duties" ? (
          boardRead.ok ? (
            <ShopDutiesBoard board={boardRead.data.board} role={role} actorId={session.profile.id} cat={cat} onComplete={completeDutyAction} onUndo={undoDutyAction} />
          ) : (
            pending(boardRead)
          )
        ) : null}

        {tab === "supplies" ? (
          supplies.ok ? (
            <ShopSuppliesPanel requests={supplies.data} canResolve={canResolveSupply(role)} onReport={reportSupplyAction} onStatus={supplyStatusAction} />
          ) : (
            pending(supplies)
          )
        ) : null}

        {tab === "history" ? <HistoryTab /> : null}

        {tab === "manage" && isOwner ? (
          boardRead.ok ? (
            <ManageTab duties={boardRead.data.duties} />
          ) : (
            pending(boardRead)
          )
        ) : null}

        <HelpPanel
          id="my-day"
          title="How My day works"
          steps={[
            "Shift steps: the list builds itself from the live data: the drawers, the deposit bags, the drop status of every open drawer, and the opening, during and closing checklist sheets. 👉 marks the step you are on; 🚨 means urgent.",
            "Opening: close and second-count yesterday's drawers, reconcile them, build the deposit bag (either morning employee) and have a different person recount it blind. Count your float: $167.50 for a sales drawer, $300.00 for the manager till.",
            "Shop duties: the cleaning, merchandising, marketing, safety and supply checks. Daily duties reset every day, weekly ones every Monday, monthly ones on the 1st. Tap Mark done (add a note if useful). Your name and the time are saved. Undo if you tapped the wrong one.",
            "Weekly and monthly duties show as due on their day and overdue after it, until someone checks them off for the period.",
            "Supplies: tap what is running low (or type it) and how urgent. If it is already on the list your report joins that line, so there are never duplicates. A manager marks it ordered, then received.",
            "📱 Reminder texts (owner, Manage tab): when turned on, everyone clocked in with a mobile number gets a text listing the open 📱 duties, every set number of minutes inside the hours you choose, until they are checked off.",
            "If something could not be read it shows ❓ and you are not marked done. Do it by hand and look again.",
          ]}
        />
      </div>
    </div>
  );
}

async function HistoryTab() {
  const rows = await listRecentHistory(14);
  if (!rows.ok) {
    return (
      <p className="rounded-[var(--admin-radius)] border border-[var(--admin-danger)] p-3 text-sm" role="alert">
        {rows.missingSchema ? SHOP_DUTIES_MIGRATION_PENDING : `Could not load the history: ${rows.error}`}
      </p>
    );
  }
  return <ShopDutiesHistory rows={rows.data} />;
}

async function ManageTab({ duties }: { duties: Parameters<typeof ShopDutiesManage>[0]["duties"] }) {
  const [nag, onShift] = await Promise.all([getNagSettings(), onShiftPhones()]);
  return (
    <ShopDutiesManage
      duties={duties}
      nag={nag}
      smsReady={isSmsConfigured()}
      onShift={onShift}
      onSaveDuty={saveDutyAction}
      onSaveNag={saveNagSettingsAction}
      onTest={sendNagTestAction}
    />
  );
}
