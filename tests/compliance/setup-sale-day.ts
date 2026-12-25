/**
 * GW-067: sales tax follows the day of the sale, so a test that asks "what is
 * the price today?" must not change its answer on 1/1/2027. Every test starts
 * with "today" held on 12/31/2026 (9.3%). A test about the change itself passes
 * a day, or calls __pinSaleDayForTests. SALE_DAY=2027-01-01 runs the whole
 * suite on another day, to see what depends on the date.
 */
import { beforeEach } from "vitest";
import { __pinSaleDayForTests } from "@/lib/tax/sales-tax-schedule-core";

const DAY = process.env.SALE_DAY || "2026-12-31";
__pinSaleDayForTests(DAY);
beforeEach(() => __pinSaleDayForTests(DAY));
