/**
 * /admin/books/fixed-assets   (BK13, bible D-43)
 * Capitalise an asset (Dr 21xxx / Cr 10200 or 30000) and book a year's
 * depreciation (Dr 78010 / Cr 21900). Owner-only; drafts only.
 */

import { requireBooksAccess } from "@/lib/accounting/books-access";
import { PROPERTY_CLASSES } from "@/lib/accounting/fixed-assets-core";
import { pacificToday } from "@/lib/reports/timezone";
import { draftAcquisitionAction, draftDepreciationAction } from "./actions";

export const dynamic = "force-dynamic";

const input = "rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-sm text-white";
const btn = "rounded-lg border border-white/15 bg-white/[0.06] px-3 py-2 text-sm font-bold text-white hover:bg-white/10";
const lbl = "text-xs text-white/60";

function EntitySelect() {
  return (
    <label className={lbl}>Business
      <select name="entity" defaultValue="greenway" className={`${input} mt-1 w-full`}>
        <option value="greenway">Greenway (cannabis)</option>
        <option value="atm">ATM business</option>
        <option value="landholding">Landholding</option>
      </select>
    </label>
  );
}

function ClassSelect({ depreciableOnly }: { depreciableOnly?: boolean }) {
  return (
    <label className={lbl}>Property class
      <select name="property_class" className={`${input} mt-1 w-full`}>
        {PROPERTY_CLASSES.filter((c) => !depreciableOnly || c.depreciable).map((c) => (
          <option key={c.slug} value={c.slug}>{c.label}{depreciableOnly && !c.computable ? " — enter amount" : ""}</option>
        ))}
      </select>
    </label>
  );
}

export default async function FixedAssetsPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  await requireBooksAccess();
  const sp = await searchParams;
  const year = Number(pacificToday().slice(0, 4));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-black text-white">Fixed assets &amp; depreciation</h1>
        <p className="mt-1 max-w-3xl text-xs text-white/60">
          Capitalise equipment, vehicles or improvements when bought, then book each year&apos;s depreciation. 39-year real
          property is computed from the MACRS table; for other classes enter the figure from your CPA / Sage depreciation
          schedule (the system will not guess a rate). Land is never depreciated. Everything is a draft you post from Waiting to Post.
        </p>
      </div>
      {sp.ok ? <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/[0.06] px-4 py-2 text-xs font-bold text-emerald-200">{sp.ok}</div> : null}
      {sp.error ? <div className="rounded-xl border border-[var(--admin-orange)]/45 bg-[var(--admin-orange)]/[0.08] px-4 py-2 text-xs font-bold text-white/85">{sp.error}</div> : null}

      <section className="rounded-2xl border border-white/10 bg-white/[0.02] p-5">
        <h2 className="text-sm font-semibold text-white">1. Capitalise an asset</h2>
        <form action={draftAcquisitionAction} className="mt-3 grid gap-2 sm:grid-cols-3">
          <EntitySelect />
          <label className={lbl}>Asset tag<input name="asset_tag" required placeholder="SAFE-2026" className={`${input} mt-1 w-full`} /></label>
          <label className={lbl}>Description<input name="description" className={`${input} mt-1 w-full`} /></label>
          <ClassSelect />
          <label className={lbl}>Cost<input name="cost" required placeholder="0.00" className={`${input} mt-1 w-full`} /></label>
          <label className={lbl}>Date bought<input type="date" name="acquired_on" required defaultValue={pacificToday()} className={`${input} mt-1 w-full`} /></label>
          <label className={lbl}>Paid
            <select name="paid_from" className={`${input} mt-1 w-full`}>
              <option value="bank">From the bank (the store&apos;s account, or the ATM account for the ATM business)</option>
              <option value="payable">On account (30000 AP)</option>
            </select>
          </label>
          <div className="flex items-end"><button className={btn}>Draft the acquisition</button></div>
        </form>
      </section>

      <section className="rounded-2xl border border-white/10 bg-white/[0.02] p-5">
        <h2 className="text-sm font-semibold text-white">2. Book a year&apos;s depreciation</h2>
        <form action={draftDepreciationAction} className="mt-3 grid gap-2 sm:grid-cols-3">
          <EntitySelect />
          <label className={lbl}>Asset tag<input name="asset_tag" required className={`${input} mt-1 w-full`} /></label>
          <label className={lbl}>Description<input name="description" className={`${input} mt-1 w-full`} /></label>
          <ClassSelect depreciableOnly />
          <label className={lbl}>Depreciable basis (building only, no land)<input name="basis" required placeholder="0.00" className={`${input} mt-1 w-full`} /></label>
          <label className={lbl}>Tax year<input type="number" name="tax_year" required defaultValue={year} className={`${input} mt-1 w-full`} /></label>
          <label className={lbl}>Placed in service — year<input type="number" name="pis_year" required className={`${input} mt-1 w-full`} /></label>
          <label className={lbl}>Placed in service — month (1-12)<input type="number" name="pis_month" min={1} max={12} required className={`${input} mt-1 w-full`} /></label>
          <label className={lbl}>This year&apos;s amount (only for classes without a table)<input name="owner_amount" placeholder="0.00" className={`${input} mt-1 w-full`} /></label>
          <div className="flex items-end"><button className={btn}>Draft the depreciation</button></div>
        </form>
      </section>
    </div>
  );
}
