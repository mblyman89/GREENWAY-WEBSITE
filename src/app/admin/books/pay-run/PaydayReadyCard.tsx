/** GW-104: what is left before the next payday. All rules are in payday-ready-core.ts. */
import Link from "next/link";

import { Badge, Card, CardHeader } from "@/components/admin/ui";
import { paydayHeadline, type PaydayItem } from "@/lib/payroll/payday-ready-core";
import type { loadNextPaydayReady } from "@/lib/payroll/payday-ready-store";

const MARK: Record<PaydayItem["state"], { tone: "green" | "gold" | "danger" | "neutral"; word: string }> = {
  done: { tone: "green", word: "Done" },
  stop: { tone: "danger", word: "Do this" },
  unknown: { tone: "danger", word: "Not checked" },
  soon: { tone: "gold", word: "Soon" },
  later: { tone: "neutral", word: "Not yet" },
};

export function PaydayReadyCard({ load }: { load: Awaited<ReturnType<typeof loadNextPaydayReady>> }) {
  if (!load.ok) {
    return (
      <Card>
        <CardHeader title="The payday checklist could not be read" />
        <p role="alert" className="text-sm text-[var(--admin-danger)]">{load.message}</p>
      </Card>
    );
  }
  if (!load.value) return null;
  const { items, payDate } = load.value;
  const head = paydayHeadline(items, payDate);
  return (
    <Card>
      <CardHeader title={head.text} subtitle="Checked against your records each time this page opens." />
      <ul className="mt-2 divide-y divide-white/8">
        {items.map((i) => (
          <li key={i.id} className="flex items-start justify-between gap-4 py-3">
            <div>
              <Link href={i.href} className="text-sm font-semibold text-[var(--admin-accent)] hover:underline">{i.title}</Link>
              <p className="text-sm text-[var(--admin-text-muted)]">{i.detail}</p>
            </div>
            <Badge tone={MARK[i.state].tone}>{MARK[i.state].word}</Badge>
          </li>
        ))}
      </ul>
    </Card>
  );
}
