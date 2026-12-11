import { requirePermission } from "@/lib/auth/session";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { Breadcrumbs, HelpPanel } from "@/components/admin/ux";
import { TaxSettingsForm } from "@/components/admin/settings/TaxSettingsForm";
import { getBoRates, getTaxSettings } from "@/lib/reports/tax";
import { BoRatesForm } from "@/components/admin/settings/BoRatesForm";
import { getTaxCategoryRules } from "@/lib/admin/settings-store";

export const dynamic = "force-dynamic";

export default async function TaxSettingsPage() {
  await requirePermission("settings.manage");
  const [settings, rules, bo] = await Promise.all([
    getTaxSettings().catch(() => null),
    getTaxCategoryRules(),
    getBoRates(),
  ]);

  const resolved =
    settings ?? {
      exciseRateBps: 3700,
      stateSalesRateBps: 650,
      localSalesRateBps: 280,
      medicalEndorsement: false,
      taxBaseMode: "tax_inclusive" as const, // GW-010: matches DEFAULT_TAX_SETTINGS (line prices ARE inclusive)
    };

  return (
    <div>
      <AdminPageHeader
        title="Tax settings"
        subtitle="Excise, sales and B&O tax rates, and which categories are cannabis."
        breadcrumbs={
          <Breadcrumbs items={[{ label: "Settings", href: "/admin/settings" }, { label: "Tax" }]} />
        }
        help={
          <HelpPanel
            id="tax-settings"
            title="How tax settings work"
            steps={[
              "Cannabis excise applies only to categories marked as cannabis below.",
              "Sales tax (state + local) applies to everything sold.",
              "Medical endorsement enables the medical exemption path.",
              "These rates drive the POS tax engine and every tax report.",
            ]}
          >
            <p>Enter rates as percentages (e.g. 37 for 37%). Changes are recorded in the activity log.</p>
          </HelpPanel>
        }
      />
      <div className="px-5 py-6 sm:px-8">
        <div className="space-y-5">
          <TaxSettingsForm settings={resolved} rules={rules} />
          <BoRatesForm retailing={bo.rates.retailing} service={bo.rates.service_and_other} fromDefaults={bo.fromDefaults} />
        </div>
      </div>
    </div>
  );
}
