/**
 * src/components/admin/checks/CheckSheets.tsx   (GAPS-1)
 *
 * The paper: one letter sheet per check (check on top, two stubs below), and one
 * sheet per pay statement. Markup only. Uses the tax-form print rules in
 * globals.css (`facsimile-sheet-wrap`), so it lands on the page at actual size.
 *
 * The bank's name, account and routing numbers are on the pre-printed stock and
 * never appear here.
 */
import type { ReactNode } from "react";

import { amountBox, amountInWords, printDate, type PayStatement, type StatementLine } from "@/lib/payments/check-print-core";
import type { Payer } from "@/lib/payments/check-print-store";

const usd = (c: number) => (c / 100).toLocaleString("en-US", { style: "currency", currency: "USD" });

function Sheet({ children, dx = 0, dy = 0 }: { children: ReactNode; dx?: number; dy?: number }) {
  return (
    <div className="facsimile-sheet-wrap mb-6">
      <section className="mx-auto max-w-[8.5in] overflow-x-auto print:overflow-visible">
        <div data-testid="facsimile-sheet" className="relative h-[10.9in] w-[8.5in] print:h-[10.5in] overflow-hidden bg-white text-[9.5pt] leading-tight text-black shadow-lg">
          <div className="absolute inset-0" style={{ transform: `translate(${dx / 100}in, ${dy / 100}in)` }}>
            {children}
          </div>
        </div>
      </section>
    </div>
  );
}

const at = (left: number, top: number, width?: number) => ({ left: `${left}in`, top: `${top}in`, ...(width ? { width: `${width}in` } : {}) });

/** Check on top (3.5 in), then two stubs carrying the same detail: one to hand over, one to keep. */
export function CheckSheet({ payer, payee, payeeAddress, date, cents, memo, stub, dx, dy }: { payer: Payer; payee: string; payeeAddress?: readonly string[]; date: string; cents: number; memo: string; stub: ReactNode; dx: number; dy: number }) {
  return (
    <Sheet dx={dx} dy={dy}>
      <div className="absolute" style={at(0.45, 0.35, 3.6)}>
        <p className="font-semibold">{payer.name}</p>
        {payer.address.map((l) => <p key={l}>{l}</p>)}
      </div>
      <p className="absolute" style={at(6.7, 0.85)}>{printDate(date)}</p>
      <p className="absolute font-semibold" style={at(0.95, 1.32, 5.4)}>{payee}</p>
      <p className="absolute text-right font-semibold tabular-nums" style={at(6.55, 1.32, 1.4)}>{amountBox(cents)}</p>
      <p className="absolute overflow-hidden whitespace-nowrap" style={at(0.45, 1.68, 7.0)}>
        {amountInWords(cents)} <span aria-hidden="true">{"* ".repeat(60)}</span>
      </p>
      <div className="absolute" style={at(0.95, 2.02, 4.2)}>
        {[payee, ...(payeeAddress ?? [])].map((l, i) => <p key={`${i}-${l}`}>{l}</p>)}
      </div>
      <p className="absolute" style={at(0.75, 2.88, 3.6)}>{memo}</p>
      {[3.7, 7.35].map((top) => (
        <div key={top} className="absolute" style={at(0.45, top, 7.6)}>{stub}</div>
      ))}
    </Sheet>
  );
}

export function VendorStub({ payer, payee, date, checkNo, lines, cents }: { payer: Payer; payee: string; date: string; checkNo: string; lines: readonly { label: string; cents: number }[]; cents: number }) {
  return (
    <div className="text-[9pt]">
      <p className="mb-2 flex justify-between font-semibold"><span>{payer.name} to {payee}</span><span>{printDate(date)} &nbsp; Check {checkNo}</span></p>
      {lines.map((l, i) => <p key={i} className="flex justify-between"><span>{l.label}</span><span className="tabular-nums">{usd(l.cents)}</span></p>)}
      <p className="mt-1 flex justify-between border-t border-black pt-1 font-semibold"><span>Total</span><span className="tabular-nums">{usd(cents)}</span></p>
    </div>
  );
}

const Row = ({ l, strong }: { l: StatementLine; strong?: boolean }) => (
  <tr className={strong ? "border-t border-black font-semibold" : ""}>
    <td className="pr-2">{l.label}</td>
    <td className="text-right tabular-nums">{usd(l.cents)}</td>
    <td className="text-right tabular-nums">{l.ytdCents === null ? "" : usd(l.ytdCents)}</td>
  </tr>
);

/** The itemized pay statement: pay basis, rate, gross, every deduction and the pay period (WAC 296-126-040). */
const hours = (minutes: number) => `${(minutes / 60).toFixed(2)} hours`;

export function StatementBody({ payer, s, paidBy }: { payer: Payer; s: PayStatement; paidBy: string }) {
  return (
    <div className="text-[8.5pt]">
      <p className="flex justify-between font-semibold"><span>{s.name}</span><span>Pay date {printDate(s.payDate)}</span></p>
      <p className="mb-2 flex justify-between"><span>{payer.name}, {payer.address.join(", ")}</span><span>{s.periodText ? `Pay period ${s.periodText}` : "Pay period ______________"}</span></p>
      <div className="grid grid-cols-[3fr_4fr] gap-5">
        <table className="h-fit w-full text-[8.5pt] [&_td+td]:pl-2 [&_th+th]:whitespace-nowrap [&_th+th]:pl-2">
          <thead><tr className="border-b border-black text-left"><th className="whitespace-nowrap font-semibold">Pay basis: hourly</th><th className="text-right font-semibold">Hours</th><th className="text-right font-semibold">Rate</th><th className="text-right font-semibold">Pay</th></tr></thead>
          <tbody>
            {s.basis.map((b) => (
              <tr key={b.label}><td className="whitespace-nowrap">{b.label}</td><td className="text-right tabular-nums">{(b.hundredthHours / 100).toFixed(2)}</td><td className="text-right tabular-nums">{b.rateText ?? "______"}</td><td className="text-right tabular-nums">{b.cents === null ? "" : usd(b.cents)}</td></tr>
            ))}
          </tbody>
        </table>
        <table className="h-fit w-full text-[8.5pt] [&_td+td]:pl-2 [&_th+th]:whitespace-nowrap [&_th+th]:pl-2">
          <thead><tr className="border-b border-black text-left"><th className="whitespace-nowrap font-semibold">Gross pay and deductions</th><th className="text-right font-semibold">This check</th><th className="text-right font-semibold">Year to date</th></tr></thead>
          <tbody><Row l={s.gross} />{s.deductions.map((d) => <Row key={d.label} l={d} />)}<Row l={s.net} strong /></tbody>
        </table>
      </div>
      {s.sick && (
        <p className="mt-2">
          Paid sick leave: {hours(s.sick.earnedMinutes)} earned this period, {hours(s.sick.usedMinutes)} used, {hours(s.sick.availableMinutes)} available to use.
        </p>
      )}
      <p className="mt-2">{paidBy}</p>
    </div>
  );
}

export function StatementSheet({ payer, s, paidBy }: { payer: Payer; s: PayStatement; paidBy: string }) {
  return (
    <Sheet>
      <div className="absolute" style={at(0.6, 0.6, 7.3)}>
        <p className="mb-4 text-[14pt] font-semibold">Pay statement</p>
        <StatementBody payer={payer} s={s} paidBy={paidBy} />
      </div>
    </Sheet>
  );
}

/** Move the print to line up with the stock. Hundredths of an inch. */
export function NudgeFields({ dx, dy }: { dx: number; dy: number }) {
  const input = "mt-1 w-28 rounded-[var(--admin-radius)] border border-[var(--admin-border)] bg-[var(--admin-surface)] px-2 py-1.5 text-sm";
  return (
    <>
      <label className="text-sm">Move right<input name="dx" type="number" min={-50} max={50} defaultValue={dx} className={`block ${input}`} /></label>
      <label className="text-sm">Move down<input name="dy" type="number" min={-50} max={50} defaultValue={dy} className={`block ${input}`} /></label>
    </>
  );
}

export function StockHelp() {
  return (
    <p className="mt-3 text-xs text-[var(--admin-text-muted)]">
      Uses pre-printed business checks for the Timberland main account: letter size, check at the top, two stubs below. Print one on plain paper first and hold it up to a
      real check against a window. If it is off, use the two move boxes: 10 is a tenth of an inch, and a minus number moves it left or up. In the print window choose Letter,
      Actual size (100%), no margins.
    </p>
  );
}
