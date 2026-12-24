/**
 * src/app/admin/books/payroll-payments/page.tsx   (BA-14)
 *
 * PAYROLL PAYMENTS: what each payday left owing, when it is due, and which bank
 * line paid it.
 *
 * Michael, verbatim: "If a task is lingering, help me fix it. Tell me where I
 * need to go, what I need to do and why."
 */
import Link from "next/link";

import { PayrollPaymentForm } from "@/components/admin/payroll/PayrollPaymentForm";
import { Badge, Card, CardHeader } from "@/components/admin/ui";
import { DisclosurePanel } from "@/components/admin/ui/DisclosurePanel";
import { requireBooksAccess } from "@/lib/accounting/books-access";
import { formatCents } from "@/lib/payroll/payroll-deposit-schedule-core";
import { KIND_SPEC, SAGE_TARGET, openObligations, type Obligation, type ObligationStatus } from "@/lib/payroll/payroll-payment-core";
import { loadPayrollPaymentScreen, type WaitingLine } from "@/lib/payroll/payroll-payment-store";

export const dynamic = "force-dynamic";
export const metadata = { title: "Payroll payments | Greenway" };

const STATUS: Record<ObligationStatus, { text: string; tone: "danger" | "gold" | "neutral" | "green" }> = {
  late: { text: "Late", tone: "danger" },
  due: { text: "To pay", tone: "gold" },
  building: { text: "Still adding up", tone: "neutral" },
  paid: { text: "Paid", tone: "green" },
};
const MUTED = "text-sm text-[var(--admin-text-muted)]";
const LINK = "text-emerald-300 underline";

export default async function PayrollPaymentsPage() {
  await requireBooksAccess();
  const loaded = await loadPayrollPaymentScreen();

  if (!loaded.ok) {
    return (
      <Shell>
        <Card>
          <CardHeader title="The payroll payments could not be read" />
          <p className="mt-2 text-sm text-[var(--admin-danger)]">{loaded.error}</p>
          <p className={`mt-2 ${MUTED}`}>Nothing was changed. Reload the page in a minute.</p>
        </Card>
      </Shell>
    );
  }

  const { obligations, payments, waiting, otherChecks, runs } = loaded.value;
  const open = openObligations(obligations);
  const toDo = [...open.late, ...open.due];
  const paid = obligations.filter((o) => o.status === "paid");
  const recorded = [...payments].sort((a, b) => b.date.localeCompare(a.date));

  return (
    <Shell>
      <Card accent={open.late.length > 0 ? "orange" : toDo.length > 0 ? "gold" : "green"}>
        <CardHeader
          title={
            open.late.length > 0
              ? `${open.late.length} ${open.late.length === 1 ? "payment is" : "payments are"} late or not recorded`
              : toDo.length > 0
                ? `Next: ${KIND_SPEC[toDo[0].kind].label}, due ${toDo[0].dueDate}`
                : "Nothing to pay right now"
          }
          subtitle={runs.length === 0 ? "No 2027 pay run is in the books yet. This fills in when you post the first one." : "Soonest first. A payment stays here until its bank line is recorded."}
        />
        {runs.length === 0 ? (
          <p className="mt-3 text-sm">
            <Link href="/admin/books/pay-run" className={LINK}>Open the Pay run &rarr;</Link>
          </p>
        ) : null}
        <ul className="mt-3 space-y-3">
          {toDo.map((o) => (
            <Owed key={o.id} o={o} />
          ))}
        </ul>
        {toDo.length > 0 ? <p className={`mt-3 ${MUTED}`}>Already paid it? The bank line shows up below within a day or two. Record it there and it leaves this list.</p> : null}
      </Card>

      <Card>
        <CardHeader title={`Bank lines to record (${waiting.length})`} subtitle="Money that left checking and looks like payroll. Say what each one was for. It is saved as a draft." />
        {waiting.length === 0 ? <p className={`mt-3 ${MUTED}`}>None waiting.</p> : <Lines lines={waiting} />}
      </Card>

      {otherChecks.length > 0 ? (
        <DisclosurePanel icon="🧾" title={`Other paper checks (${otherChecks.length})`} subtitle="Only if one of these was a paycheck or a payroll tax">
          <div className="p-4">
            <p className={MUTED}>
              These do not match a paycheck. If one is an ordinary bill, code it on <Link href="/admin/books/bank" className={LINK}>Bank</Link> instead.
            </p>
            <Lines lines={otherChecks} />
          </div>
        </DisclosurePanel>
      ) : null}

      {open.building.length > 0 ? (
        <Card>
          <CardHeader title="Still adding up this quarter" subtitle="Nothing to pay yet. Each payday adds to these until the quarter ends." />
          <ul className="mt-3 space-y-2 text-sm">
            {open.building.map((o) => (
              <li key={o.id} className="flex flex-wrap justify-between gap-2">
                <span>{KIND_SPEC[o.kind].label}, {o.forWhat}</span>
                <span className="text-[var(--admin-text-muted)]">{formatCents(o.remainingCents)} so far, due {o.dueDate}</span>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      <Card>
        <CardHeader title={`Recorded (${recorded.length})`} subtitle="Every payment recorded so far, newest first." />
        {recorded.length === 0 ? (
          <p className={`mt-3 ${MUTED}`}>None yet.</p>
        ) : (
          <ul className="mt-3 space-y-3 text-sm">
            {recorded.map((p) => {
              const late = paid.find((o) => o.kind === p.kind && o.target === p.target)?.paidLate === true;
              return (
                <li key={`${p.kind}-${p.transactionId}`} className="border-t border-[var(--admin-border)] pt-3 first:border-0 first:pt-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span>{p.date}</span>
                    <b>{formatCents(p.towardCents + p.penaltyCents)}</b>
                    <Badge tone={p.status === "posted" ? "green" : "gold"}>{p.status === "posted" ? "In the books" : "Waiting for approval"}</Badge>
                    {late ? <Badge tone="orange">Paid after the due date</Badge> : null}
                  </div>
                  <p className="text-[var(--admin-text-muted)]">
                    {p.memo}
                    {p.penaltyCents > 0 ? `. Includes ${formatCents(p.penaltyCents)} penalty or interest` : ""}
                    {p.target === SAGE_TARGET ? ". Not counted on a 2027 return" : ""}
                  </p>
                </li>
              );
            })}
          </ul>
        )}
        {recorded.length > 0 ? (
          <p className={`mt-3 ${MUTED}`}>
            Recorded one wrong? If it is still waiting, open it in <Link href="/admin/books/drafts" className={LINK}>Waiting to Post</Link> and
            discard it. If it is already posted, reverse it on <Link href="/admin/books/periods?tab=reverse" className={LINK}>Periods</Link> and
            approve the reversal. The bank line comes back to this page.
          </p>
        ) : null}
        {recorded.some((p) => p.status !== "posted") ? (
          <p className="mt-3 text-sm">
            <Link href="/admin/books/drafts" className={LINK}>Next: approve the drafts &rarr;</Link>
          </p>
        ) : null}
      </Card>
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="space-y-6 p-6">
      <div>
        <h1 className="text-xl font-semibold text-[var(--admin-text)]">Payroll payments</h1>
        <p className={`mt-1 max-w-3xl ${MUTED}`}>
          A pay run says what you owe your staff, the IRS and the state. This page tells you when each one is due, and
          marks it paid when you match the bank line. Pay runs before 2027 were Sage&rsquo;s: when you pay the last 2026
          taxes in January and February, choose &ldquo;for 2026 pay that Sage ran&rdquo;.
        </p>
      </div>
      {children}
    </div>
  );
}

function Owed({ o }: { o: Obligation }) {
  const spec = KIND_SPEC[o.kind];
  return (
    <li className="rounded-[var(--admin-radius)] border border-[var(--admin-border)] p-4 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone={STATUS[o.status].tone}>{STATUS[o.status].text}</Badge>
        <b>{spec.label}</b>
        <span className="text-[var(--admin-text-muted)]">{o.forWhat}</span>
        <span className="ml-auto font-semibold">{formatCents(o.remainingCents)}</span>
      </div>
      <p className="mt-2">
        <b>Due {o.dueDate}.</b> {spec.how}
        {o.kind === "net_pay" ? <> <Link href="/admin/payroll" className={LINK}>Open direct deposit</Link></> : null}
      </p>
      <p className="mt-1 text-[var(--admin-text-muted)]"><b>Why:</b> {spec.why}</p>
      {o.owedCents !== o.remainingCents ? <p className="mt-1 text-[var(--admin-text-muted)]">{formatCents(o.owedCents - o.remainingCents)} of {formatCents(o.owedCents)} is already recorded.</p> : null}
      {o.note ? <p className="mt-1 text-[var(--admin-text-muted)]">{o.note}</p> : null}
    </li>
  );
}

function Lines({ lines }: { lines: readonly WaitingLine[] }) {
  return (
    <ul className="mt-3 space-y-4">
      {lines.map(({ line, suggestion, choices }) => (
        <li key={line.transactionId} className="rounded-[var(--admin-radius)] border border-[var(--admin-border)] p-4 text-sm">
          <div className="flex flex-wrap gap-2">
            <span>{line.date}</span>
            <b>{line.name ?? "No name from the bank"}</b>
            <span className="ml-auto font-semibold">{formatCents(line.amountCents)}</span>
          </div>
          {suggestion ? <p className="mt-1 text-[var(--admin-text-muted)]">{suggestion.why}</p> : null}
          {choices.length === 0 ? (
            <p className="mt-2">Nothing here can be paid by this line yet. Post the pay run it belongs to first, then come back.</p>
          ) : (
            <PayrollPaymentForm
              transactionId={line.transactionId}
              what={`${line.date}, ${line.name ?? "bank line"}, ${formatCents(line.amountCents)}`}
              choices={choices}
              suggestedId={suggestion?.obligationId ?? null}
            />
          )}
        </li>
      ))}
    </ul>
  );
}
