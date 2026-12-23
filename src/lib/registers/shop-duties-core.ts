/**
 * src/lib/registers/shop-duties-core.ts   (D-LIST-2 S5)  PURE, zero I/O.
 *
 * OWNER (verbatim): "Add daily shop related tasks to my day page. Like cleaning
 * the bathroom, dusting, cleaning the sales floor products and cases. Setting
 * promotions and discounts. Enrich products. Make marketing content.
 * Newsletter. Website updates. Social media posts. Thursdays sales selection.
 * Holiday related content. In store media. Seo work so it doesn't go
 * unnoticed. Check alarm batteries. Check supply of supplies and report to me
 * and the system what we need for the shop. And I can check them off as I
 * complete them."
 * "give me the option to have the system text the on shift employees every set
 * frequency until they have been done and checked off the list."
 * "please help me make the list and organize it well and make it professional
 * and of enterprise level of quality for the my day. Use tabs if you need."
 *
 * WHAT THIS FILE DECIDES
 *   - the cadence model: daily, weekly (due on a weekday, Monday-first week),
 *     monthly (due on a day of the month, 1-28);
 *   - each duty's period key (the day / the week's Monday / the 1st), so one
 *     check-off covers exactly one period and a UNIQUE index can enforce it;
 *   - each duty's state today: done / overdue / due / upcoming;
 *   - who may check a duty off (staff / manager / owner duties);
 *   - the text-reminder plan: inside the owner's hours, one send per
 *     frequency slot (claimed by key in compliance_reminder_log), only while a
 *     staff or manager duty is due and open, never owner-only duties;
 *   - validation of every form (duty editor, supply report, reminder settings).
 *
 * The seed catalog lives in migration 0389 (owner-editable afterwards); the
 * same keys are listed in SEED_DUTY_KEYS so a test can pin the two together.
 */

export const MY_DAY_DUTIES_HREF = "/admin/registers/my-day?tab=duties";

export const DUTY_CATEGORIES = ["facilities", "merchandising", "marketing", "safety", "supplies"] as const;
export type DutyCategory = (typeof DUTY_CATEGORIES)[number];

export const DUTY_CATEGORY_LABELS: Record<DutyCategory, string> = {
  facilities: "Cleaning & facilities",
  merchandising: "Merchandising & promotions",
  marketing: "Marketing & content",
  safety: "Safety & compliance",
  supplies: "Supplies",
};

export const DUTY_CATEGORY_ICONS: Record<DutyCategory, string> = {
  facilities: "🧽",
  merchandising: "🏷️",
  marketing: "📣",
  safety: "🛡️",
  supplies: "📦",
};

export const CADENCES = ["daily", "weekly", "monthly"] as const;
export type Cadence = (typeof CADENCES)[number];

export const ASSIGNEES = ["staff", "manager", "owner"] as const;
export type Assignee = (typeof ASSIGNEES)[number];

export const ASSIGNEE_LABELS: Record<Assignee, string> = {
  staff: "Anyone on shift",
  manager: "Manager",
  owner: "Owner",
};

/** 0 Sunday ... 6 Saturday (JS getUTCDay order). */
export const WEEKDAY_LABELS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;

export type Duty = {
  id: string;
  dutyKey: string | null;
  category: DutyCategory;
  title: string;
  detail: string | null;
  cadence: Cadence;
  /** weekly only: the weekday it is due (0-6). */
  weekday: number | null;
  /** monthly only: the day of the month it is due (1-28). */
  monthDay: number | null;
  assignee: Assignee;
  href: string | null;
  nag: boolean;
  sortOrder: number;
  active: boolean;
};

export type Completion = {
  id: string;
  dutyId: string;
  periodKey: string;
  completedAt: string;
  completedByName: string;
  completedBy: string | null;
  note: string | null;
};

export type DutyState = "done" | "overdue" | "due" | "upcoming";

// ── Dates ────────────────────────────────────────────────────────────────

export function isDay(d: unknown): d is string {
  return typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(`${d}T12:00:00Z`));
}

function utc(day: string): Date {
  return new Date(`${day}T12:00:00Z`);
}

export function weekdayOf(day: string): number {
  return utc(day).getUTCDay();
}

/** Monday-first position: Monday 0 ... Sunday 6. */
export function mondayIndex(weekday: number): number {
  return (weekday + 6) % 7;
}

export function mondayOf(day: string): string {
  const d = utc(day);
  d.setUTCDate(d.getUTCDate() - mondayIndex(d.getUTCDay()));
  return d.toISOString().slice(0, 10);
}

/** The period one check-off covers. */
export function periodKeyFor(cadence: Cadence, day: string): string {
  if (!isDay(day)) throw new Error(`SHOP_DUTY_BAD_DAY: "${String(day)}" is not a date (YYYY-MM-DD).`);
  if (cadence === "daily") return day;
  if (cadence === "weekly") return mondayOf(day);
  return `${day.slice(0, 7)}-01`;
}

export function cadenceLabel(d: Pick<Duty, "cadence" | "weekday" | "monthDay">): string {
  if (d.cadence === "daily") return "Every day";
  if (d.cadence === "weekly") return `Weekly, due ${WEEKDAY_LABELS[d.weekday ?? 1]}`;
  const n = d.monthDay ?? 1;
  const suffix = n % 10 === 1 && n !== 11 ? "st" : n % 10 === 2 && n !== 12 ? "nd" : n % 10 === 3 && n !== 13 ? "rd" : "th";
  return `Monthly, due the ${n}${suffix}`;
}

/** Not done yet: is it due today, already late, or later this period? */
export function openState(d: Pick<Duty, "cadence" | "weekday" | "monthDay">, day: string): Exclude<DutyState, "done"> {
  if (d.cadence === "daily") return "due";
  if (d.cadence === "weekly") {
    const today = mondayIndex(weekdayOf(day));
    const due = mondayIndex(d.weekday ?? 1);
    return today > due ? "overdue" : today === due ? "due" : "upcoming";
  }
  const dom = Number(day.slice(8, 10));
  const due = d.monthDay ?? 1;
  return dom > due ? "overdue" : dom === due ? "due" : "upcoming";
}

// ── The board ────────────────────────────────────────────────────────────

export type BoardItem = { duty: Duty; periodKey: string; state: DutyState; completion: Completion | null };
export type BoardGroup = { category: DutyCategory; items: BoardItem[]; done: number; open: number };
export type DutyBoard = {
  day: string;
  groups: BoardGroup[];
  /** Due or overdue and not done (the number the tab and the texts show). */
  openNow: number;
  overdue: number;
  doneCount: number;
  total: number;
};

const STATE_ORDER: Record<DutyState, number> = { overdue: 0, due: 1, upcoming: 2, done: 3 };

export function buildDutyBoard(duties: readonly Duty[], completions: readonly Completion[], day: string): DutyBoard {
  const byKey = new Map<string, Completion>();
  for (const c of completions) byKey.set(`${c.dutyId}|${c.periodKey}`, c);
  const groups: BoardGroup[] = [];
  let openNow = 0;
  let overdue = 0;
  let doneCount = 0;
  let total = 0;
  for (const category of DUTY_CATEGORIES) {
    const items: BoardItem[] = duties
      .filter((d) => d.active && d.category === category)
      .map((duty) => {
        const periodKey = periodKeyFor(duty.cadence, day);
        const completion = byKey.get(`${duty.id}|${periodKey}`) ?? null;
        const state: DutyState = completion ? "done" : openState(duty, day);
        return { duty, periodKey, state, completion };
      })
      .sort((a, b) => STATE_ORDER[a.state] - STATE_ORDER[b.state] || a.duty.sortOrder - b.duty.sortOrder || a.duty.title.localeCompare(b.duty.title));
    if (items.length === 0) continue;
    const done = items.filter((i) => i.state === "done").length;
    const open = items.filter((i) => i.state === "due" || i.state === "overdue").length;
    openNow += open;
    overdue += items.filter((i) => i.state === "overdue").length;
    doneCount += done;
    total += items.length;
    groups.push({ category, items, done, open });
  }
  return { day, groups, openNow, overdue, doneCount, total };
}

// ── Who may check off ────────────────────────────────────────────────────

export type RoleName = "owner" | "admin" | "manager" | "staff" | string;

export function canCompleteDuty(role: RoleName | null | undefined, assignee: Assignee): boolean {
  if (!role) return false;
  if (assignee === "owner") return role === "owner";
  if (assignee === "manager") return role === "owner" || role === "admin" || role === "manager";
  return role === "owner" || role === "admin" || role === "manager" || role === "staff";
}

/** Undo: the person who checked it, or a manager / admin / owner. */
export function canUndoCompletion(role: RoleName | null | undefined, actorId: string, completedBy: string | null): boolean {
  if (role === "owner" || role === "admin" || role === "manager") return true;
  return Boolean(completedBy) && completedBy === actorId;
}

export function canResolveSupply(role: RoleName | null | undefined): boolean {
  return role === "owner" || role === "admin" || role === "manager";
}

// ── Validation ───────────────────────────────────────────────────────────

export type Checked<T> = { ok: true; value: T } | { ok: false; message: string };

export function checkNote(raw: unknown, max = 500): Checked<string | null> {
  const v = String(raw ?? "").trim();
  if (v.length > max) return { ok: false, message: `The note is longer than ${max} characters. Nothing was saved.` };
  return { ok: true, value: v || null };
}

export type DutyDraft = Omit<Duty, "id" | "dutyKey" | "active"> & { active: boolean };

function oneOf<T extends string>(list: readonly T[], v: unknown): v is T {
  return typeof v === "string" && (list as readonly string[]).includes(v);
}

/** Links stay inside the back office (no open redirects from a duty). */
export function safeHref(raw: unknown): string | null {
  const v = String(raw ?? "").trim();
  if (!v) return null;
  return /^\/admin(\/|\?|$)/.test(v) && !v.includes("//") && v.length <= 200 ? v : null;
}

export function checkDutyDraft(raw: Record<string, unknown>): Checked<DutyDraft> {
  const title = String(raw.title ?? "").trim();
  if (title.length < 3 || title.length > 160) return { ok: false, message: "The duty needs a title (3 to 160 characters). Nothing was saved." };
  const detail = String(raw.detail ?? "").trim();
  if (detail.length > 600) return { ok: false, message: "The how-to is longer than 600 characters. Nothing was saved." };
  if (!oneOf(DUTY_CATEGORIES, raw.category)) return { ok: false, message: "Choose a tab (category) for the duty. Nothing was saved." };
  if (!oneOf(CADENCES, raw.cadence)) return { ok: false, message: "Choose how often the duty is due. Nothing was saved." };
  if (!oneOf(ASSIGNEES, raw.assignee)) return { ok: false, message: "Choose who the duty is for. Nothing was saved." };
  const cadence = raw.cadence;
  let weekday: number | null = null;
  let monthDay: number | null = null;
  if (cadence === "weekly") {
    weekday = Number(raw.weekday);
    if (!Number.isInteger(weekday) || weekday < 0 || weekday > 6) return { ok: false, message: "Choose the weekday a weekly duty is due. Nothing was saved." };
  }
  if (cadence === "monthly") {
    monthDay = Number(raw.monthDay);
    if (!Number.isInteger(monthDay) || monthDay < 1 || monthDay > 28) return { ok: false, message: "A monthly duty is due on day 1 to 28 (every month has those). Nothing was saved." };
  }
  const hrefRaw = String(raw.href ?? "").trim();
  const href = safeHref(hrefRaw);
  if (hrefRaw && !href) return { ok: false, message: "The link must be a back-office page starting with /admin. Nothing was saved." };
  const n = Number(String(raw.sortOrder ?? "").trim() || "100");
  if (!Number.isInteger(n) || n < 0 || n > 100000) return { ok: false, message: "Order is a whole number (0 or more). Nothing was saved." };
  return {
    ok: true,
    value: {
      category: raw.category as DutyCategory,
      title,
      detail: detail || null,
      cadence,
      weekday,
      monthDay,
      assignee: raw.assignee as Assignee,
      href,
      nag: raw.nag === true || raw.nag === "on",
      sortOrder: n,
      active: raw.active === undefined ? true : raw.active === true || raw.active === "on",
    },
  };
}

export const SUPPLY_URGENCIES = ["low", "soon", "out"] as const;
export type SupplyUrgency = (typeof SUPPLY_URGENCIES)[number];
export const SUPPLY_URGENCY_LABELS: Record<SupplyUrgency, string> = {
  low: "Running low",
  soon: "Need this week",
  out: "Out / urgent",
};
export const SUPPLY_STATUSES = ["open", "ordered", "received", "dismissed"] as const;
export type SupplyStatus = (typeof SUPPLY_STATUSES)[number];

/** The common shop supplies, offered as one-tap choices on the report form. */
export const COMMON_SUPPLIES = [
  "Exit bags",
  "Receipt paper",
  "Label printer labels",
  "Price tags / shelf talkers",
  "Gloves",
  "Toilet paper",
  "Paper towels",
  "Hand soap",
  "Trash bags",
  "Glass cleaner",
  "Disinfectant / sanitizer",
  "Dusting cloths",
  "Alarm / smoke detector batteries",
  "Printer ink / toner",
  "Pens and tape",
] as const;

export type SupplyDraft = { item: string; quantity: string | null; urgency: SupplyUrgency; note: string | null };

export function checkSupplyDraft(raw: { item: unknown; quantity: unknown; urgency: unknown; note: unknown }): Checked<SupplyDraft> {
  const item = String(raw.item ?? "").trim().replace(/\s+/g, " ");
  if (item.length < 2 || item.length > 120) return { ok: false, message: "Say what is needed (2 to 120 characters). Nothing was saved." };
  const quantity = String(raw.quantity ?? "").trim();
  if (quantity.length > 60) return { ok: false, message: "The amount is longer than 60 characters. Nothing was saved." };
  if (!oneOf(SUPPLY_URGENCIES, raw.urgency)) return { ok: false, message: "Choose how urgent it is. Nothing was saved." };
  const note = checkNote(raw.note, 300);
  if (!note.ok) return note;
  return { ok: true, value: { item, quantity: quantity || null, urgency: raw.urgency, note: note.value } };
}

/** "Exit bags" and "exit  BAGS" are the same open request (merge, do not duplicate). */
export function supplyKey(item: string): string {
  return item.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

// ── Text reminders ───────────────────────────────────────────────────────

export const NAG_SETTING_KEY = "shop_duty_nag";
export const NAG_FREQUENCIES = [15, 30, 45, 60, 90, 120, 180] as const;

export type NagSettings = {
  enabled: boolean;
  everyMinutes: number;
  /** Pacific hours, inclusive start, exclusive end. */
  startHour: number;
  endHour: number;
  /** Include manager duties in the text (staff duties always are). */
  includeManager: boolean;
};

export const DEFAULT_NAG: NagSettings = { enabled: false, everyMinutes: 60, startHour: 10, endHour: 19, includeManager: true };

function hourOr(v: unknown, d: number): number {
  const n = Number(v);
  return Number.isInteger(n) && n >= 0 && n <= 24 ? n : d;
}

export function parseNagSettings(raw: unknown): NagSettings {
  if (!raw || typeof raw !== "object") return { ...DEFAULT_NAG };
  const o = raw as Record<string, unknown>;
  const every = Number(o.everyMinutes);
  const s = {
    enabled: o.enabled === true,
    everyMinutes: (NAG_FREQUENCIES as readonly number[]).includes(every) ? every : DEFAULT_NAG.everyMinutes,
    startHour: hourOr(o.startHour, DEFAULT_NAG.startHour),
    endHour: hourOr(o.endHour, DEFAULT_NAG.endHour),
    includeManager: o.includeManager === undefined ? DEFAULT_NAG.includeManager : o.includeManager === true,
  };
  if (s.endHour <= s.startHour) return { ...s, startHour: DEFAULT_NAG.startHour, endHour: DEFAULT_NAG.endHour };
  return s;
}

export function validateNagForm(input: { enabled: boolean; everyMinutes: unknown; startHour: unknown; endHour: unknown; includeManager: boolean }): Checked<NagSettings> {
  const every = Number(input.everyMinutes);
  if (!(NAG_FREQUENCIES as readonly number[]).includes(every)) return { ok: false, message: "Choose how often to text. Nothing was saved." };
  const start = Number(input.startHour);
  const end = Number(input.endHour);
  if (!Number.isInteger(start) || start < 0 || start > 23 || !Number.isInteger(end) || end < 1 || end > 24) {
    return { ok: false, message: "Choose the hours texts may go out. Nothing was saved." };
  }
  if (end <= start) return { ok: false, message: "The last hour must be after the first hour. Nothing was saved." };
  return { ok: true, value: { enabled: input.enabled, everyMinutes: every, startHour: start, endHour: end, includeManager: input.includeManager } };
}

/** US-first: 10 digits -> +1XXXXXXXXXX; 11 starting 1 -> +1...; +E.164 kept; else null. */
export function toE164(raw: string | null | undefined): string | null {
  const s = String(raw ?? "").trim();
  if (!s) return null;
  if (/^\+\d{8,15}$/.test(s.replace(/[\s().-]/g, ""))) return s.replace(/[\s().-]/g, "");
  const d = s.replace(/\D/g, "");
  if (d.length === 10) return `+1${d}`;
  if (d.length === 11 && d.startsWith("1")) return `+${d}`;
  return null;
}

export function nagSlotKey(day: string, hour: number, minute: number, everyMinutes: number): string {
  const slot = Math.floor((hour * 60 + minute) / Math.max(1, everyMinutes));
  return `shop-duty-nag:${day}:${everyMinutes}:${slot}`;
}

export function nagItems(board: DutyBoard, s: Pick<NagSettings, "includeManager">): BoardItem[] {
  return board.groups
    .flatMap((g) => g.items)
    .filter((i) => (i.state === "due" || i.state === "overdue") && i.duty.nag)
    .filter((i) => i.duty.assignee === "staff" || (s.includeManager && i.duty.assignee === "manager"));
}

export function nagText(items: readonly BoardItem[], origin: string): string {
  const n = items.length;
  const late = items.filter((i) => i.state === "overdue").length;
  const names = items.slice(0, 3).map((i) => i.duty.title.replace(/\s*[:(].*$/, "").slice(0, 48));
  const more = n > 3 ? ` +${n - 3} more` : "";
  const lateTxt = late > 0 ? ` (${late} overdue)` : "";
  return `Greenway shop duties: ${n} still open${lateTxt}. ${names.join("; ")}${more}. Check them off in My Day: ${origin}${MY_DAY_DUTIES_HREF}`;
}

export type NagPlan =
  | { send: true; key: string; body: string; to: string[]; items: number }
  | { send: false; why: string };

/**
 * A cron tick is a request to consider (rule 12). Sends only when switched
 * on, the provider is set up, it is inside the owner's hours, someone with a
 * phone is clocked in, and a staff/manager duty is due and open. The caller
 * claims `key` before sending, so a double tick never double-texts.
 */
export function planNag(input: {
  settings: NagSettings;
  smsReady: boolean;
  day: string;
  hour: number;
  minute: number;
  board: DutyBoard;
  phones: readonly (string | null)[];
  origin: string;
  force?: boolean;
}): NagPlan {
  const s = input.settings;
  if (!input.force && !s.enabled) return { send: false, why: "Text reminders are switched off." };
  if (!input.smsReady) return { send: false, why: "The text service (Twilio) is not set up on Vercel." };
  if (!input.force && (input.hour < s.startHour || input.hour >= s.endHour)) return { send: false, why: "Outside the reminder hours." };
  const items = nagItems(input.board, s);
  if (items.length === 0) return { send: false, why: "Every due duty is checked off. Nothing to send." };
  const to = [...new Set(input.phones.map(toE164).filter((p): p is string => Boolean(p)))];
  if (to.length === 0) return { send: false, why: "Nobody on the clock has a mobile number on their employee profile." };
  return {
    send: true,
    key: input.force ? `shop-duty-nag-test:${Date.now()}` : nagSlotKey(input.day, input.hour, input.minute, s.everyMinutes),
    body: nagText(items, input.origin),
    to,
    items: items.length,
  };
}

/** The keys seeded by migration 0389 (pinned by a test against the SQL). */
export const SEED_DUTY_KEYS = [
  "fac-restroom",
  "fac-dust-floor",
  "fac-cases-products",
  "fac-touchpoints",
  "fac-deep-clean",
  "mer-promotions-live",
  "mer-price-tags",
  "mer-enrich-products",
  "mer-thursday-sale",
  "mer-in-store-media",
  "mkt-social-post",
  "mkt-content-piece",
  "mkt-website",
  "mkt-newsletter",
  "mkt-seo",
  "mkt-holiday",
  "saf-alarm-batteries",
  "saf-exit-lights",
  "sup-daily-check",
  "sup-weekly-count",
] as const;

// ── Self-tests ───────────────────────────────────────────────────────────

export function __runShopDutiesTests(): { passed: number; failed: number } {
  let passed = 0;
  let failed = 0;
  const ok = (c: boolean, label: string) => {
    if (c) passed++;
    else {
      failed++;
      console.error(`shop-duties-core FAIL: ${label}`);
    }
  };
  const duty = (p: Partial<Duty>): Duty => ({
    id: p.id ?? "d1", dutyKey: null, category: "facilities", title: "Restroom cleaned", detail: null, cadence: "daily",
    weekday: null, monthDay: null, assignee: "staff", href: null, nag: true, sortOrder: 10, active: true, ...p,
  });

  // Dates: 2026-11-12 is a Thursday.
  ok(weekdayOf("2026-11-12") === 4, "weekday of a Thursday");
  ok(mondayOf("2026-11-12") === "2026-11-09", "Monday of the week");
  ok(mondayOf("2026-11-15") === "2026-11-09", "Sunday belongs to the Monday-first week");
  ok(mondayOf("2026-11-09") === "2026-11-09", "a Monday is its own week");
  ok(periodKeyFor("daily", "2026-11-12") === "2026-11-12", "daily period is the day");
  ok(periodKeyFor("weekly", "2026-11-12") === "2026-11-09", "weekly period is the Monday");
  ok(periodKeyFor("monthly", "2026-11-12") === "2026-11-01", "monthly period is the 1st");
  let threw = false;
  try { periodKeyFor("daily", "nope"); } catch { threw = true; }
  ok(threw, "a bad day throws");

  // States.
  ok(openState({ cadence: "weekly", weekday: 3, monthDay: null }, "2026-11-12") === "overdue", "Wednesday duty is overdue on Thursday");
  ok(openState({ cadence: "weekly", weekday: 4, monthDay: null }, "2026-11-12") === "due", "Thursday duty is due on Thursday");
  ok(openState({ cadence: "weekly", weekday: 5, monthDay: null }, "2026-11-12") === "upcoming", "Friday duty is upcoming on Thursday");
  ok(openState({ cadence: "weekly", weekday: 0, monthDay: null }, "2026-11-12") === "upcoming", "Sunday is the END of the week");
  ok(openState({ cadence: "monthly", weekday: null, monthDay: 1 }, "2026-11-12") === "overdue", "monthly 1st overdue on the 12th");
  ok(openState({ cadence: "monthly", weekday: null, monthDay: 15 }, "2026-11-12") === "upcoming", "monthly 15th upcoming");
  ok(cadenceLabel({ cadence: "monthly", weekday: null, monthDay: 1 }) === "Monthly, due the 1st", "1st");
  ok(cadenceLabel({ cadence: "monthly", weekday: null, monthDay: 12 }) === "Monthly, due the 12th", "12th not 12nd");
  ok(cadenceLabel({ cadence: "weekly", weekday: 3, monthDay: null }) === "Weekly, due Wednesday", "weekly label");

  // Board.
  const duties = [
    duty({ id: "a" }),
    duty({ id: "b", title: "Dust", sortOrder: 20 }),
    duty({ id: "c", category: "marketing", cadence: "weekly", weekday: 2, title: "Newsletter" }),
    duty({ id: "d", category: "safety", cadence: "monthly", monthDay: 20, title: "Batteries" }),
    duty({ id: "e", active: false, title: "Retired" }),
  ];
  const comps: Completion[] = [
    { id: "x", dutyId: "a", periodKey: "2026-11-12", completedAt: "t", completedByName: "Sam", completedBy: "u1", note: null },
    { id: "y", dutyId: "b", periodKey: "2026-11-11", completedAt: "t", completedByName: "Sam", completedBy: "u1", note: null },
  ];
  const board = buildDutyBoard(duties, comps, "2026-11-12");
  ok(board.total === 4, "retired duties are not on the board");
  ok(board.doneCount === 1, "yesterday's tick does not count today");
  ok(board.openNow === 2, "dust due + newsletter overdue are open; batteries upcoming are not");
  ok(board.overdue === 1, "one overdue");
  ok(board.groups[0].items[0].duty.id === "b", "open items sort before done ones");
  ok(board.groups.map((g) => g.category).join() === "facilities,marketing,safety", "empty categories omitted, fixed order");

  // Roles.
  ok(canCompleteDuty("staff", "staff") && !canCompleteDuty("staff", "manager"), "staff vs manager duty");
  ok(canCompleteDuty("manager", "manager") && !canCompleteDuty("manager", "owner"), "manager vs owner duty");
  ok(canCompleteDuty("owner", "owner") && !canCompleteDuty(null, "staff"), "owner; signed-out never");
  ok(canUndoCompletion("staff", "u1", "u1") && !canUndoCompletion("staff", "u2", "u1"), "staff undo only their own");
  ok(canUndoCompletion("manager", "u2", "u1") && !canUndoCompletion("staff", "u1", null), "manager undo any");

  // Validation.
  const good = checkDutyDraft({ title: "Clean the glass", category: "facilities", cadence: "weekly", weekday: "4", assignee: "staff", href: "/admin/promotions", nag: "on", sortOrder: "5" });
  ok(good.ok && good.value.weekday === 4 && good.value.nag && good.value.href === "/admin/promotions", "good draft");
  ok(!checkDutyDraft({ title: "x", category: "facilities", cadence: "daily", assignee: "staff" }).ok, "short title refused");
  ok(!checkDutyDraft({ title: "Clean it", category: "facilities", cadence: "monthly", monthDay: "31", assignee: "staff" }).ok, "day 31 refused");
  ok(!checkDutyDraft({ title: "Clean it", category: "facilities", cadence: "daily", assignee: "staff", href: "https://evil.example" }).ok, "external link refused");
  ok(safeHref("//evil.example") === null && safeHref("/admin//x") === null && safeHref("/admin?tab=x") === "/admin?tab=x", "safeHref");
  const sup = checkSupplyDraft({ item: "  Exit   bags ", quantity: "2 cases", urgency: "soon", note: "" });
  ok(sup.ok && sup.value.item === "Exit bags" && sup.value.note === null, "supply draft trims");
  ok(!checkSupplyDraft({ item: "x", quantity: "", urgency: "soon", note: "" }).ok, "supply item too short");
  ok(!checkSupplyDraft({ item: "Bags", quantity: "", urgency: "whenever", note: "" }).ok, "bad urgency refused");
  ok(supplyKey("Exit  BAGS!") === supplyKey("exit bags"), "supply key merges spellings");

  // Settings.
  ok(parseNagSettings(null).enabled === false, "texts are OFF by default");
  ok(parseNagSettings({ enabled: true, everyMinutes: 7 }).everyMinutes === 60, "unknown frequency falls back");
  ok(parseNagSettings({ startHour: 18, endHour: 9 }).startHour === DEFAULT_NAG.startHour, "inverted hours fall back");
  ok(validateNagForm({ enabled: true, everyMinutes: "30", startHour: "9", endHour: "20", includeManager: false }).ok, "valid nag form");
  ok(!validateNagForm({ enabled: true, everyMinutes: "30", startHour: "20", endHour: "9", includeManager: false }).ok, "end before start refused");
  ok(toE164("(360) 555-0123") === "+13605550123" && toE164("1 360 555 0123") === "+13605550123", "phones normalised");
  ok(toE164("555-0123") === null && toE164(null) === null, "bad phones dropped");
  ok(nagSlotKey("2026-11-12", 10, 11, 30) === nagSlotKey("2026-11-12", 10, 26, 30), "two ticks in one 30-minute slot share a key");
  ok(nagSlotKey("2026-11-12", 10, 26, 30) !== nagSlotKey("2026-11-12", 10, 41, 30), "next slot, new key");

  // The plan.
  const on: NagSettings = { enabled: true, everyMinutes: 30, startHour: 10, endHour: 19, includeManager: true };
  const base = { settings: on, smsReady: true, day: "2026-11-12", hour: 11, minute: 11, board, phones: ["360-555-0123", "3605550123", null], origin: "https://x.test" };
  const p = planNag(base);
  ok(p.send && p.to.length === 1 && p.items === 2, "one deduped phone, two open duties");
  ok(p.send && p.body.includes("2 still open (1 overdue)") && p.body.includes("/admin/registers/my-day?tab=duties"), "text body");
  ok(!planNag({ ...base, settings: { ...on, enabled: false } }).send, "off sends nothing");
  ok(!planNag({ ...base, hour: 9 }).send && !planNag({ ...base, hour: 19 }).send, "outside hours sends nothing");
  ok(!planNag({ ...base, smsReady: false }).send, "no provider sends nothing");
  ok(!planNag({ ...base, phones: [null, "12"] }).send, "no phones sends nothing");
  ok(planNag({ ...base, hour: 22, settings: { ...on, enabled: false }, force: true }).send, "the owner's test ignores hours and the switch");
  const allDone = buildDutyBoard(duties.slice(0, 1), comps, "2026-11-12");
  ok(!planNag({ ...base, board: allDone }).send, "nothing open, no text");
  const mgrOnly = buildDutyBoard([duty({ id: "m", assignee: "manager" })], [], "2026-11-12");
  ok(!planNag({ ...base, board: mgrOnly, settings: { ...on, includeManager: false } }).send, "manager duties excluded when asked");
  const ownerOnly = buildDutyBoard([duty({ id: "o", assignee: "owner" })], [], "2026-11-12");
  ok(!planNag({ ...base, board: ownerOnly }).send, "owner duties never text the staff");
  const noNag = buildDutyBoard([duty({ id: "n", nag: false })], [], "2026-11-12");
  ok(!planNag({ ...base, board: noNag }).send, "a duty with reminders off is not texted");
  ok(SEED_DUTY_KEYS.length === 20 && new Set(SEED_DUTY_KEYS).size === 20, "seed keys unique");
  return { passed, failed };
}
