/**
 * /admin/books/reports/csv?report=pl_by_month|pl_compare|s280e|cash_flow|ap_aging|unpaid_bills|vendor_balance|sales_summary|discounts|sales_by_category|tax_liability|receivables|purchase_journal|vendor_ledger|payment_history|journal|vendor_1099|budget|cogs_both_ways|income_statement|balance_sheet&from&to[&kind&q][&compare=prior_year]
 *
 * Read-only CSV downloads for the P5 reports (bible 16 §16.9: same toolbar,
 * CSV + print). Builds exactly the same figures as the screens. No writes.
 */
import { requireBooksAccess } from "@/lib/accounting/books-access";
import { pacificToday } from "@/lib/reports/timezone";
import { reportEntity, resolveAsOf, resolvePeriod, formatPeriodLabel } from "@/lib/accounting/reports/report-period-core";
import { atmActivityToCsv, buildAtmActivity, defaultAtmGroupBy } from "@/lib/accounting/reports/atm-activity-core";
import { loadAtmActivity } from "@/lib/accounting/reports/atm-activity-store";
import {
  build280eSummary,
  buildPlColumns,
  changeTenthsPct,
  comparisonColumns,
  centsToCsv,
  monthColumns,
  plColumnsToCsv,
  s280eToCsv,
} from "@/lib/accounting/reports/pl-columns-core";
import { loadPlSource } from "@/lib/accounting/reports/pl-columns-store";
import { buildCashFlow, cashFlowToCsv } from "@/lib/accounting/reports/cash-flow-core";
import { loadCashFlowSource } from "@/lib/accounting/reports/cash-flow-store";
import { agingToCsv, buildOpenBills, unpaidBillsToCsv, vendorBalances, vendorBalanceToCsv } from "@/lib/accounting/reports/ap-core";
import { loadApLines } from "@/lib/accounting/reports/ap-store";
import {
  buildReceivablesAging,
  buildSalesByCategory,
  buildSalesSummary,
  buildTaxLiability,
  receivablesToCsv,
  RECEIVABLE_ACCOUNTS,
  salesByCategoryToCsv,
  salesSummaryToCsv,
  TAX_ACCOUNTS,
  taxLiabilityToCsv,
} from "@/lib/accounting/reports/sales-core";
import { loadBalanceLines, loadSalesSource } from "@/lib/accounting/reports/sales-store";
import {
  buildPaymentHistory,
  buildPurchaseHistory,
  buildVendorLedger,
  journalReportToCsv,
  paymentHistoryToCsv,
  paymentLinesOnly,
  purchaseHistoryToCsv,
  vendorLedgerToCsv,
} from "@/lib/accounting/reports/history-core";
import { loadHistoryLines, loadPaymentFacts } from "@/lib/accounting/reports/history-store";
import { buildVendor1099, parsePayeeSettings, vendor1099ToCsv } from "@/lib/accounting/reports/vendor-1099-core";
import { budgetToCsv, buildBudgetReport, parseBudgetYear } from "@/lib/accounting/reports/budget-core";
import { readBooksSetting } from "@/lib/accounting/books-settings-store";

import { buildCogsBothWays, cogsBothWaysToCsv } from "@/lib/accounting/reports/cogs-both-ways-core";
import { ENTITY_LABELS, isEntityCode } from "@/lib/accounting/ledger-store";
import { loadFactsOnFile, loadFinancialStatementSource, loadNonCurrentAccountCodes } from "@/lib/accounting/financial-statements-store";
import { buildFsScreen, statementsToCsv } from "@/lib/accounting/financial-statements-ui-core";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function csvResponse(body: string, name: string): Response {
  return new Response(body, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="${name}"`,
      "cache-control": "no-store",
    },
  });
}

export async function GET(request: Request) {
  await requireBooksAccess();
  const url = new URL(request.url);
  const sp = Object.fromEntries(url.searchParams.entries());
  const report = sp.report ?? "";
  // ATM-R1: these four may read the ATM business's books (?entity=atm); every
  // other report is a store report and always reads the store's books.
  const SWITCHABLE = new Set(["pl_by_month", "pl_compare", "cash_flow", "journal"]);
  const entity = SWITCHABLE.has(report) ? reportEntity(sp.entity) : "greenway";
  const stampEntity = entity === "atm" ? "atm_" : "";
  const period = resolvePeriod(pacificToday(), sp);
  const label = formatPeriodLabel(period.from, period.to);
  const stamp = `${period.from}_to_${period.to}`;

  if (report === "pl_by_month") {
    const src = await loadPlSource(entity, period.from, period.to);
    if (!src.ok) return new Response("The books could not be read. Try again.", { status: 503 });
    const r = buildPlColumns({ lines: src.lines, accounts: src.accounts, columns: monthColumns(period.from, period.to), totalSpan: { from: period.from, to: period.to } });
    return csvResponse(plColumnsToCsv(r, { title: "Profit & Loss by Month", periodLabel: label, showTotal: true }), `${stampEntity}pl-by-month_${stamp}.csv`);
  }

  if (report === "pl_compare") {
    const mode = sp.compare === "prior_year" ? "prior_year" : "prior_period";
    const cols = comparisonColumns(period.from, period.to, mode, "This period");
    const [cur, cmp] = cols;
    const src = await loadPlSource(entity, cmp.from < cur.from ? cmp.from : cur.from, cur.to > cmp.to ? cur.to : cmp.to);
    if (!src.ok) return new Response("The books could not be read. Try again.", { status: 503 });
    const r = buildPlColumns({ lines: src.lines, accounts: src.accounts, columns: cols, totalSpan: { from: cur.from, to: cur.to } });
    const body = plColumnsToCsv(r, {
      title: "Profit & Loss Comparison",
      periodLabel: label,
      showTotal: false,
      extra: [
        { label: "$ Change", value: (row) => centsToCsv(row.cents[0] - row.cents[1]) },
        {
          label: "% Change",
          value: (row) => {
            const t = changeTenthsPct(row.cents[0], row.cents[1]);
            return t === null ? "" : (t / 10).toFixed(1);
          },
        },
      ],
    });
    return csvResponse(body, `${stampEntity}pl-compare_${stamp}.csv`);
  }

  if (report === "s280e") {
    const src = await loadPlSource(entity, period.from, period.to);
    if (!src.ok) return new Response("The books could not be read. Try again.", { status: 503 });
    const pl = buildPlColumns({ lines: src.lines, accounts: src.accounts, columns: [{ key: "p", label: "Period", from: period.from, to: period.to }], totalSpan: { from: period.from, to: period.to } });
    return csvResponse(s280eToCsv(build280eSummary(pl, src.accounts), label), `280e-summary_${stamp}.csv`);
  }

  if (report === "cogs_both_ways") {
    const src = await loadPlSource("greenway", period.from, period.to);
    if (!src.ok) return new Response("The books could not be read. Try again.", { status: 503 });
    return csvResponse(cogsBothWaysToCsv(buildCogsBothWays({ lines: src.lines, accounts: src.accounts, from: period.from, to: period.to }), label), `cogs-both-ways_${stamp}.csv`);
  }

  if (report === "income_statement" || report === "balance_sheet") {
    const books = sp.entity && isEntityCode(sp.entity) ? sp.entity : "greenway";
    const [src, factsOnFile, nonCurrentAccountCodes] = await Promise.all([
      loadFinancialStatementSource(books, period.from, period.to),
      loadFactsOnFile(),
      loadNonCurrentAccountCodes(),
    ]);
    if (src.refusal) return new Response("The books could not be read. Try again.", { status: 503 });
    const screen = buildFsScreen({ ...src, entityCode: books, fromDate: period.from, toDate: period.to, nonCurrentAccountCodes, factsOnFile });
    const which = report === "income_statement" ? "income" : "balance";
    const body = statementsToCsv(screen, which, ENTITY_LABELS[books]);
    if (!body) return new Response("This statement cannot be produced yet. Open it on the screen to see why.", { status: 409 });
    return csvResponse(body, `${which === "income" ? "income-statement" : "balance-sheet"}_${books}_${period.to}.csv`);
  }

  if (report === "cash_flow") {
    const src = await loadCashFlowSource(entity, period.to);
    if (!src.ok) return new Response("The books could not be read. Try again.", { status: 503 });
    const r = buildCashFlow({ lines: src.lines, accounts: src.accounts, from: period.from, to: period.to });
    return csvResponse(cashFlowToCsv(r, label), `${stampEntity}cash-flow_${stamp}.csv`);
  }

  if (report === "ap_aging" || report === "unpaid_bills") {
    const asOf = resolveAsOf(pacificToday(), sp).to;
    const src = await loadApLines(entity, asOf);
    if (!src.ok) return new Response("The books could not be read. Try again.", { status: 503 });
    const r = buildOpenBills(src.lines, asOf);
    const asOfLabel = `As of ${formatPeriodLabel(asOf, asOf).split(" – ")[1]}`;
    return report === "ap_aging"
      ? csvResponse(agingToCsv(r, asOfLabel), `ap-aging_${asOf}.csv`)
      : csvResponse(unpaidBillsToCsv(r, asOfLabel), `unpaid-bills_${asOf}.csv`);
  }

  if (report === "vendor_balance") {
    const src = await loadApLines(entity, period.to);
    if (!src.ok) return new Response("The books could not be read. Try again.", { status: 503 });
    return csvResponse(vendorBalanceToCsv(vendorBalances(src.lines, period.from, period.to), label), `vendor-balance_${stamp}.csv`);
  }

  if (report === "sales_summary" || report === "discounts" || report === "sales_by_category") {
    const src = await loadSalesSource(entity, period.from, period.to);
    if (!src.ok) return new Response("The books could not be read. Try again.", { status: 503 });
    if (report === "sales_by_category") {
      return csvResponse(salesByCategoryToCsv(buildSalesByCategory(src.lines, period.from, period.to), label), `sales-by-category_${stamp}.csv`);
    }
    const groupBy = sp.by === "day" || sp.by === "month" ? sp.by : undefined;
    const s = buildSalesSummary({ lines: src.lines, orders: src.orders, from: period.from, to: period.to, groupBy });
    return csvResponse(salesSummaryToCsv(s, label), `${report === "discounts" ? "discounts" : "sales-summary"}_${stamp}.csv`);
  }

  if (report === "tax_liability") {
    const src = await loadBalanceLines(entity, TAX_ACCOUNTS.map((a) => a.code), period.to);
    if (!src.ok) return new Response("The books could not be read. Try again.", { status: 503 });
    return csvResponse(taxLiabilityToCsv(buildTaxLiability(src.lines, period.from, period.to), label), `tax-liability_${stamp}.csv`);
  }

  if (report === "receivables") {
    const asOf = resolveAsOf(pacificToday(), sp).to;
    const src = await loadBalanceLines(entity, RECEIVABLE_ACCOUNTS.map((a) => a.code), asOf);
    if (!src.ok) return new Response("The books could not be read. Try again.", { status: 503 });
    const asOfLabel = `As of ${formatPeriodLabel(asOf, asOf).split(" – ")[1]}`;
    return csvResponse(receivablesToCsv(buildReceivablesAging(src.lines, asOf), asOfLabel), `receivables_${asOf}.csv`);
  }

  if (report === "purchase_journal" || report === "payment_history" || report === "journal") {
    const src = await loadHistoryLines(entity, period.from, period.to);
    if (!src.ok) return new Response("The books could not be read. Try again.", { status: 503 });
    if (report === "purchase_journal") return csvResponse(purchaseHistoryToCsv(buildPurchaseHistory(src.lines, period.from, period.to), label), `purchase-history_${stamp}.csv`);
    if (report === "payment_history") {
      const lines = paymentLinesOnly(src.lines);
      const facts = lines.length ? await loadPaymentFacts(entity, lines) : { refs: {}, cleared: {} };
      return csvResponse(paymentHistoryToCsv(buildPaymentHistory(lines, period.from, period.to, facts), label), `payment-history_${stamp}.csv`);
    }
    const kind = (sp.kind ?? "").trim() || null;
    const q = (sp.q ?? "").trim().slice(0, 80) || null;
    return csvResponse(journalReportToCsv(src.lines, { from: period.from, to: period.to, kind, q }, label), `${stampEntity}journal_${stamp}.csv`);
  }

  if (report === "budget") {
    const year = Number(period.from.slice(0, 4));
    const [src, set] = await Promise.all([loadPlSource("greenway", period.from, period.to), readBooksSetting(`books_budget_${year}`, `the ${year} budget`, parseBudgetYear)]);
    if (!src.ok || !set.ok) return new Response("The books could not be read. Try again.", { status: 503 });
    return csvResponse(budgetToCsv(buildBudgetReport({ lines: src.lines, accounts: src.accounts, budget: set.value, from: period.from, to: period.to }), label), `budget-vs-actual_${stamp}.csv`);
  }

  if (report === "vendor_1099") {
    const [src, set] = await Promise.all([loadHistoryLines("greenway", period.from, period.to), readBooksSetting("books_1099_payees", "your 1099 answers", parsePayeeSettings)]);
    if (!src.ok || !set.ok) return new Response("The books could not be read. Try again.", { status: 503 });
    return csvResponse(vendor1099ToCsv(buildVendor1099({ lines: src.lines, from: period.from, to: period.to, settings: set.value }), label), `1099-vendor-totals_${stamp}.csv`);
  }

  if (report === "vendor_ledger") {
    const src = await loadApLines(entity, period.to);
    if (!src.ok) return new Response("The books could not be read. Try again.", { status: 503 });
    return csvResponse(vendorLedgerToCsv(buildVendorLedger(src.lines, period.from, period.to), label), `vendor-ledger_${stamp}.csv`);
  }

  if (report === "atm_activity") {
    const src = await loadAtmActivity(period.from, period.to);
    if (!src.ok) return new Response("The ATM figures could not be read. Try again.", { status: 503 });
    const by = sp.by === "day" || sp.by === "month" ? sp.by : defaultAtmGroupBy(period.from, period.to);
    return csvResponse(atmActivityToCsv(buildAtmActivity({ ...src, from: period.from, to: period.to, groupBy: by }), label, by), `atm-activity_${stamp}.csv`);
  }

  return new Response("Unknown report.", { status: 400 });
}
