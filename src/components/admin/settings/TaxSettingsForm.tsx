"use client";

/**
 * TaxSettingsForm (Slice 63, GW-067) — SHOWS the excise and sales tax rates in
 * force today, and edits how stored prices relate to tax plus the per-category
 * cannabis (excise-eligible) rules in tax_category_rules.
 *
 * The rates are not typed here any more. They come from the dated schedule
 * (src/lib/tax/sales-tax-schedule-core.ts) that the register itself uses, so
 * the change to 9.4% on 1/1/2027 needs nobody at a keyboard at midnight and
 * this screen can never disagree with what customers are charged.
 */
import { useTransition } from "react";
import { Button, Card, CardHeader, Field, Select } from "@/components/admin/ui";
import { useToast } from "@/components/admin/ux";
import { saveTaxSettingsAction, saveTaxCategoryRulesAction } from "@/app/admin/settings/actions";
import type { TaxSettings } from "@/lib/reports/tax";
import type { TaxCategoryRule } from "@/lib/admin/settings-store";

function bpsToPct(bps: number): string {
  return (bps / 100).toString();
}

export function TaxSettingsForm({
  settings,
  rules,
  nextSalesTax,
}: {
  settings: TaxSettings;
  rules: TaxCategoryRule[];
  /** The next scheduled sales tax change, if one is on file. */
  nextSalesTax: { day: string; text: string } | null;
}) {
  const { toast } = useToast();
  const [pendingRates, startRates] = useTransition();
  const [pendingRules, startRules] = useTransition();

  function onSaveMode(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    startRates(async () => {
      const res = await saveTaxSettingsAction(fd);
      toast(
        res.ok
          ? { tone: "success", message: "Tax settings saved." }
          : { tone: "error", message: res.error ?? "Couldn't save the tax settings." },
      );
    });
  }

  function onSaveRules(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    startRules(async () => {
      const res = await saveTaxCategoryRulesAction(fd);
      toast(
        res.ok
          ? { tone: "success", message: "Category rules saved." }
          : { tone: "error", message: res.error ?? "Couldn't save category rules." },
      );
    });
  }

  return (
    <div className="space-y-5">
      <form onSubmit={onSaveMode}>
        <Card>
          <CardHeader
            title="Tax rates"
            subtitle="What the register charges today. These change by themselves on the day the law says; there is nothing to type."
          />
          <div className="grid gap-4 p-5 pt-0 sm:grid-cols-2">
            <dl className="grid gap-3 text-sm sm:col-span-2 sm:grid-cols-4">
              {[
                { label: "Cannabis excise", value: settings.exciseRateBps, hint: "Cannabis only. RCW 69.50.535." },
                { label: "State sales tax", value: settings.stateSalesRateBps, hint: "Everything sold." },
                { label: "Local sales tax", value: settings.localSalesRateBps, hint: "Port Orchard, DOR code 1802." },
                { label: "Total sales tax", value: settings.stateSalesRateBps + settings.localSalesRateBps, hint: "State + local." },
              ].map((r) => (
                <div key={r.label} className="rounded-[var(--admin-radius)] border border-[var(--admin-border)] bg-[var(--admin-surface-2)] px-3 py-2">
                  <dt className="text-xs text-[var(--admin-text-faint)]">{r.label}</dt>
                  <dd className="text-lg font-bold text-[var(--admin-text)]">{bpsToPct(r.value)}%</dd>
                  <dd className="text-xs text-[var(--admin-text-faint)]">{r.hint}</dd>
                </div>
              ))}
            </dl>
            {nextSalesTax ? (
              <p className="text-sm text-[var(--admin-text)] sm:col-span-2">
                Sales tax becomes <strong>{nextSalesTax.text}</strong> on <strong>{nextSalesTax.day}</strong>. The register switches
                by itself at midnight. Sales made before then keep the old rate, even if they are refunded or reprinted later.
              </p>
            ) : null}
            <Field
              label="How stored prices relate to tax"
              help="This store's card prices are tax-INCLUSIVE (out-the-door) — keep Tax-inclusive unless the pricing model itself changes."
            >
              <Select name="taxBaseMode" defaultValue={settings.taxBaseMode}>
                <option value="tax_inclusive">Tax-inclusive (this store&apos;s pricing)</option>
                <option value="pre_tax">Pre-tax</option>
                <option value="auto">Auto-detect (legacy)</option>
              </Select>
            </Field>
            {/* Slice A-06 (OD-40): read-only here. The one switch lives on /admin/medical. */}
            <div className="flex flex-wrap items-center gap-2 text-sm text-[var(--admin-text)] sm:col-span-2">
              <input
                type="checkbox"
                checked={settings.medicalEndorsement}
                disabled
                readOnly
                aria-label="Store holds a DOH medical endorsement (read-only)"
                className="accent-[var(--admin-accent)]"
              />
              <span>
                Store holds a DOH <strong>medical endorsement</strong>:{" "}
                <strong>{settings.medicalEndorsement ? "Yes" : "No"}</strong>. Set it on the{" "}
                <a href="/admin/medical#endorsement" className="underline">
                  Medical page
                </a>{" "}
                (owner only).
              </span>
            </div>
          </div>
          <div className="flex items-center justify-end border-t border-[var(--admin-border)] px-5 py-3">
            <Button type="submit" disabled={pendingRates}>
              {pendingRates ? "Saving…" : "Save"}
            </Button>
          </div>
        </Card>
      </form>

      <form onSubmit={onSaveRules}>
        <Card>
          <CardHeader
            title="Which categories are cannabis?"
            subtitle="Checked categories are subject to the 37% excise tax. Uncheck accessories, paraphernalia, and merchandise (sales tax only)."
          />
          {rules.length === 0 ? (
            <p className="px-5 pb-5 text-sm text-[var(--admin-text-faint)]">
              No category rules found. They are seeded by the tax migration.
            </p>
          ) : (
            <>
              <div className="grid gap-2 p-5 pt-0 sm:grid-cols-2 lg:grid-cols-3">
                {rules.map((r) => (
                  <label
                    key={r.category}
                    className="flex items-center gap-2 rounded-[var(--admin-radius)] border border-[var(--admin-border)] bg-[var(--admin-surface-2)] px-3 py-2 text-sm text-[var(--admin-text)]"
                  >
                    <input
                      type="checkbox"
                      name="cannabis"
                      value={r.category}
                      defaultChecked={r.isCannabis}
                      className="accent-[var(--admin-accent)]"
                    />
                    <span className="capitalize">{r.category.replace(/-/g, " ")}</span>
                  </label>
                ))}
              </div>
              <div className="flex justify-end border-t border-[var(--admin-border)] px-5 py-3">
                <Button type="submit" disabled={pendingRules}>
                  {pendingRules ? "Saving…" : "Save category rules"}
                </Button>
              </div>
            </>
          )}
        </Card>
      </form>
    </div>
  );
}
