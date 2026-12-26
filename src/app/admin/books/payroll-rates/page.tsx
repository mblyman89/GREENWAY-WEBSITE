/**
 * src/app/admin/books/payroll-rates/page.tsx   (BA-13)
 *
 * PAYROLL RATES: what is on file for a year, what is missing, and where to type
 * the two rates only Greenway's own notices can supply.
 *
 * Michael, verbatim: "I have the new rates somewhere for esd and lni, I'll find
 * the notices and enter them into the system where they get entered."
 */
import Link from "next/link";

import { RateNoticeForm } from "@/components/admin/payroll/RateNoticeForm";
import { Badge, Card, CardHeader } from "@/components/admin/ui";
import { requireBooksAccess } from "@/lib/accounting/books-access";
import { payDateReadiness } from "@/lib/payroll/net-pay-ui-core";
import { officerCoverageOn } from "@/lib/payroll/officer-coverage-core";
import { loadOfficerCard } from "@/lib/payroll/officer-coverage-store";
import { NOTICE_AGENCIES, NOTICE_SPEC, currentNotices, isNoticeKey, noticeYears, showRate, splitInForce } from "@/lib/payroll/rate-notice-core";
import { loadRateRegistry } from "@/lib/payroll/rate-notice-store";
import { pacificDayKey, pacificToday } from "@/lib/reports/timezone";
import { OfficerCoverageCard } from "./OfficerCoverageCard";

export const dynamic = "force-dynamic";
export const metadata = { title: "Payroll rates | Greenway" };

export default async function PayrollRatesPage({ searchParams }: { searchParams?: Promise<{ year?: string }> }) {
  await requireBooksAccess();
  const loaded = await loadRateRegistry();
  const today = pacificToday();

  if (!loaded.ok) {
    return (
      <div className="space-y-6 p-6">
        <h1 className="text-xl font-semibold text-[var(--admin-text)]">Payroll rates</h1>
        <Card>
          <CardHeader title="The rates could not be read" />
          <p className="mt-2 text-sm text-[var(--admin-danger)]">{loaded.message}</p>
          <p className="mt-2 text-sm text-[var(--admin-text-muted)]">Nothing was changed. Reload the page in a minute.</p>
        </Card>
      </div>
    );
  }

  const officers = await loadOfficerCard();
  const officerCard = officers.ok ? officers.value : { rows: [], people: [], starts: [] };
  const current = currentNotices(loaded.notices);
  const { years, next } = noticeYears(today, current);
  const asked = Number((await searchParams)?.year);
  const year = years.includes(asked) ? asked : next;
  const readiness = payDateReadiness(`${year}-01-01`, loaded.registry);
  const missing = readiness.rates.filter((r) => !r.onFile);
  const mine = missing.filter((r) => isNoticeKey(r.key));
  const published = missing.filter((r) => !isNoticeKey(r.key));

  return (
    <div className="space-y-6 p-6">
      <div>
        <h1 className="text-xl font-semibold text-[var(--admin-text)]">Payroll rates</h1>
        <p className="mt-1 max-w-3xl text-sm text-[var(--admin-text-muted)]">
          Most payroll rates are the same for everybody and are already built in. Two are Greenway&rsquo;s alone: your
          unemployment rate from ESD and your workers&rsquo; compensation rate from L&I. Each December both agencies mail
          a notice. Type them in here once and every pay run and Washington return for that year uses them.
        </p>
      </div>

      <Card accent={readiness.canRun ? "green" : "orange"}>
        <CardHeader
          title={readiness.canRun ? `${year} is ready: every rate is on file` : `${year} is not ready: ${missing.length} ${missing.length === 1 ? "rate is" : "rates are"} missing`}
          subtitle={
            readiness.canRun
              ? "Pay runs dated in this year can be calculated."
              : "Pay runs dated in this year stop until these are on file. Last year's rate is never reused."
          }
          action={
            <div className="flex gap-2 text-sm">
              {years.map((y) => (
                <Link key={y} href={`/admin/books/payroll-rates?year=${y}`} className={y === year ? "font-semibold text-[var(--admin-text)]" : "text-[var(--admin-text-muted)] underline"}>
                  {y}
                </Link>
              ))}
            </div>
          }
        />
        {mine.length > 0 ? (
          <p className="mt-3 text-sm text-[var(--admin-text)]">
            <b>What to do:</b> type in the notice below for: {mine.map((r) => r.label).join(", ")}.
          </p>
        ) : null}
        {published.length > 0 ? (
          <p className="mt-3 text-sm text-[var(--admin-text)]">
            <b>Not yours to type:</b> {published.map((r) => r.label).join(", ")}. These are published for everyone; ask your
            developer to add the {year} figures from the official source.
          </p>
        ) : null}
        {readiness.canRun ? (
          <p className="mt-3 text-sm">
            <Link href="/admin/books/pay-run" className="text-emerald-300 underline">Next: open the Pay run &rarr;</Link>
          </p>
        ) : null}
      </Card>

      {NOTICE_AGENCIES.map((agency) => (
        <RateNoticeForm
          key={`${agency}-${year}`}
          agency={agency}
          years={years}
          defaultYear={year}
          onFile={current.filter((n) => n.agency === agency)}
          priorSplits={Object.fromEntries(years.map((y) => [y, splitInForce(loaded.registry, agency, y - 1)]))}
          disabledReason={loaded.note}
        />
      ))}

      <Card>
        <CardHeader title="Are your officers covered by state unemployment?" subtitle="Only ESD can say. It changes one tax on the officers' own checks." />
        <OfficerCoverageCard card={officerCard} problem={officers.ok ? null : `This could not be read, so nothing can be saved: ${officers.error}`} now={officerCoverageOn(officerCard.rows, officerCard.starts[0] ?? today)} today={today} />
      </Card>

      <Card>
        <CardHeader title="Notices on file" subtitle="Nothing is ever overwritten. A correction is added on top and the old figure is kept." />
        {loaded.notices.length === 0 ? (
          <p className="mt-3 text-sm text-[var(--admin-text-muted)]">None yet.</p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs text-[var(--admin-text-faint)]">
                <tr>
                  <th className="py-1 pr-4">Notice</th>
                  <th className="py-1 pr-4">Year</th>
                  <th className="py-1 pr-4">Parts</th>
                  <th className="py-1 pr-4">Total</th>
                  <th className="py-1 pr-4">Notice date</th>
                  <th className="py-1 pr-4">Entered</th>
                  <th className="py-1">Status</th>
                </tr>
              </thead>
              <tbody>
                {loaded.notices.map((n) => {
                  const live = current.some((c) => c.agency === n.agency && c.rateYear === n.rateYear && c.revision === n.revision);
                  return (
                    <tr key={`${n.agency}-${n.rateYear}-${n.revision}`} className="border-t border-[var(--admin-border)] align-top">
                      <td className="py-2 pr-4">{NOTICE_SPEC[n.agency].agencyName}</td>
                      <td className="py-2 pr-4">{n.rateYear}</td>
                      <td className="py-2 pr-4">{showRate(n.agency, n.partA)} + {showRate(n.agency, n.partB)}</td>
                      <td className="py-2 pr-4">{showRate(n.agency, n.totalRate)}</td>
                      <td className="py-2 pr-4">{n.noticeDate}</td>
                      <td className="py-2 pr-4">{pacificDayKey(n.enteredAt)}</td>
                      <td className="py-2">
                        <Badge tone={live ? "green" : "neutral"}>{live ? "In use" : "Replaced"}</Badge>
                        {n.correctionReason ? <p className="mt-1 text-xs text-[var(--admin-text-muted)]">Correction: {n.correctionReason}</p> : null}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
