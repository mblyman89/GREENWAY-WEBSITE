/**
 * tests/compliance/nav-gate-core.test.ts   (slice books-22)
 *
 * THE NAV AND THE PAGE MUST SAY THE SAME WORD.
 *
 * Standing rule 44, earned in books-21: a guard justified by a claim about the
 * repository, where the claim is never tested, is a lie with a citation.
 * admin-nav-data.ts contains exactly such a claim —
 *
 *   "Do NOT change these to \"reports.view\" -- that permission also grants
 *    manager and readonly, who would see the links and then hit a raw database
 *    refusal."
 *
 * — and until this file existed, nothing enforced it. These tests read the REAL
 * nav data and the REAL page files off disk and compare them role by role.
 *
 * They also cover the books-22 owner decision:
 *
 *   "I am fine with my admin manager to pay employees and vendors, but they
 *    shouldn't be able to see my personal finances, the plaid feeds, the
 *    crypto, the atm, or the audit log, which you are right, let's change it
 *    to be Security Log. I do also want you to make sure the doors are all
 *    closed and locked tight."
 *
 * Both halves of that sentence are tested: what the admin LOSES, and what the
 * admin KEEPS. Testing only the first half would let a future change quietly
 * strip the admin of paying vendors and still go green.
 */

import { describe, it, expect } from "vitest";
import { readFileSync, existsSync, readdirSync } from "node:fs";
import { join } from "node:path";

import {
  ACCOUNTING_GROUP,
  LYMAN_GROUP,
  OWNER_TAB_GROUPS,
  OWNER_TAB_EXCEPTIONS,
  ownerTabExceptionFor,
  ownerOnlyPermissions,
  isOwnerOnlyPermission,
  extractPageGuard,
  guardPermission,
  navAgreesWithPage,
  navItemsForRole,
  groupsVisibleTo,
  unexpectedOwnerTabLeaks,
  __runNavGateTests,
} from "@/lib/auth/nav-gate-core";
import { adminNav, navGroups } from "@/components/admin/admin-nav-data";
import { ALL_ROLES, ALL_PERMISSIONS, can, rolesForPermission } from "@/lib/auth/roles";
import type { Permission } from "@/lib/auth/roles";

const REPO = join(__dirname, "..", "..");
const NAV_SRC = readFileSync(
  join(REPO, "src", "components", "admin", "admin-nav-data.ts"),
  "utf8",
);
const TOPNAV_SRC = readFileSync(
  join(REPO, "src", "components", "admin", "AdminTopNav.tsx"),
  "utf8",
);

/**
 * Map a nav href to the page file that actually serves it.
 *
 * The literal path is tried first, then Next.js DYNAMIC SEGMENTS. Six nav
 * entries (/admin/pages/home, /vendors, /faq, /about, /locations,
 * /price-match) have no folder of their own -- they are all served by
 * src/app/admin/pages/[slug]/page.tsx. The first version of this helper
 * returned null for all six, and the sweep below skips whatever it cannot
 * find, so those six pages were being reported as checked while never being
 * read. Resolving the dynamic route is what makes them real.
 */
function pageFileFor(href: string): string | null {
  const parts = href.replace(/^\/admin\/?/, "").split("/").filter(Boolean);
  const direct = join(REPO, "src", "app", "admin", ...parts, "page.tsx");
  if (existsSync(direct)) return direct;

  // Walk the segments, substituting a dynamic folder ([slug], [id], ...) for
  // the last literal segment that has no directory of its own.
  for (let i = parts.length - 1; i >= 0; i--) {
    const prefix = join(REPO, "src", "app", "admin", ...parts.slice(0, i));
    if (!existsSync(prefix)) continue;
    const dynamic = readdirSync(prefix).find((d) => d.startsWith("[") && d.endsWith("]"));
    if (!dynamic) continue;
    const candidate = join(prefix, dynamic, ...parts.slice(i + 1), "page.tsx");
    if (existsSync(candidate)) return candidate;
  }
  return null;
}

/**
 * Extract the source text of a top-level exported function, for the structural
 * checks in N7. Used where a behavioural check is impossible because the right
 * and wrong implementations return the same value today.
 */
function functionBody(source: string, name: string): string {
  const at = source.indexOf(`export function ${name}`);
  if (at === -1) return "";
  let depth = 0;
  let started = false;
  for (let i = at; i < source.length; i++) {
    const ch = source[i];
    if (ch === "{") {
      depth++;
      started = true;
    } else if (ch === "}") {
      depth--;
      if (started && depth === 0) return source.slice(at, i + 1);
    }
  }
  return "";
}

/* ══════════════════════════════════════════════════════════════════════════ */
/* N1  the module's own logic                                                 */
/* ══════════════════════════════════════════════════════════════════════════ */

describe("N1 nav-gate-core self-tests", () => {
  it("passes its embedded suite", () => {
    expect(() => __runNavGateTests()).not.toThrow();
  });
});

/* ══════════════════════════════════════════════════════════════════════════ */
/* N2  the new permission                                                     */
/* ══════════════════════════════════════════════════════════════════════════ */

describe("N2 audit.view is owner-only and separate from users.manage", () => {
  it("audit.view is granted to the owner alone", () => {
    expect(rolesForPermission("audit.view")).toEqual(["owner"]);
  });

  it("every non-owner role is refused the Security Log", () => {
    for (const role of ALL_ROLES) {
      if (role === "owner") continue;
      expect(can(role, "audit.view"), `${role} must not read the Security Log`).toBe(false);
    }
  });

  it("the admin specifically cannot read the Security Log", () => {
    // This is the point of the slice. Michael: "they shouldn't be able to see
    // ... the audit log".
    expect(can("admin", "audit.view")).toBe(false);
  });

  it("but the admin KEEPS user management", () => {
    // The reason a new permission was needed at all: /admin/audit used to share
    // users.manage with /admin/users. Taking the log away by narrowing
    // users.manage would have taken user management away too, which the owner
    // did not ask for.
    expect(can("admin", "users.manage")).toBe(true);
  });

  it("and the admin KEEPS paying vendors and employees", () => {
    // Michael, verbatim: "I am fine with my admin manager to pay employees and
    // vendors". Tested so a future tightening cannot quietly remove it.
    expect(can("admin", "payables.manage")).toBe(true);
    expect(can("admin", "staffing.manage")).toBe(true);
  });

  it("is a real, registered permission (not a string that only appears in the nav)", () => {
    expect(ALL_PERMISSIONS).toContain("audit.view");
  });

  it("appears in the permission matrix UI list so the owner can see it", () => {
    expect(ALL_PERMISSIONS.filter((p) => p === "audit.view")).toHaveLength(1);
  });
});

/* ══════════════════════════════════════════════════════════════════════════ */
/* N3  THE CENTRAL CHECK: nav permission == page guard, for every item        */
/* ══════════════════════════════════════════════════════════════════════════ */

describe("N3 every nav item agrees with the page it points at", () => {
  it("resolves a page file for EVERY nav item, with nothing skipped", () => {
    // Guards the guard (standing rule 39). The sweep below can only skip, so a
    // helper that quietly resolved nothing would report perfect agreement
    // across zero items. "Most of them" is not good enough here: the whole
    // point of the slice is that no door is left unchecked, so the bar is ALL
    // of them, named individually when they fail.
    const unresolved = adminNav
      .filter((i) => pageFileFor(i.href) === null)
      .map((i) => `${i.label} -> ${i.href}`);
    expect(unresolved, `nav items with no page file:\n${unresolved.join("\n")}`).toEqual([]);
    expect(adminNav.length).toBeGreaterThan(70);
  });

  it("every nav item is compared against a REAL guard, not skipped as unknown", () => {
    // The sweep ignores `kind: "none"`. If the extractor stopped recognising a
    // guard style, agreement would go green by comparing nothing. This asserts
    // the number actually compared, so a silent loss of coverage fails here.
    const unclassified = adminNav
      .filter((i) => {
        const f = pageFileFor(i.href);
        return f !== null && extractPageGuard(readFileSync(f, "utf8")).kind === "none";
      })
      .map((i) => `${i.label} (${i.href})`);
    expect(
      unclassified,
      `pages whose guard could not be read — each one is an unchecked door:\n${unclassified.join("\n")}`,
    ).toEqual([]);
  });

  it("no nav item advertises a page the user would then be refused", () => {
    const mismatches: string[] = [];
    for (const item of adminNav) {
      const file = pageFileFor(item.href);
      if (!file) continue;
      const guard = extractPageGuard(readFileSync(file, "utf8"));
      if (guard.kind === "none") continue; // covered separately, below
      const verdict = navAgreesWithPage(item.permission, guard);
      if (!verdict.agrees) {
        mismatches.push(`${item.label} (${item.href}): ${verdict.reason}`);
      }
    }
    expect(mismatches, `nav/page permission mismatches:\n${mismatches.join("\n")}`).toEqual(
      [],
    );
  });

  it("every OWNER-TAB page has a guard — the nav hiding a link is not protection", () => {
    // A URL can be typed. For the two owner tabs specifically, an unguarded
    // page is a hole, not a style issue.
    const unguarded: string[] = [];
    for (const item of adminNav) {
      if (!OWNER_TAB_GROUPS.includes(item.group)) continue;
      const file = pageFileFor(item.href);
      if (!file) continue;
      const guard = extractPageGuard(readFileSync(file, "utf8"));
      // "staff" counts as unguarded FOR AN OWNER TAB: requireStaff() only
      // proves somebody is logged in, which is every cashier on the floor.
      if (guard.kind === "none" || guard.kind === "staff") {
        unguarded.push(`${item.label} (${item.href}) -> ${guard.kind}`);
      }
    }
    expect(unguarded, `owner-tab pages with no guard: ${unguarded.join(", ")}`).toEqual([]);
  });

  it("every nav permission is a permission this system actually has", () => {
    const unknown = adminNav
      .filter((i) => !(ALL_PERMISSIONS as readonly string[]).includes(i.permission))
      .map((i) => `${i.label} -> ${i.permission}`);
    expect(unknown, `typo'd nav permissions: ${unknown.join(", ")}`).toEqual([]);
  });
});

/* ══════════════════════════════════════════════════════════════════════════ */
/* N4  the two owner tabs                                                     */
/* ══════════════════════════════════════════════════════════════════════════ */

describe("N3b owner-only pages that are NOT in the menu", () => {
  it("names every owner-only page missing from the nav, so none is forgotten", () => {
    // Found while fact-checking the owner report: the first sweep only looked at
    // top-level screens and concluded "nothing else is owner-only". That was
    // wrong -- 79 admin pages are absent from the main menu, and one of them is
    // owner-only. It is reachable through the Reports tab strip, so nothing is
    // stranded, but the owner was ASKED rather than having it moved for him.
    //
    // This test pins the answer. If a NEW owner-only page appears outside the
    // menu, it fails and names it, so the decision gets made on purpose
    // instead of by omission.
    const known = [
      "/admin/reports/accounting",
      // CVB-6: Reports -> Cultivera Benchmark. Owner-only by the owner's words ("a new tab added to reports
      // ... owner only access"); reached through the Reports tab strip like Accounting, not the main menu.
      "/admin/reports/cultivera-benchmark",
      // D260: the average-day comparison, reached from a button on the Cultivera Benchmark page.
      "/admin/reports/cultivera-benchmark/weekday",
      // GW-083: cost of goods and net income became owner-only on 12/25. Both are reached through the
      // Reports tab strip, which hides them from everyone else.
      "/admin/reports/cogs",
      "/admin/reports/net-income",
      // GW-083, owner 12/25 ("make the owner only please"): same strip, same reason.
      "/admin/reports/benchmarks",
      "/admin/reports/forecast",
      // books-23: the "new audit" form. Owner-only by design and deliberately
      // NOT a menu item -- it is reached from a button on the audit hub, which
      // IS in the menu. Giving "start a new audit" its own top-level link would
      // put the rarest action in the most prominent place.
      "/admin/inventory/audits/new",
      // Fix Phase 4.4d (G-41): the year-end full count. Owner-only, once a year;
      // reached from the "Year-end full count" button on the audit hub (in the
      // menu), from Plan a count, and from the December cockpit reminder.
      "/admin/inventory/audits/full-count",
      /*
       * books-58: the W-2 shown as one large sheet and nothing else, where
       * clicking a box opens the whole lesson in place.
       *
       * Deliberately NOT a menu item. It is one form's alternative view, and
       * the pattern is meant to spread to the 941, the 940, the W-3 and the
       * Washington forms - five more top-level links for what is really a way
       * of looking at a page the menu already has. It is reached from a "View
       * just the form" link in the header of /admin/books/form-w2, which IS in
       * the menu.
       *
       * This entry was added the same hour this gate earned its keep: the route
       * first shipped with a link back to the W-2 screen and nothing linking
       * forward to it, and this test named it. The link exists now, and
       * form-sheet-core.test.ts asserts the door is there, so this line is an
       * exemption from the MENU - not from reachability.
       */
      "/admin/books/form-w2/sheet",
      /*
       * books-60: the same sheet view for the 941, for the same reasons, and
       * exempt from the MENU for the same reasons -- reached from the "View just
       * the form" link in the header of /admin/books/form-941, which IS in the
       * menu.
       *
       * Worth recording WHY the 941 was second rather than the 940 or the W-3.
       * The W-2 has zero untaught boxes, so the sheet's "not taught yet" marker
       * was unreachable on the only form that had a sheet -- an untested guard
       * by rule 40. The 941 has three untaught boxes (12, 13, 14), so this route
       * is the first place both affordances render on one screen.
       */
      "/admin/books/form-941/sheet",
      /*
       * books-63: the 940 on paper, both pages. Same exemption for the same
       * reason - reached from the "View just the form" door in the header of
       * /admin/books/form-940, which IS in the menu, and that door is asserted
       * by form-sheet-core.test.ts's filesystem-discovered block rather than by
       * a list somebody has to remember to update.
       *
       * The W-3 deliberately has NO route of its own. It is a transmittal whose
       * every figure is a sum of the W-2s behind it, so it renders on
       * /admin/books/form-w2/sheet underneath the run it totals - which is also
       * the only arrangement in which the arithmetic can be checked by eye.
       */
      "/admin/books/form-940/sheet",
      /*
       * P5 (bible 16 §16.6): the P&L by Month, P&L Comparison and 280E Summary
       * reports. Exempt from the MENU on purpose -- they open from the Reports
       * Center (/admin/books/reports, which IS in the menu), the way QuickBooks
       * and Sage keep individual reports inside one Reports screen instead of
       * crowding the sidebar. p5-pl-reports.test.ts asserts the catalog links.
       */
      "/admin/books/reports/pl-by-month",
      "/admin/books/reports/pl-compare",
      "/admin/books/reports/280e-summary",
      // PR-5: Statement of Cash Flows, same reason (opens from the Reports Center).
      "/admin/books/reports/cash-flow",
      // PR-6: the "What you owe" reports, same reason (Reports Center + their own tabs).
      "/admin/books/reports/ap-aging",
      "/admin/books/reports/unpaid-bills",
      "/admin/books/reports/vendor-balance",
      // PR-7: sales, tax and receivables reports, same reason (Reports Center + their own tabs).
      "/admin/books/reports/sales-summary",
      "/admin/books/reports/discounts",
      "/admin/books/reports/sales-by-category",
      "/admin/books/reports/tax-liability",
      "/admin/books/reports/receivables",
      // PR-8: vendor history and journal reports, same reason (Reports Center + their own tabs).
      "/admin/books/reports/purchase-journal",
      "/admin/books/reports/vendor-ledger",
      "/admin/books/reports/payment-history",
      "/admin/books/reports/journal",
      // ATM-R1: ATM Activity, same reason (Reports Center "ATM business" group + /admin/atm link).
      "/admin/books/reports/atm-activity",
      // GAPS-1: opened from the Reports Center (and the payroll ones link to each other).
      "/admin/books/reports/cogs-both-ways",
      "/admin/books/reports/payroll-summary",
      "/admin/books/reports/payroll-liability",
      "/admin/books/reports/employer-cost",
      "/admin/books/reports/vendor-1099",
      "/admin/books/reports/budget",
      // GAPS-1: opened from Accounts Payable, "Print a check".
      "/admin/books/attachments",
      "/admin/vendor-payments/checks",
      /*
       * books-65: the four Washington returns, box by box. Exempt from the MENU
       * for the same reason as the three above -- reached from the "View just
       * the forms" door in the header of /admin/books/wa-quarterly, which IS in
       * the menu -- but it exists for a different and sharper reason.
       *
       * Michael, books-65: "i can not figure out how to open and view the state
       * forms. did they get wired in correctly?" They had not been. Measured:
       * the 941, 940 and W-2 each had a sheet route AND a door; wa-quarterly
       * had neither, so there was no state form to open at all. This entry is
       * therefore the record of a route that had to be BUILT, not merely one
       * that was left out of a menu on purpose.
       *
       * Unlike the three federal sheets it renders no agency artwork, and that
       * is a measured refusal rather than an unfinished feature: both ESD PDFs
       * carry zero fillable fields (so there is no agency answer to where a
       * figure sits), and the published blank 5208A is the 2011 draft, which
       * numbers the wage lines 12/13/14 and prints a $37,300 base against
       * today's 13/14/16 and $78,200. The page says so on its face.
       */
      "/admin/books/wa-quarterly/sheet",
      /*
       * books-66: the 5208A drawn as the EAMS confirmation page. Exempt from the
       * MENU on the same grounds as its four predecessors -- reached from the
       * "View as the EAMS confirmation" door in the header of
       * /admin/books/wa-quarterly, which IS in the menu.
       *
       * Michael, books-66: "I would not be opposed to the form looking like the
       * one given after efiling, the example you have in the workspace folder,
       * 1st_quarter_form_5208a.pdf. that would actually be better in my opinion
       * as thats what I am used to seeing."
       *
       * It sits BESIDE wa-quarterly/sheet rather than replacing it because the
       * two answer different questions. `sheet` is a box list, which is what a
       * reader wants when asking "what belongs on line 16". This is a facsimile
       * of the receipt ESD hands back, which is what a reader wants when asking
       * "does this match what I filed last quarter".
       *
       * And note what makes this one POSSIBLE where books-65 refused to draw the
       * 5208A itself: the confirmation is not scanned agency artwork with
       * unknown rectangles, it is a web page ESD renders and the browser prints
       * -- the file Michael supplied still carries the browser's own print
       * header and the portal.esd.wa.gov footer. Rebuilding a flow layout in
       * HTML guesses at no coordinates, so rule 62d is not engaged. The page
       * states on its face that it is a preview and carries neither the
       * confirmation code nor the submitted-on date, because only ESD can issue
       * those.
       */
      "/admin/books/wa-quarterly/confirmation",

      /*
       * books-68: the DSHS 18-463 Washington New Hire Report. Exempt from the
       * MENU on exactly the same grounds as the six routes above -- reached
       * from a door in the header of /admin/books/payroll-setup, which IS in
       * the menu. That door is not self-evident, so it is PINNED: the
       * "the door onto the payroll setup screen" block in
       * tests/compliance/new-hire-report.test.ts asserts the link exists, that
       * it sits in the header's top-right row, and that the blank-form link is
       * beside it. Without those, this exemption would be an excuse with
       * nothing behind it and the page could become unreachable in a refactor
       * while this list still swore it was fine.
       *
       * Michael, books-68: "I want to create the new hire form and add it to
       * the w-4 payroll setup page in the same way the other forms are
       * displayed. I want a button in the setup employee page at the top right
       * corner that shows me the form filled out and downloadable for me to
       * send to the state."
       *
       * WHY IT HANGS OFF THE W-4 SCREEN rather than earning its own menu row:
       * RCW 26.23.040(2) -- "Employers shall report to the extent practicable
       * by W-4 form, or, at the option of the employer, an equivalent form."
       * The statute names the W-4 as the reporting vehicle, so this is not a
       * separate errand, it is the back half of hiring somebody. A menu row
       * would imply a task Michael goes looking for on its own; the twenty-day
       * clock means it should meet him where he already is.
       *
       * It is NOT under a `sheet/` directory, and that is deliberate rather
       * than an oversight. `<form>/sheet/page.tsx` is the second view of a form
       * that already has a parent screen -- form-sheet-core.test.ts's
       * discovery block asserts "has a parent screen to be a view OF". The new
       * hire report has no parent screen and needs none: there is no tabbed
       * "new hire" workspace it is an alternative rendering of. Creating an
       * empty parent purely to satisfy the shape would be a page nobody asked
       * for, so the route is flat and the promises that block enforces are
       * asserted directly in new-hire-report.test.ts instead.
       */
      "/admin/books/new-hire-report",
      /*
       * R41 S16: the bank watch on the Timberland Main account. It needs
       * finances.view (owner only) because it shows the Plaid bank lines, the
       * same gate as Bank Feeds. Deliberately NOT a menu item: it is one tab of
       * the Banking tab strip (BankingHelpTabs, "Bank watch"), beside the other
       * banking pages, and Bank Feeds links to it. A daily email also links
       * straight to it.
       */
      "/admin/settings/banking/bank-watch",
      /*
       * R41 S17: the Fed ACH notice-email watch. Its page gate is
       * settings.manage (owner + admin), so it is not owner-only and this list
       * does not strictly need it; it is named here so the decision is on
       * record. Not a menu item: a tab of the Banking strip ("Notice email").
       */
      "/admin/settings/banking/notice-email",
      /*
       * R41 S18: the written ACH policies, quarterly access review and yearly
       * key checks. Page gate settings.manage (owner + admin); only the owner
       * records (ach.act). Not a menu item: a tab of the Banking strip
       * ("Policies").
       */
      "/admin/settings/banking/policies",
      /*
       * R41 S19: the bank-side checklist and ACH glossary. Page gate
       * settings.manage; reads nothing and writes nothing (meeting aid). Not
       * a menu item: a tab of the Banking strip ("Bank setup & glossary").
       */
      "/admin/settings/banking/bank-setup",
      /*
       * R41 S21: the Test day runbook for the Zoom test with Timberland. Page
       * gate settings.manage; READ ONLY (every button stays on ACH
       * operations). Not a menu item: a tab of the Banking strip ("Test day").
       */
      "/admin/settings/banking/test-day",
    ];
    const navHrefs = new Set(adminNav.map((i) => i.href));
    const ownerOnly = new Set<string>(ownerOnlyPermissions());

    const offenders: string[] = [];
    const walk = (dir: string, urlPrefix: string) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        if (!entry.isDirectory()) continue;
        if (entry.name.startsWith("[")) continue; // dynamic routes have no nav link
        const sub = join(dir, entry.name);
        const url = `${urlPrefix}/${entry.name}`;
        if (existsSync(join(sub, "page.tsx")) && !navHrefs.has(url)) {
          const guard = extractPageGuard(readFileSync(join(sub, "page.tsx"), "utf8"));
          const perm = guardPermission(guard);
          if (perm !== null && ownerOnly.has(perm as Permission) && !known.includes(url)) {
            offenders.push(`${url} (${perm})`);
          }
        }
        walk(sub, url);
      }
    };
    walk(join(REPO, "src", "app", "admin"), "/admin");

    expect(
      offenders,
      "owner-only pages that are not in the menu and not on the known list. " +
        "Each one is a decision nobody made:\n" + offenders.join("\n"),
    ).toEqual([]);
  });

  it("the known exception really is owner-only, so the allowance is not stale", () => {
    // Rule 40/43: an allowance for a page that is no longer owner-only is dead
    // weight that hides the next real one.
    const src = readFileSync(
      join(REPO, "src", "app", "admin", "reports", "accounting", "page.tsx"),
      "utf8",
    );
    expect(guardPermission(extractPageGuard(src))).toBe("financials.view");
    expect(isOwnerOnlyPermission("financials.view")).toBe(true);
  });
});

describe("N4 the Accounting and Lyman tabs", () => {
  it("both groups are registered in navGroups, or they never render", () => {
    // A group can exist on every item and still be invisible: buildNavGroups
    // walks navGroups, so an unregistered group is silently dropped. That is a
    // whole tab that vanishes with no error anywhere.
    expect(navGroups).toContain(ACCOUNTING_GROUP);
    expect(navGroups).toContain(LYMAN_GROUP);
  });

  it("Accounting holds the twenty-two books screens plus Inventory Auditing", () => {
    /*
     * books-31 added Company Information; books-32 added Timesheets & Overtime;
     * books-35 added Sick Leave Approvals. This assertion is an exact list on
     * purpose: it fails when a screen is added AND when one silently vanishes,
     * and it has now caught all three the moment the nav registry changed.
     *
     * BOOKS-35 NOTE - WHY THIS LIST WAS EXTENDED RATHER THAN LOOSENED.
     *
     * The obvious "fix" when this went red was to relax the assertion to a
     * `toContain`, which would never fail again for any reason. That would have
     * destroyed the half of this gate that matters most: the half that notices a
     * screen DISAPPEARING. A vanished accounting screen produces no error
     * anywhere - the page still exists and still works, it is simply unreachable
     * - which is standing rule 50 exactly. So the list grew by one line, and the
     * count in the test's own title grew with it, because a title that says
     * "eleven" above a list of twelve is the next reader's wrong assumption.
     *
     * /admin/books/leave is Michael's "option 1": a sick-leave request must be
     * APPROVED before it can appear on a timesheet. It sits in Accounting rather
     * than Staffing because approving it moves a balance, creates a wage payable
     * and ends up in box 1 of a W-2. Its gate is tests/compliance/leave-inbox-screen.test.ts.
     *
     * BOOKS-36 ADDS /admin/books/garnishments, AND WHY THAT LINE IS THE POINT.
     *
     * The phase A audit looked for teaching that no screen imports and found
     * that `garnishment-core`, `garnishment-authorities` and `garnishment-mentor`
     * - roughly 2,500 lines, fully tested, implementing the entire CCPA support
     * matrix Michael asked about by name - were reachable from nowhere. There
     * was no nav entry because there was no page. Nothing was red. Every test
     * passed. That is standing rule 50, and THIS assertion is the thing that
     * would have caught the reverse mistake: if the page is ever unlinked from
     * the nav, the code goes dark again and this line goes red.
     *
     * So the list grows to thirteen, and once again it is EXTENDED, not
     * loosened to a `toContain`. Its gate is tests/compliance/garnishment-screen.test.ts.
     *
     * BOOKS-36 ALSO ADDS /admin/books/sick-leave-balances, making fourteen.
     * Michael: "I want to keep track of how generous I am being." It is a
     * SEPARATE screen from /admin/books/leave on purpose - the inbox answers
     * "what is being asked of me today", this answers "where does everybody
     * stand", and merging them would produce one screen that does neither well
     * while making the inbox too long to get read. Its gate is
     * tests/compliance/generosity-board.test.ts.
     *
     * BOOKS-37 ADDS /admin/books/net-pay AND /admin/books/ytd, making sixteen.
     *
     * Same rule 50 story as garnishments, twice over. `net-pay-core.ts` and its
     * mentor layer, and `ytd-mentor.ts` at 1,052 lines, were all tested, all
     * green and reachable from nowhere. They are a matched pair rather than one
     * screen because they answer different questions: net pay is "how is ONE
     * cheque built, in the order the statute sets", and year-to-date is "where
     * does everybody stand for the year". The second is not a report of the
     * first - it is an INPUT to it, because whether Social Security comes out
     * of this Friday's cheque depends on what has already been paid. Before
     * books-37 the only non-test caller passed ZERO_YTD, so the wage ceiling
     * could never engage at all.
     *
     * BOOKS-39 ADDS /admin/books/pay-run, making seventeen.
     *
     * The third time this exact story has repeated, and the biggest one. The
     * pay run is the slice where all the others finally meet: Timesheets
     * supply the hours, Payroll Setup supplies the W-4, Garnishments supply
     * the orders, Year-to-Date says whether Social Security has already
     * stopped, and the rate registry says what this pay DATE costs. Joining
     * those five is what turns a pile of correct engines into a paycheque, and
     * until this entry existed the join was reachable from nowhere — the
     * store, the core, the mentor and 100+ tests, all green, all invisible.
     *
     * That is rule 50 in its purest form: dead code wearing a green check. The
     * check was real; the screen was not there. This list is what makes the
     * difference visible, which is why it is extended by hand every time
     * rather than computed from the filesystem — a list that discovers new
     * entries automatically would also "discover" a screen that had silently
     * fallen out of the menu and report no change.
     *
     * BOOKS-42 ADDS /admin/books/financial-statements, making twenty books
     * screens and twenty-one entries.
     *
     * This one is the starkest rule 50 finding in the list so far, and it is
     * worth stating plainly because it is the failure mode this whole gate was
     * built to catch. `financial-statements-core.ts` is 1,600 lines of engine
     * with 132 passing tests, and until this line was added NOTHING IMPORTED
     * IT. Not one component, not one page. The income statement, the balance
     * sheet, the cash flow statement, the statement of equity, the §280E tax
     * bridge - all finished, all correct, all verified nightly, and all
     * invisible to the only person who needed them. The tests were not lying;
     * they were answering a question nobody had connected to a screen.
     *
     * A second finding came out of wiring it, and it is the reason the entry
     * points at a page that refuses things. `buildIncomeStatement` filters its
     * `exciseAccountCodes` against EVERY row of the trial balance rather than
     * only the profit-and-loss rows. Greenway's real chart has no income- or
     * expense-typed excise account at all - the 37% lives in 32000 Cannabis
     * Excise Tax Payable, a LIABILITY, because RCW 69.50.535(4) makes it trust
     * money. Passing the obvious account produced, on a perfectly balanced
     * trial balance, net sales of $13,200 against gross sales of $10,000, and
     * refused nothing. The engine's own tests never saw it because they use
     * fictional codes 4900 and 6900, which are income and expense types. The
     * guard now runs before the engine, in the tested UI core.
     *
     * BOOKS-41 ADDED /admin/books/wa-quarterly, making eighteen books screens
     * and nineteen entries.
     *
     * The federal quarterly return got its screen in books-40. This is the
     * STATE half of the same Friday: one calendar deadline that is really
     * FOUR forms going to THREE submissions at TWO agencies - the ESD 5208A
     * and 5208B ride together in one EAMS filing, Paid Leave & WA Cares is a
     * second submission to the same agency on a different system, and the L&I
     * quarterly report is a third submission to a different agency entirely.
     * A screen that said "file your state return" as one line would teach
     * Michael to do one third of the work and believe he was finished.
     *
     * There is a second reason this entry earns its line, and it is a rule 50
     * finding rather than a repeat of the ones above. When the UI core was
     * first tested, the form-render coverage assertion came back 3 where the
     * engine emits 4: Form 5208B carries no `lines` at all, only per-person
     * wage detail, so the box-by-box renderer had nothing to draw and would
     * have dropped the form silently. Nothing would have been red. The ESD
     * filing would simply have been incomplete. That is why the coverage
     * function is in the tested core and not in the page.
     *
     * BOOKS-44 ADDS /admin/books/learn, making twenty-one books screens and
     * twenty-two entries. It is the largest rule 50 finding in this file.
     *
     * Every entry above describes an ENGINE that was finished and unreachable.
     * This one describes the TEACHING. Six mentor modules — 82 lessons, written,
     * cited, tested and green — were importable from nowhere in the application.
     * Not one component, not one page. Michael has a Master's in accounting he
     * has not used in thirteen years and asked to be made "the best possible
     * accountant i can be" for this one business; the material to do it had been
     * sitting in the repository the whole time, passing its tests, teaching
     * nobody.
     *
     * The screen at this href is the eight-unit course built out of those 82
     * lessons, ordered the way Greenway's year actually raises them rather than
     * the way a textbook would group them. Its gate is
     * tests/compliance/learning-path.test.ts, and the count on the screen is
     * DERIVED from the modules, so a lesson added to any mentor appears in the
     * course without anyone remembering to add it.
     *
     * Extended, not loosened, for the reason spelled out above: this list is
     * the only thing that notices a screen going dark.
     */
    const hrefs = adminNav
      .filter((i) => i.group === ACCOUNTING_GROUP)
      .map((i) => i.href)
      .sort();
    expect(hrefs).toEqual(
      [
        "/admin/books", // CLEAN-POLISH-1: the Accounting home page
        "/admin/books/unbooked-sales", // CLEAN-POLISH-1: sales the books refused or never received
        "/admin/books/accounts",
        "/admin/books/company",
        "/admin/books/bank",
        "/admin/books/bills",
        "/admin/books/conversion",
        /*
         * books-85. The drafts queue -- "Waiting to Post".
         *
         * This entry exists because of D-67, which is the largest rule 50
         * finding since /admin/books/learn and has the same shape: six slices
         * (books-80 through books-84) built receiving, sales, vendor bills and
         * bank expenses, every one of them correct, every one of them writing
         * a DRAFT -- into a queue with no outlet. Nothing in the application
         * could approve or post a draft, and no screen listed them, so every
         * entry the system had ever written was invisible to the trial
         * balance. It was found by Michael asking "do we have a screen built
         * for me to review journal entries waiting to be posted?", not by a
         * gate, which is exactly the failure mode this list exists to prevent.
         *
         * It sits directly under General Journal in the menu because that page
         * ends by telling the owner "everything you save here is a draft".
         * This is where those drafts go.
         */
        "/admin/books/drafts",
        /*
         * books-40. The quarterly federal return. Added here for the same
         * reason the Pay Run entry above was: the engine, the store, the
         * mentor and 95 tests were all green while the screen was reachable
         * from nowhere. The 941 is the first thing that falls due after the
         * first payroll runs on 1 January 2027 - a return that exists only in
         * a test file does not get filed.
         */
        // BA-10: Books Health, every books check with steps and links (owner mandate).
        "/admin/books/health",
        "/admin/books/form-941",
        /*
         * books-47. The annual federal unemployment return.
         *
         * Added the moment the screen was written, because this list is the
         * only thing in the repository that notices a screen going dark, and
         * the 940 had spent an entire slice as an engine, a store, a set of
         * authorities and a hundred-odd passing tests with no door into it.
         *
         * It matters more here than the count of tests suggests. The 940 is
         * the form where doing nothing is silently expensive: the difference
         * between the 6.0% headline rate and the 0.6% effective rate is earned
         * by paying Washington on time, and if nobody ever opens the screen
         * nobody ever sees that the credit was lost. A 941 that goes unfiled
         * produces a notice within months. A 940 credit that goes unclaimed
         * produces a bill ten times larger and no notice at all, because the
         * return was filed and was arithmetically correct.
         */
        "/admin/books/form-940",
        /*
         * books-46. The annual wage statement, and the first entry in this list
         * whose engine was NEVER unreachable — it was built and registered in
         * the same slice, which is the habit this whole file exists to enforce.
         *
         * It sits beside the 941 in the menu because the two are read together:
         * the W-3 totals must equal the sum of the four filed 941s, and this
         * screen performs that comparison line by line rather than trusting it.
         *
         * The entry is here rather than merely in the nav data because THIS
         * LIST IS THE ONLY THING THAT NOTICES A SCREEN GOING DARK. A W-2 screen
         * that quietly stopped being linked would not fail a single other test:
         * the engine tests would stay green, the store tests would stay green,
         * and the wage statements simply would not get prepared. For a form
         * whose deadline is 2027-02-01 and whose late penalty is charged PER
         * STATEMENT, silence is the expensive failure.
         */
        "/admin/books/form-w2",
        /*
         * books-42. The four financial statements. See the note above: the
         * engine behind this href had been complete and green for months while
         * being importable from nowhere in the application.
         */
        "/admin/books/financial-statements",
        "/admin/books/garnishments",
        "/admin/books/journal",
        "/admin/books/labor-splits", // GW-082 documented time splits
        /*
         * books-44. The 82 lessons. See the note above: this href is the first
         * entry in this list that exists to make TEACHING reachable rather than
         * an engine, and it was the largest buried body of work found so far.
         */
        "/admin/books/learn",
        "/admin/books/leave",
        "/admin/books/ledger",
        "/admin/books/net-pay",
        "/admin/books/pay-run",
        "/admin/books/payroll",
        "/admin/books/payroll-payments",
        "/admin/books/payroll-rates",
        "/admin/books/payroll-setup",
        "/admin/books/periods", // BK7 period close/reopen + journal reversal
        "/admin/books/wa-taxes", // BK10 B&O accrual + DOR payment
        "/admin/books/tax-records", // TAX-1: past returns, the yardstick for the new books
        "/admin/books/filing", // GAPS-1: the Filing Center, every return with where to file it
        "/admin/books/intercompany", // BK11 intercompany transfers
        "/admin/books/cash-moves", // BK12 vault/till/ATM cash moves
        "/admin/books/fixed-assets", // BK13 fixed assets + depreciation
        "/admin/books/loans", // BK14 loans to the GL
        "/admin/books/vendor-payments", // BK15 vendor payments to the GL
        "/admin/books/purchases", // BK16 freight-in + bill retry
        "/admin/books/reports", // P4 Reports Center (bible 16 §16.6)
        "/admin/books/sage", // SB2-SB6 Sage Bridge hub (chart upload, bank coding, Sage exports, import doctor)
        "/admin/books/sick-leave-balances",
        "/admin/books/timesheets",
        "/admin/books/trial-balance",
        "/admin/books/wa-quarterly",
        "/admin/books/ytd",
        "/admin/inventory/audits",
      ].sort(),
    );
  });

  it("Lyman holds the four money pages, the Security Log, the calendar and the Cultivera archive", () => {
    // CVB-5: the Cultivera archive (owner-only, cultivera.benchmark). Michael:
    // "Add a new page in the admin" ... "This will be owner only access."
    /*
     * books-23 added the Compliance Calendar here. Michael, verbatim:
     *
     *   "For 5, I want it to be for me alone too, the employees should have not
     *    be harassed by the system for my not making a payment of filing a
     *    report etc. I'll keep that burden for myself."
     *
     * It was in the "Admin" group on settings.manage, which is owner + admin,
     * and the dashboard banner it feeds was shown to ALL SIX ROLES -- a
     * budtender saw a red "past due" card linking to a page that refused them.
     */
    const hrefs = adminNav
      .filter((i) => i.group === LYMAN_GROUP)
      .map((i) => i.href)
      .sort();
    expect(hrefs).toEqual(
      [
        "/admin/atm",
        "/admin/atm/drops",
        "/admin/atm/settings",
        "/admin/audit",
        "/admin/compliance/calendar",
        "/admin/crypto",
        "/admin/cultivera-archive",
        "/admin/loans",
        "/admin/plaid",
      ].sort(),
    );
  });

  it("the calendar is NOT left behind in the Admin group as well", () => {
    // A move is a delete plus an add. Copy-pasting the line and forgetting to
    // remove the original would show it twice -- once in a tab an admin can see
    // -- and every permission assertion in this file would still pass, because
    // both copies would name the same owner-only permission.
    const calendar = adminNav.filter((i) => i.href === "/admin/compliance/calendar");
    expect(calendar).toHaveLength(1);
    expect(calendar[0]!.group).toBe(LYMAN_GROUP);
  });

  it("every Lyman item is owner-only, with no exceptions", () => {
    for (const item of adminNav.filter((i) => i.group === LYMAN_GROUP)) {
      expect(
        isOwnerOnlyPermission(item.permission as "audit.view"),
        `${item.label} must be owner-only`,
      ).toBe(true);
    }
  });

  it("nothing leaks into an owner tab except the declared exception", () => {
    const leaks = unexpectedOwnerTabLeaks(adminNav);
    const rendered = leaks.map((l) => `${l.role} can see ${l.label} (${l.permission})`);
    expect(leaks, `owner-tab leaks:\n${rendered.join("\n")}`).toEqual([]);
  });

  it("claims NO owner-tab exception, because none is needed any more", () => {
    // books-23 split counting (inventory.count) from auditing (inventory.audit),
    // so the Inventory Auditing item became owner-only like everything else in
    // the tab and its exception was deleted. If somebody re-adds an entry here,
    // that is a decision that needs a reason, and this test makes them notice.
    expect(OWNER_TAB_EXCEPTIONS).toHaveLength(0);
    expect(ownerTabExceptionFor("/admin/inventory/audits")).toBeUndefined();
  });

  it("every item in an owner tab is genuinely owner-only, with nothing excused", () => {
    // The stronger statement that the empty exception list now permits: not
    // "leaks are excused where declared" but "there is nothing to excuse".
    const offenders: string[] = [];
    for (const item of adminNav) {
      if (item.group !== ACCOUNTING_GROUP && item.group !== LYMAN_GROUP) continue;
      if (!isOwnerOnlyPermission(item.permission as "audit.view")) {
        offenders.push(`${item.label} (${item.href}) is gated on ${item.permission}`);
      }
    }
    expect(offenders, `owner-tab items that are not owner-only:\n${offenders.join("\n")}`).toEqual(
      [],
    );
  });

  it("counting is reachable by staff, and the count sheet is the ONLY such page", () => {
    // The reason the exception could be deleted at all. If this page were ever
    // tightened to owner-only, staff would silently lose counting -- so assert
    // the permission that makes Michael's workflow possible, and assert the
    // roles it actually reaches.
    const countPage = join(
      REPO,
      "src",
      "app",
      "admin",
      "inventory",
      "audits",
      "[id]",
      "count",
      "page.tsx",
    );
    expect(existsSync(countPage), "the employee count sheet must exist").toBe(true);
    const guard = extractPageGuard(readFileSync(countPage, "utf8"));
    expect(guardPermission(guard)).toBe("inventory.count");
    expect(can("staff", "inventory.count")).toBe(true);
    expect(can("manager", "inventory.count")).toBe(true);
    // ...and the analyst role, which exists to read reports, must NOT be able to
    // write counts onto the shelf record.
    expect(can("readonly", "inventory.count")).toBe(false);
    expect(can("content_editor", "inventory.count")).toBe(false);

    // Every OTHER page under the audit tree is owner-only.
    const auditRoot = join(REPO, "src", "app", "admin", "inventory", "audits");
    const loose: string[] = [];
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const full = join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (entry.name === "page.tsx" && full !== countPage) {
          const p = guardPermission(extractPageGuard(readFileSync(full, "utf8")));
          if (p !== "inventory.audit") loose.push(`${full} -> ${p}`);
        }
      }
    };
    walk(auditRoot);
    expect(loose, `audit pages that are not owner-only:\n${loose.join("\n")}`).toEqual([]);
    expect(isOwnerOnlyPermission("inventory.audit")).toBe(true);
  });

  it("a manager sees NEITHER owner tab — not one item in either", () => {
    // STRENGTHENED in books-23. This used to allow the manager exactly one
    // Accounting item, /admin/inventory/audits, because the audit tree had to
    // stay open for counting. Counting now has its own permission and its own
    // home in the Inventory group, so the allowance is gone and the statement
    // the test makes is the stronger one: a manager sees no owner-tab item at
    // all, and neither tab renders for them.
    const groups = groupsVisibleTo(adminNav, "manager");
    expect(groups).not.toContain(LYMAN_GROUP);
    expect(groups).not.toContain(ACCOUNTING_GROUP);

    const visibleAccounting = navItemsForRole(adminNav, "manager").filter(
      (i) => i.group === ACCOUNTING_GROUP,
    );
    expect(visibleAccounting.map((i) => i.href)).toEqual([]);

    // ...and the manager still has the floor work they need, or this slice broke
    // the job instead of tightening it (standing rule 34: gates run in BOTH
    // directions).
    expect(can("manager", "inventory.count")).toBe(true);
    expect(can("manager", "inventory.manage")).toBe(true);
  });

  it("no non-owner sees any books screen or any money page", () => {
    const forbidden = adminNav.filter(
      (i) => i.permission === "books.view" || i.permission === "finances.view",
    );
    expect(forbidden.length).toBeGreaterThanOrEqual(13);
    for (const role of ALL_ROLES) {
      if (role === "owner") continue;
      for (const item of forbidden) {
        expect(
          can(role, item.permission as "books.view"),
          `${role} must not see ${item.label}`,
        ).toBe(false);
      }
    }
  });

  it("the owner sees every item in both tabs", () => {
    const ownerItems = navItemsForRole(adminNav, "owner");
    const inTabs = adminNav.filter((i) => OWNER_TAB_GROUPS.includes(i.group));
    for (const item of inTabs) {
      expect(ownerItems, `owner must see ${item.label}`).toContain(item);
    }
  });
});

/* ══════════════════════════════════════════════════════════════════════════ */
/* N5  the Security Log rename                                                */
/* ══════════════════════════════════════════════════════════════════════════ */

describe("N5 the Security Log rename", () => {
  it("the nav calls it Security Log", () => {
    const item = adminNav.find((i) => i.href === "/admin/audit");
    expect(item).toBeTruthy();
    expect(item!.label).toBe("Security Log");
    expect(item!.permission).toBe("audit.view");
    expect(item!.group).toBe(LYMAN_GROUP);
  });

  it("no user-visible label says \"Audit Log\" any more", () => {
    // Rule 42: two namespaces of similar words eventually trade places.
    // "Audit Log" (security) sitting beside "Inventory Auditing" (stock counts)
    // is that trap, which is why the owner renamed it.
    expect(NAV_SRC).not.toContain('label: "Audit Log"');
  });

  it("the page itself is re-gated and re-titled", () => {
    const src = readFileSync(join(REPO, "src", "app", "admin", "audit", "page.tsx"), "utf8");
    expect(guardPermission(extractPageGuard(src))).toBe("audit.view");
    expect(src).toContain('title="Security Log"');
    expect(src).not.toContain('title="Activity Log"');
  });

  it("the page's own server actions are gated just as tightly", () => {
    // A guarded page whose server actions are looser is not guarded: the
    // actions are callable directly, without ever rendering the page.
    const src = readFileSync(
      join(REPO, "src", "app", "admin", "audit", "anomaly-actions.ts"),
      "utf8",
    );
    expect(src).toContain('requirePermission("audit.view")');
    expect(src).not.toContain('requirePermission("users.manage")');
  });

  it("the concierge describes the tabs that actually exist", () => {
    // The concierge is where a confused user asks "where is X". If it still
    // lists an "Audit Log" under Admin, it sends people to a menu that no
    // longer has it, and they conclude the feature was deleted.
    const kb = readFileSync(join(REPO, "src", "lib", "admin", "concierge-kb.ts"), "utf8");
    expect(kb).toContain("Accounting (owner only)");
    expect(kb).toContain("Lyman (owner only)");
    expect(kb).toContain("Security Log");
    expect(kb, "the concierge must not advertise the old menu").not.toContain('"Audit Log"');
  });

  it("the help FAQ says who can read it, not just that it exists", () => {
    const help = readFileSync(join(REPO, "src", "lib", "admin", "help-content.ts"), "utf8");
    expect(help).toContain("Security Log");
    expect(help).toContain("owner-only");
  });

  it("Inventory Auditing still says it is NOT the security log", () => {
    // The disambiguating comment predates this slice and is load-bearing.
    const line = NAV_SRC.split("\n").find((l) =>
      l.includes('label: "Inventory Auditing"'),
    );
    expect(line).toBeTruthy();
    expect(line!.toLowerCase()).toContain("security log");
  });
});

/* ══════════════════════════════════════════════════════════════════════════ */
/* N6  the render path — a group that renders as a tab must be reachable      */
/* ══════════════════════════════════════════════════════════════════════════ */

describe("N6 the top nav can actually render the new tabs", () => {
  it("neither owner tab is registered as a DIRECT_LINK group", () => {
    // Direct-link groups render only their FIRST item and drop the rest, so
    // registering a 10-item group as a direct link would silently hide nine
    // screens. Both tabs must be dropdowns.
    const m = TOPNAV_SRC.match(/DIRECT_LINK_GROUPS = new Set<[^>]*>\(\[([^\]]*)\]\)/);
    expect(m, "DIRECT_LINK_GROUPS must be findable").toBeTruthy();
    const body = m![1]!;
    expect(body).not.toContain("Accounting");
    expect(body).not.toContain("Lyman");
  });

  it("the tab bar is driven by navGroups, so registration is sufficient", () => {
    expect(TOPNAV_SRC).toContain("buildNavGroups<AdminNavItem>(visible, navGroups, pathname)");
  });

  it("the nav filters by permission before rendering anything", () => {
    // The tabs are built from `visible`, not from adminNav directly. If this
    // ever changed, every role would see every tab.
    expect(TOPNAV_SRC).toContain("adminNav.filter((item) => can(role, item.permission");
  });
});

/* ══════════════════════════════════════════════════════════════════════════ */
/* N7  the derived owner-only list cannot drift                               */
/* ══════════════════════════════════════════════════════════════════════════ */

describe("N7 owner-only is derived, not copied", () => {
  it("names exactly the twelve owner-only permissions in use today", () => {
    // R41 S0 added `ach.act`. Michael's D-6 answer (Option B): only the owner
    // acts alone on vendor bank / ACH; Stephen (admin) holds `ach.request`
    // instead, so his live changes become requests Michael approves.
    // books-23 added TWO. `inventory.audit`: approving and posting an inventory
    // audit is an accounting act, and Michael's instruction was that "anything
    // accounting, bookkeeping, taxes, finance, should be hard gated to me only."
    // `compliance.calendar`: the filing deadlines, which he asked to carry
    // alone so staff are not chased for them.
    //
    // compliance.calendar is deliberately NOT finances.view even though both
    // resolve to ["owner"] today. That permission is labelled "View money
    // accounts (bank feed, ATM vault, crypto, loans)", and a CCTV retention
    // spot-check is not a money account. Keeping them separate is what lets a
    // compliance manager be hired one day without handing over the bank feed.
    //
    // Fix Phase 1.3 (G-28 req 6, F-15-9) added `inventory.destruction.cancel`:
    // SOP-15 §2 store rule 3, "Only the owner cancels a scheduled destruction".
    // Fix Phase 1.5 (G-42 req 5) added `inventory.vendor_return.cancel`.
    // CVB-5 added `cultivera.benchmark`. Michael, 2026-11-01, on the Cultivera
    // archive and benchmark: "This will be owner only access." It holds the
    // whole Cultivera history (PII datasets included) and the build-cost
    // payback ledger, so it is its own permission rather than finances.view.
    // D146 added `registers.lockdown`. Michael, 2026-11-03: "make the iPad
    // behavior set in stone and something only I can undo." It gates saving
    // the iPad lockdown policy and ticking the iPad setup checklist; viewing
    // the page stays staffing.manage.
    // VB S1 added `vendors.reassign`. Michael, Vendors & Brands round:
    // "Changing vendors should be hard blocked by all but the owner."
    expect(ownerOnlyPermissions().sort()).toEqual(
      [
        "ach.act",
        "audit.view",
        "books.view",
        "compliance.calendar",
        "cultivera.benchmark",
        "finances.view",
        "financials.view",
        "inventory.audit",
        "inventory.destruction.cancel",
        "inventory.vendor_return.cancel",
        "registers.lockdown",
        "vendors.reassign",
      ].sort(),
    );
  });

  it("compliance.calendar and finances.view are genuinely separate permissions", () => {
    // Standing rule 49: they return the same answer today, so test the
    // STRUCTURE. If someone "simplifies" by aliasing one to the other, the
    // roster test above still passes and this one does not.
    expect(ALL_PERMISSIONS).toContain("compliance.calendar");
    expect(ALL_PERMISSIONS).toContain("finances.view");
    expect(ALL_PERMISSIONS.filter((x) => x === "compliance.calendar")).toHaveLength(1);
  });

  it("is DERIVED from the matrix, not a hardcoded list that looks the same", () => {
    // This test exists because a mutant SURVIVED. Replacing the derivation with
    // a hardcoded list of the same four permissions passed every other test in
    // this file -- because today the hardcoded answer and the derived answer
    // are identical. They stop being identical the first time somebody narrows
    // a permission to the owner and forgets to update the copy, which is the
    // exact drift the module's own comment promises it prevents:
    //
    //   "It is not a hand-copied list, because a hand-copied list is a second
    //    source of truth that drifts the first time someone edits the matrix
    //    and not the copy."
    //
    // Standing rule 44: that comment is a claim about this repository, and an
    // untested claim is a lie with a citation. No comparison of VALUES can test
    // it, because the values agree. So the STRUCTURE is tested instead -- the
    // answer must be computed from the matrix, and must not name permissions.
    const src = readFileSync(join(REPO, "src", "lib", "auth", "nav-gate-core.ts"), "utf8");
    const body = functionBody(src, "ownerOnlyPermissions");
    expect(body, "ownerOnlyPermissions must be findable").toBeTruthy();
    expect(body).toContain("ALL_PERMISSIONS");
    expect(body).toContain("rolesForPermission");

    const bakedIn = [...body.matchAll(/["']([a-z_]+\.[a-z_]+)["']/g)].map((m) => m[1]);
    expect(
      bakedIn,
      `ownerOnlyPermissions names permissions literally (${bakedIn.join(", ")}). ` +
        "That is a second source of truth: the matrix could be narrowed and this " +
        "list would keep answering yesterday's question.",
    ).toEqual([]);

    const single = functionBody(src, "isOwnerOnlyPermission");
    expect(single, "isOwnerOnlyPermission must be findable").toBeTruthy();
    expect(single).toContain("rolesForPermission");
    expect([...single.matchAll(/["']([a-z_]+\.[a-z_]+)["']/g)].map((m) => m[1])).toEqual([]);
  });

  it("means ONLY the owner, not merely 'the owner is allowed too'", () => {
    // The difference between `roles.length === 1 && roles[0] === "owner"` and
    // `roles.includes("owner")` is the whole slice: the owner is allowed to do
    // essentially everything, so the looser version would call almost every
    // permission owner-only and the leak detector would go quiet forever.
    const ownerAlso = ALL_PERMISSIONS.filter((p) => rolesForPermission(p).includes("owner"));
    const ownerOnly = ownerOnlyPermissions();
    expect(
      ownerAlso.length,
      "sanity: the owner is allowed far more than the owner-only set",
    ).toBeGreaterThan(ownerOnly.length + 10);
    for (const p of ownerOnly) {
      expect(rolesForPermission(p), `${p} must admit the owner and nobody else`).toEqual([
        "owner",
      ]);
    }
  });

  it("agrees with the matrix for every permission and every role", () => {
    for (const p of ALL_PERMISSIONS) {
      const derived = isOwnerOnlyPermission(p);
      const actual = ALL_ROLES.every((r) => (r === "owner" ? can(r, p) : !can(r, p)));
      expect(derived, `${p}`).toBe(actual);
    }
  });
});

/* ══════════════════════════════════════════════════════════════════════════ */
/* N8  the database door, not just the page door                              */
/* ══════════════════════════════════════════════════════════════════════════ */

describe("N8 migration 0193 locks the Security Log at the database", () => {
  const MIGRATION = readFileSync(
    join(REPO, "supabase", "migrations", "0193_security_log_owner_only.sql"),
    "utf8",
  );

  it("re-gates the read policy to is_owner()", () => {
    expect(MIGRATION).toContain("create policy audit_owner_read on public.audit_logs");
    expect(MIGRATION).toContain("for select using (public.is_owner())");
  });

  it("drops BOTH historical policy names, so it lands on any older database", () => {
    // The database could be at 0001 (audit_staff_read) or at 0130
    // (audit_admin_read). Dropping only one would leave the other in place and
    // RLS is permissive: a second read policy would silently re-open the table.
    expect(MIGRATION).toContain("drop policy if exists audit_staff_read on public.audit_logs;");
    expect(MIGRATION).toContain("drop policy if exists audit_admin_read on public.audit_logs;");
    expect(MIGRATION).toContain("drop policy if exists audit_owner_read on public.audit_logs;");
  });

  it("never weakens the read gate back to is_admin() or is_staff()", () => {
    const policySection = MIGRATION.slice(MIGRATION.indexOf("§1"));
    expect(policySection).not.toMatch(/using\s*\(\s*public\.is_admin\(\)\s*\)/);
    expect(policySection).not.toMatch(/using\s*\(\s*public\.is_staff\(\)\s*\)/);
  });

  it("keeps history append-only, including against the service role", () => {
    expect(MIGRATION).toContain(
      "revoke update, delete on table public.audit_logs from anon, authenticated, service_role;",
    );
  });

  it("does NOT touch insert, or the log would stop recording", () => {
    // Tightening SELECT must not blind the log. Writes come from the service
    // role, which bypasses RLS, so there is nothing to change here -- and a
    // future edit that adds an insert policy should have to think about it.
    expect(MIGRATION).not.toMatch(/for\s+insert/i);
    expect(MIGRATION).not.toMatch(/revoke\s+insert/i);
  });

  it("refuses to run out of order, naming the file to run first", () => {
    expect(MIGRATION).toContain("MIGRATION_OUT_OF_ORDER");
    expect(MIGRATION).toContain("0185_books_owner_only.sql");
    expect(MIGRATION).toContain("to_regprocedure('public.is_owner()') is null");
    expect(MIGRATION).toContain("Nothing was changed.");
  });

  it("says the same word as the page it is protecting", () => {
    // The whole point: the database gate and the application gate must not
    // drift. 0130's comment claimed they matched, and this slice made that
    // claim false -- which is how this file came to exist.
    const page = readFileSync(join(REPO, "src", "app", "admin", "audit", "page.tsx"), "utf8");
    expect(guardPermission(extractPageGuard(page))).toBe("audit.view");
    expect(rolesForPermission("audit.view")).toEqual(["owner"]);
    expect(MIGRATION).toContain("public.is_owner()");
    expect(MIGRATION).toContain('requirePermission("audit.view")');
  });

  it("is honest about what it does and does not lock today", () => {
    // Standing rule 12/29: the readers all use the service role, so this is
    // defence in depth rather than today's lock. Overstating it would be a
    // silent plug of a different kind -- a security claim nobody verified.
    expect(MIGRATION).toContain("createSupabaseAdminClient()");
    expect(MIGRATION.toLowerCase()).toContain("bypasses row-level security");
  });
});
