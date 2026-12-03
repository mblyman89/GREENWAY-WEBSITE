// Role definitions + permission helpers for the Greenway back office.
import type { StaffRole } from "@/lib/supabase/types";

export const ROLE_LABELS: Record<StaffRole, string> = {
  owner: "Owner",
  admin: "Admin",
  manager: "Manager",
  content_editor: "Content Editor",
  staff: "Budtender / Staff",
  readonly: "Read-only / Analyst",
};

export const ROLE_DESCRIPTIONS: Record<StaffRole, string> = {
  owner: "Full access including user management, settings, and publish approvals.",
  admin: "Full access including user management and settings.",
  manager: "Menu imports, promotions, orders, content, vendors, and reports.",
  content_editor: "Blog, banners, page text, and media library.",
  staff: "Order dashboard, loyalty review, and limited reporting.",
  readonly: "Reporting and exports only.",
};

// Ordered most→least privileged for simple hierarchy checks.
export const ROLE_RANK: Record<StaffRole, number> = {
  owner: 100,
  admin: 90,
  manager: 70,
  content_editor: 50,
  staff: 30,
  readonly: 10,
};

export const ALL_ROLES: StaffRole[] = [
  "owner",
  "admin",
  "manager",
  "content_editor",
  "staff",
  "readonly",
];

/** Permission keys used across the admin to gate UI + actions. */
export type Permission =
  | "dashboard.view"
  | "menu.import"
  | "menu.publish"
  | "menu.publish.open_reviews"
  | "orders.view"
  | "orders.manage"
  | "promotions.manage"
  | "media.manage"
  | "vendors.manage"
  | "vendors.reassign"
  | "payables.manage"
  | "products.enrich"
  | "content.edit"
  | "blog.manage"
  | "loyalty.view"
  | "loyalty.manage"
  | "customers.manage"
  | "inventory.manage"
  | "inventory.count"
  | "inventory.audit"
  | "inventory.cost.fill"
  | "merch.remove"
  | "merch.publish"
  | "merch.refund"
  | "newsletter.broadcast"
  | "inventory.recall.release"
  | "inventory.destruction.cancel"
  | "inventory.vendor_return.cancel"
  | "compliance.calendar"
  | "reports.view"
  | "books.view"
  | "financials.view"
  | "finances.view"
  | "users.manage"
  | "audit.view"
  | "settings.manage"
  | "ach.act"
  | "ach.request"
  | "cultivera.benchmark"
  | "registers.lockdown"
  | "staffing.manage"
  | "staffing.lifecycle"
  | "registers.warnings"
  | "timeclock.use"
  | "medical.manage"
  | "sales_limit.override";

// Role → granted permissions. Higher roles inherit by explicit listing to keep
// the matrix auditable and obvious.
const MATRIX: Record<Permission, StaffRole[]> = {
  "dashboard.view": ["owner", "admin", "manager", "content_editor", "staff", "readonly"],
  "menu.import": ["owner", "admin", "manager"],
  "menu.publish": ["owner", "admin", "manager"],
  // R14a: publish a POS import while fact-review rows are still pending
  // ("publish now, fix after", owner Round 14). Owner + admin only: it is the
  // one decision that sends undecided rows live, so it is narrower than
  // menu.publish. The rows stay pending and nothing is approved for anyone.
  "menu.publish.open_reviews": ["owner", "admin"],
  "orders.view": ["owner", "admin", "manager", "staff"],
  "orders.manage": ["owner", "admin", "manager", "staff"],
  "promotions.manage": ["owner", "admin", "manager"],
  "media.manage": ["owner", "admin", "manager", "content_editor"],
  "vendors.manage": ["owner", "admin", "manager", "content_editor"],
  // VB S1: CHANGING WHICH VENDOR a product came from. Owner alone.
  //
  // OWNER DECISION, recorded verbatim (Michael, Vendors & Brands round):
  //   "Changing vendors should be hard blocked by all but the owner. I don't
  //    think we are legally allowed to be able to change the vendor, so just in
  //    case, I will retain sole access to that feature for now."
  //
  // The vendor on a lot is the licensed supplier CCRS traces the product to.
  // Brands stay editable under inventory.manage / vendors.manage; this gates
  // only a write that changes an existing lot's vendor_id (inventory detail
  // vendor select, the paperwork ledger move, vendor merges, which re-point
  // every lot of the merged card). See docs/VENDOR-BRAND-CONNECTIVITY.md 4.5.
  "vendors.reassign": ["owner"],
  // W10 (owner decision, Q2): the purchase manager runs Accounts Payable.
  // Scoped permission — AP was previously gated behind settings.manage, which
  // dragged in user management and store settings just to pay a vendor.
  // Payments remain drafts-only (NACHA file for manual bank upload / recorded
  // manual payments); nothing is transmitted from the app.
  "payables.manage": ["owner", "admin", "manager"],
  "products.enrich": ["owner", "admin", "manager", "content_editor"],
  "content.edit": ["owner", "admin", "manager", "content_editor"],
  "blog.manage": ["owner", "admin", "manager", "content_editor"],
  "loyalty.view": ["owner", "admin", "manager", "staff"],
  "loyalty.manage": ["owner", "admin", "manager", "staff"],
  "customers.manage": ["owner", "admin", "manager", "staff"],
  "inventory.manage": ["owner", "admin", "manager"],
  // books-23: COUNTING the shelf, which is not the same act as managing
  // inventory. Recording a blind physical count is floor work; deciding what a
  // difference means, and what it costs, is not.
  //
  // OWNER DECISION, recorded verbatim (Michael, books-23):
  //   "For question 3, yes any employee can count, it should be a blind count
  //    without cost, variances, or the approve button."
  //
  // Why this is not simply `requireStaff()`: requireStaff() only proves somebody
  // is logged in, which in role terms is dashboard.view -- and that includes
  // "readonly", described in this same file as "Reporting and exports only".
  // Handing an analyst role the ability to write counts onto the shelf record
  // would be a widening nobody asked for. It also includes content_editor, who
  // has no reason to be on the sales floor at all. This permission names the
  // four roles that actually work the floor.
  //
  // The count sheet is structurally blind: CountSheetLine (audit-hub-store.ts)
  // carries no cost, no variance and no system quantity, so this permission
  // cannot leak what the count is worth even if the page tried.
  "inventory.count": ["owner", "admin", "manager", "staff"],
  // books-23: APPROVING an inventory audit -- the scope, the reasons, and the
  // journal entry that posts the shrink to the books. Owner alone.
  //
  // OWNER DECISION, recorded verbatim (Michael, books-23):
  //   "4, yes, I am the only one that can approve an audit and create an audit.
  //    Anything accounting, bookkeeping, taxes, finance, should be hard gated to
  //    me only."
  //
  // This is separate from inventory.manage on purpose: that grants manager, and
  // a manager approving a write-off is a manager deciding cost of goods sold.
  // Migration 0191 already gates inventory_audit_sessions on is_owner() and the
  // posting RPC in 0192 raises INVENTORY_AUDIT_FORBIDDEN unless is_owner(), so
  // this list MUST stay equal to ["owner"] alone -- otherwise the page invites
  // someone in and the database refuses them, and the "fix" someone reaches for
  // is loosening the DATABASE.
  "inventory.audit": ["owner"],
  // S33-NC: key a MISSING ($0.00) non-cannabis unit cost. Owner decision
  // D-R3-1, verbatim (Michael, Round 6): "owner and admin can add cost if
  // missing. … It can only be used for non cannabis inventory."
  // Separate from inventory.manage on purpose: that one also grants manager,
  // and the owner named only owner and admin. Cannabis cost entry is NOT built.
  "inventory.cost.fill": ["owner", "admin"],
  // Phase 4 (G-30A). D47, Michael verbatim: "Q05b-3- owner and admin."
  // Removing a product from greenwaymerch.com (the merch page "Remove...")
  // is owner/admin only; managers keep Hide / Put back (inventory.manage).
  "merch.remove": ["owner", "admin"],
  // D232 (SOP-11 Q-11-1). Michael verbatim: "Q1: owner/admin." Pressing
  // Publish to greenwaymerch.com puts a product on sale (the shop charges
  // cards for it), so it is owner/admin only. Designers keep content.edit
  // for every other Merch Studio tab.
  "merch.publish": ["owner", "admin"],
  // D232 M-7 (SOP-11 Q-11-4). Michael verbatim: "Q4: guidance first, but
  // build the button too please and all that goes with it." Refunding a
  // greenwaymerch.com customer (or releasing a card hold) moves the LLC's
  // money, so it is owner/admin only, like Publish.
  "merch.refund": ["owner", "admin"],
  // D237 N-1 (SOP-22 Q-22-3, G-111, F-22-17). Michael approved the
  // recommendation: "Owner and admin only; managers and content editors can
  // prepare and test." Sending a newsletter to the whole loyalty list cannot
  // be undone, so it is owner/admin. Test sends stay on blog.manage.
  "newsletter.broadcast": ["owner", "admin"],
  // Fix Phase 1.1 (G-22 req 4): lifting a recall hold (Recalled -> anything
  // else). D37, Michael verbatim: "Q-05a-2- admin. No back up. Just my manager
  // and I." The admin is the recall coordinator, and releasing a hold is the
  // coordinator's job; the owner keeps it too. Managers may still PLACE a hold
  // (inventory.manage), because a hold only protects customers.
  "inventory.recall.release": ["owner", "admin"],
  // Fix Phase 1.3 (G-28 req 6, F-15-9): stopping a scheduled destruction.
  // SOP-15 §2 store rule 3: "Only the owner cancels a scheduled destruction".
  // Scheduling and completing stay on inventory.manage.
  "inventory.destruction.cancel": ["owner"],
  // Fix Phase 1.5 (G-42 req 5): cancelling a vendor return releases its
  // reserved units back into sale. SOP-15 §4.12: owner only. Logging and the
  // manifest steps stay on inventory.manage.
  "inventory.vendor_return.cancel": ["owner"],
  "reports.view": ["owner", "admin", "manager", "readonly"],
  // F5-K: the GENERAL LEDGER / books. This is DELIBERATELY a separate
  // permission from "reports.view", which also grants manager and readonly.
  // The database gates every accounting RPC on is_owner() = owner (migration
  // 0185). If the books nav were hung off reports.view, a manager would see the
  // link, click it, and hit a raw database refusal -- and the "fix" someone
  // would reach for is loosening the DATABASE, which would hand over the entire
  // ledger.
  //
  // OWNER DECISION, recorded verbatim (Michael, 2026-08-17):
  //   "I know at the beginning of the books build I wanted it to be owner and
  //    admin, but I've changed my mind, there is no reason anyone else needs to
  //    see my books or my financials ever, so I want strict controls over all of
  //    those things. The only thing an admin can do is pay vendors and pay
  //    employees."
  //
  // This list MUST stay equal to ["owner"] alone; the test in books-view-core.ts
  // asserts it against the page gate, and a mutation test proves re-adding admin
  // fails the build.
  "books.view": ["owner"],
  // The financial REPORTS (P&L, sales, COGS, excise, cash, the Sage journal and
  // COA mapping, and the CSV exports of all of it). Split out from reports.view
  // -- which grants manager and readonly -- for exactly the reason above. Same
  // owner decision, same rule: owner alone.
  "financials.view": ["owner"],
  // F6-K (slice books-06): the MONEY PAGES -- the bank feed (Plaid), the
  // ATM vault, the crypto treasury, and the loans owed to and by the owner.
  // These pages were previously gated behind "settings.manage", which also
  // grants ADMIN. That was the last hole in the owner gate: an admin could
  // not open the books, but could still open /admin/atm, /admin/crypto and
  // /admin/loans and read every balance, every bank transaction, and every
  // note payable -- i.e. reconstruct the financial statements the books
  // permission was written to hide.
  //
  // OWNER DECISION, recorded verbatim (Michael, 2026-08-17):
  //   "there is no reason anyone else needs to see my books or my financials
  //    ever, so I want strict controls over all of those things. The only
  //    thing an admin can do is pay vendors and pay employees."
  //
  // Paying vendors and paying employees is "payables.manage" + "staffing.manage",
  // both of which still include admin. Nothing an admin needs was taken away.
  //
  // This list MUST stay equal to ["owner"] alone. Migration 0190 re-gates the
  // 25 underlying tables from is_staff() to is_owner(), so a non-owner who
  // reached these pages would hit a raw database refusal anyway -- and the
  // "fix" someone would reach for is loosening the DATABASE. Keep the page
  // gate and the database gate saying the same word: owner.
  "finances.view": ["owner"],
  // books-23: THE COMPLIANCE CALENDAR (/admin/compliance/calendar).
  //
  // Michael, verbatim: "I want it to be for me alone too, the employees should
  // not be harassed by the system for my not making a payment or filing a
  // report etc. I'll keep that burden for myself."
  //
  // It used to ride on "settings.manage" (owner + admin), and the dashboard
  // banner it feeds was shown to ALL SIX ROLES -- so a budtender saw a red
  // "3 compliance obligations are past due" card linking to a page that would
  // then refuse them. Nagging someone about a filing they cannot make, cannot
  // see, and are not responsible for.
  //
  // A SEPARATE PERMISSION RATHER THAN "finances.view": that one is labelled
  // "View money accounts (bank feed, ATM vault, crypto, loans)" and reusing it
  // would make a CCTV retention spot-check and a scale calibration into
  // "money accounts". Same reasoning that made inventory.count the right answer
  // instead of requireStaff(): the honest gate is the narrow one, and a
  // permission whose label misdescribes what it guards is a standing-rule-44
  // lie waiting for the next reader.
  //
  // Both resolve to ["owner"] today, so this costs nothing now and keeps the
  // two ideas separable later -- if a compliance manager is ever hired, this is
  // the single line that changes, and it will not hand them the bank feed.
  "compliance.calendar": ["owner"],
  "users.manage": ["owner", "admin"],
  // books-22: THE SECURITY LOG (/admin/audit, renamed from "Audit Log").
  //
  // This used to ride on "users.manage", which is ["owner","admin"] and is ALSO
  // the gate for /admin/users. That coupling meant the log could not be taken
  // away from the admin without also taking away user management -- which the
  // owner did NOT ask for. Hence a scoped permission.
  //
  // OWNER DECISION, recorded verbatim (Michael, books-22):
  //   "I am fine with my admin manager to pay employees and vendors, but they
  //    shouldn't be able to see my personal finances, the plaid feeds, the
  //    crypto, the atm, or the audit log, which you are right, let's change it
  //    to be Security Log. I do also want you to make sure the doors are all
  //    closed and locked tight."
  //
  // The log records every action every user takes, including the owner's. It is
  // the record an admin would have to edit to hide something, so the admin is
  // exactly who should not be reading it. Renamed to "Security Log" because
  // "Audit Log" sat one menu away from "Inventory Auditing" and the two mean
  // completely different things (standing rule 42).
  //
  // This list MUST stay equal to ["owner"] alone. /admin/audit reads audit_logs
  // through the SERVICE ROLE client, which bypasses RLS -- so this page gate is
  // the real lock, not a convenience. Migration 0193 additionally re-gates the
  // table's SELECT policy from is_admin() to is_owner() so both layers say the
  // same word; nav-gate-core.test.ts asserts all of it.
  "audit.view": ["owner"],
  "settings.manage": ["owner", "admin"],
  // R41 S0: ACH authority. Owner decisions, verbatim (rounds 5 and 6):
  //   Michael acts alone on everything; Stephen (admin) gathers and records,
  //   and his live ACH changes wait for Michael's approval. D-6 final:
  //   "I think I like option b better now that I think of it. Please build it
  //   that way." (option B: Stephen's stop-the-money actions take effect at
  //   once and land on Michael's review list.)
  // ach.act MUST stay equal to ["owner"]: migration 0271's
  // ach_actor_is_owner() is the same rule inside the database, and a vitest
  // pins both. The routing itself lives in src/lib/auth/ach-authority-core.ts.
  "ach.act": ["owner"],
  "ach.request": ["owner", "admin"],
  // CVB-5 (owner request 2026-11-01, verbatim in docs/sop-program/00-OWNER-REQUEST-VERBATIM.md):
  // "This will be owner only access." The Cultivera archive page and the Reports -> Cultivera
  // Benchmark tab. Every 0337 table is service_role only; this gate is checked on every page and
  // every server action.
  "cultivera.benchmark": ["owner"],
  // D146 (owner, 2026-11-03): "make the iPad behavior set in stone and
  // something only I can undo." The iPad lockdown policy and the setup
  // checklist on Registers → iPad setup. MUST stay ["owner"] alone (pinned by
  // tests/compliance/d142-ipad-lockdown.test.ts); managers can VIEW the page
  // through registers.view but cannot change anything on it.
  "registers.lockdown": ["owner"],
  "staffing.manage": ["owner", "admin", "manager"],
  // Phase 0.3 (G-59, D74): Activate, Terminate and Rehire are owner and admin
  // only. Michael: "I would like to modify this to be owner admin only. No
  // manager access." Managers keep everything else on the file.
  "staffing.lifecycle": ["owner", "admin"],
  // Fix Phase 2.3 (G-03, owner D7): the over/short warnings screen. Michael:
  // "It should be an admin only screen placed in the most logical place to
  // put it for me to interact with." Owner and admin; never manager or below.
  "registers.warnings": ["owner", "admin"],
  // Task S-b: the time clock previously piggybacked on "loyalty.view" as a
  // proxy for "any active floor staff". A scoped permission keeps the matrix
  // honest (same roles — no behavior change, clearer intent).
  "timeclock.use": ["owner", "admin", "manager", "staff"],
  "medical.manage": ["owner", "admin", "manager"],
  // Authorizing an OVER-LIMIT sale is a manager+ decision (Slice 109). Regular
  // staff/clerks cannot override the statutory transaction limit.
  "sales_limit.override": ["owner", "admin", "manager"],
};

export function can(role: StaffRole | null | undefined, permission: Permission): boolean {
  if (!role) return false;
  return MATRIX[permission]?.includes(role) ?? false;
}

/** Plain-language label for each permission, for the admin permission matrix. */
export const PERMISSION_LABELS: Record<Permission, string> = {
  "dashboard.view": "View the dashboard",
  "menu.import": "Import & stage the menu",
  "menu.publish": "Publish the menu live",
  "menu.publish.open_reviews": "Publish now, fix after (products still awaiting review; owner & admin)",
  "orders.view": "View orders",
  "orders.manage": "Update order status",
  "promotions.manage": "Manage promotions & specials",
  "media.manage": "Manage the media library",
  "vendors.manage": "Manage vendors & brands",
  "payables.manage": "Pay vendors (accounts payable — drafts only)",
  "products.enrich": "Enrich products (descriptions, photos)",
  "content.edit": "Edit site content & page text",
  "blog.manage": "Write & publish blog posts",
  "loyalty.view": "View loyalty signups",
  "loyalty.manage": "Process loyalty signups",
  "customers.manage": "Manage customer & patient records",
  "inventory.manage": "Manage inventory lots, COAs & manifests",
  "inventory.count": "Count the shelf (blind physical counts)",
  "inventory.audit": "Approve & post inventory audits (owner only)",
  "vendors.reassign": "Change which vendor a product came from, move lots between vendors, merge vendors (owner only)",
  "inventory.cost.fill": "Key a missing non-cannabis unit cost (owner & admin)",
  "merch.remove": "Remove a product from greenwaymerch.com (owner & admin)",
  "merch.publish": "Publish a product to greenwaymerch.com (owner & admin)",
  "merch.refund": "Refund a greenwaymerch.com order or release its card hold (owner & admin)",
  "newsletter.broadcast": "Send a newsletter to the whole loyalty list (owner & admin)",
  "inventory.recall.release": "Release a recall hold on a lot (owner & admin, recall coordinator)",
  "inventory.destruction.cancel": "Cancel a scheduled destruction (owner only)",
  "inventory.vendor_return.cancel": "Cancel a vendor return and release its reserved units (owner only)",
  "reports.view": "View reports & exports",
  "books.view": "View the accounting books (general ledger)",
  "financials.view": "View financial reports & accounting exports",
  "finances.view": "View money accounts (bank feed, ATM vault, crypto, loans)",
  "compliance.calendar": "Track filing & compliance deadlines (owner only)",
  "users.manage": "Manage staff & roles",
  "audit.view": "Read the Security Log (who did what, and when)",
  "settings.manage": "Change settings",
  "ach.act": "Change live ACH banking alone (owner only)",
  "ach.request": "Ask for ACH banking changes (owner approves)",
  "cultivera.benchmark": "Cultivera archive & benchmark, build-cost payback (owner only)",
  "registers.lockdown": "iPad register lockdown policy & setup checklist (owner only)",
  "staffing.manage": "Manage employees, shifts & time clock",
  "staffing.lifecycle": "Activate, terminate & rehire employees (owner & admin)",
  "registers.warnings": "See over/short warnings over $5 (owner & admin)",
  "timeclock.use": "Clock in & out (time clock)",
  "medical.manage": "Issue & manage medical recognition cards (consultant)",
  "sales_limit.override": "Authorize an over-limit sale (logged override)",
};

/** Display order for the matrix rows (grouped roughly by area). */
export const ALL_PERMISSIONS: Permission[] = [
  "dashboard.view",
  "orders.view",
  "orders.manage",
  "loyalty.view",
  "loyalty.manage",
  "customers.manage",
  "medical.manage",
  "inventory.manage",
  "inventory.count",
  "inventory.audit",
  "vendors.reassign",
  "inventory.cost.fill",
  "merch.remove",
  "merch.publish",
  "merch.refund",
  "newsletter.broadcast",
  "inventory.recall.release",
  "inventory.destruction.cancel",
  "inventory.vendor_return.cancel",
  "menu.import",
  "menu.publish",
  "menu.publish.open_reviews",
  "promotions.manage",
  "products.enrich",
  "vendors.manage",
  "payables.manage",
  "content.edit",
  "blog.manage",
  "media.manage",
  "reports.view",
  "books.view",
  "financials.view",
  "finances.view",
  "compliance.calendar",
  "staffing.manage",
  "staffing.lifecycle",
  "registers.warnings",
  "timeclock.use",
  "sales_limit.override",
  "users.manage",
  "audit.view",
  "settings.manage",
  "ach.act",
  "ach.request",
  "cultivera.benchmark",
  "registers.lockdown",
];

/**
 * Read-only snapshot of which roles hold a given permission. Returned as a
 * copy so callers (e.g. the visual permission matrix) can't mutate the matrix.
 */
export function rolesForPermission(permission: Permission): StaffRole[] {
  return [...(MATRIX[permission] ?? [])];
}

export function isAdminRole(role: StaffRole | null | undefined): boolean {
  return role === "owner" || role === "admin";
}

/**
 * True only for the store OWNER. Use this to gate owner-reserved controls (e.g.
 * editing statutory sales limits) that even admins should NOT be able to change.
 */
export function isOwnerRole(role: StaffRole | null | undefined): boolean {
  return role === "owner";
}

export function atLeast(role: StaffRole | null | undefined, min: StaffRole): boolean {
  if (!role) return false;
  return ROLE_RANK[role] >= ROLE_RANK[min];
}
