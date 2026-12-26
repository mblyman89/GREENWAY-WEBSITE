/**
 * POST /api/pos/unlock  (POS Slice B5)
 *
 * The register lock screen. An authenticated DEVICE submits a budtender's
 * clock PIN; the server resolves the employee (salted-scrypt verify, same
 * S-10 discipline and shared brute-force throttle as the time-clock pad) and
 * returns what the shell needs to open a session:
 *
 *   - who unlocked (employees.id + name + role)
 *   - whether they are currently clocked in (punch intent baseline)
 *   - the register's open drawer session, if any (drawer accountability)
 *
 * PINs identify HUMANS; the device key identifies the IPAD. Both are required
 * — a stolen PIN is useless without a provisioned device, and vice versa.
 * Every unlock writes an audit row (owner rule: tie every action to a person).
 */
import { NextResponse, type NextRequest } from "next/server";
import { authenticateDevice } from "@/lib/pos/sync-store";
import { mealWarnTimes } from "@/lib/staffing/lunch-choice-store";
import { getEmployeeByPin, openPunchAny, openDrawersOwnedBy } from "@/lib/staffing/store";
import { clockOutBlockedMessage } from "@/lib/registers/shift-end-core";
import { openSessionForRegister, getRegister } from "@/lib/registers/store";
import { isValidPin } from "@/lib/staffing/time";
import { pinPadBlocked, notePinFailure, notePinSuccess, deviceThrottleScope } from "@/lib/security/pin-throttle-store";
import { registerGateForEmployee } from "@/lib/staffing/handbook-ack-store";
import { recordAudit } from "@/lib/auth/audit";
import { posPreflightResponse, withPosCors } from "@/lib/pos/cors";
import { offlineArmFor } from "@/lib/pos/offline-unlock-store";
import { getRegisterSwitches } from "@/lib/pos/register-switches-store";
import { registerClientFromOrigin, webRegisterUnlockGate } from "@/lib/pos/register-switches-core";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * CORS preflight. The packaged register app calls this cross-origin from
 * capacitor://localhost. Policy lives in @/lib/pos/cors-core (pure).
 */
export async function OPTIONS(req: NextRequest): Promise<NextResponse> {
  return posPreflightResponse(req);
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  // Wrap once so EVERY return path below carries the CORS headers.
  return withPosCors(req, await handlePost(req));
}

async function handlePost(req: NextRequest): Promise<NextResponse> {
  const deviceId = req.headers.get("x-pos-device-id") ?? "";
  const deviceKey = req.headers.get("x-pos-device-key") ?? "";
  const auth = await authenticateDevice(deviceId, deviceKey);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }
  if (!auth.device.register_id) {
    return NextResponse.json(
      { error: "This device is not bound to a register — a manager must assign one in the back office." },
      { status: 409 },
    );
  }

  // D241 — owner switch: browser (web) registers can be turned off so only
  // the iPad app unlocks. Read from the Origin header (register-switches-core).
  // Checked BEFORE the PIN, so a refused browser never spends a PIN try.
  const client = registerClientFromOrigin(req.headers.get("origin"));
  const webGate = webRegisterUnlockGate(await getRegisterSwitches(), client);
  if (!webGate.ok) {
    await recordAudit({
      actorId: null,
      actorEmail: `pos-device:${auth.device.id}`,
      action: "register.unlock_blocked_web",
      entityType: "register",
      entityId: auth.device.register_id,
      after: { deviceId: auth.device.id, deviceName: auth.device.name, client },
    });
    return NextResponse.json({ error: webGate.error, code: "web_registers_off" }, { status: 403 });
  }

  const throttleScope = deviceThrottleScope(auth.device.id);
  const locked = await pinPadBlocked(throttleScope);
  if (locked) return NextResponse.json({ error: locked }, { status: 429 });

  let pin = "";
  try {
    pin = String(((await req.json()) as { pin?: unknown })?.pin ?? "");
  } catch {
    return NextResponse.json({ error: "Body must be JSON." }, { status: 400 });
  }
  if (!isValidPin(pin)) {
    return NextResponse.json({ error: "Enter a valid 4–6 digit PIN." }, { status: 400 });
  }

  const employee = await getEmployeeByPin(pin);
  if (!employee) {
    await notePinFailure(throttleScope);
    return NextResponse.json({ error: "No active employee for that PIN." }, { status: 401 });
  }
  await notePinSuccess(throttleScope);

  // SLICE 36 handbook gate: the register stays locked until this employee has
  // acknowledged the CURRENT handbook version — digitally via their linked
  // staff login, or via the signed paper copy marked in their employee file.
  // (Owners exempt; gate OPEN before migration 0136 — see handbook-ack-core.)
  const handbookGate = await registerGateForEmployee({
    employeeId: employee.id,
    staffId: employee.staff_id ?? null,
  });
  if (!handbookGate.ok) {
    await recordAudit({
      actorId: employee.staff_id,
      actorEmail: employee.full_name,
      action: "register.unlock_blocked_handbook",
      entityType: "register",
      entityId: auth.device.register_id,
      after: { employeeId: employee.id, deviceId: auth.device.id },
    });
    return NextResponse.json({ error: handbookGate.reason }, { status: 403 });
  }

  const [openPunch, drawerSession, ownedDrawers, registerRow, offline] = await Promise.all([
    // D211: the open punch of either kind, so the register knows "on break" apart from "clocked in".
    openPunchAny(employee.id),
    openSessionForRegister(auth.device.register_id),
    // Fix Phase 6 (G-61, owner D84): the open drawers this employee counted
    // in, so the register can refuse a clock-out before it is queued. The
    // server refuses it again in toggleClock (the real guard).
    openDrawersOwnedBy(employee.id),
    // Fix Phase 6 (G-62, owner D85): the standard float, for the count-in warning.
    getRegister(auth.device.register_id),
    // D161 — the offline arm block (this iPad's offline key + PIN stamp) so
    // the iPad can store a verifier for this PIN. Never fails the unlock.
    offlineArmFor(auth.device, employee),
  ]);

  await recordAudit({
    actorId: employee.staff_id,
    actorEmail: employee.full_name,
    action: "register.unlocked",
    entityType: "register",
    entityId: auth.device.register_id,
    after: { employeeId: employee.id, deviceId: auth.device.id, deviceName: auth.device.name, client },
  });

  const mealWarnAt = openPunch?.punch_kind === "work" ? ((await mealWarnTimes([employee.id], new Date().toISOString())).get(employee.id) ?? null) : null;

  return NextResponse.json({
    employee: {
      id: employee.id,
      fullName: employee.full_name,
      jobRole: employee.job_role,
      clockedIn: !!openPunch && openPunch.punch_kind === "work",
      // D211: out on a lunch / other break (not on the clock; the drawer stays theirs).
      onBreak: !!openPunch && openPunch.punch_kind === "break",
      breakReason: openPunch && openPunch.punch_kind === "break" ? (openPunch.break_reason ?? null) : null,
      // GW-105: when to say a lunch is due.
      mealWarnAt,
      // Slice 6: username ONLY, so the register can show the right SAW login at
      // the medical-verification step. Never a password.
      sawUsername: employee.saw_username ?? null,
      // Fix Phase 6 (G-61, owner D84): open drawers this employee still owns.
      openDrawerSessionIds: ownedDrawers.map((d) => d.sessionId),
      clockOutBlockedMessage: clockOutBlockedMessage(ownedDrawers),
    },
    register: { id: auth.device.register_id, defaultFloatMinor: registerRow?.default_float_minor ?? null },
    drawer: drawerSession
      ? { sessionId: drawerSession.id, openedAt: drawerSession.opened_at, businessDay: drawerSession.business_day }
      : null,
    offline,
  });
}
