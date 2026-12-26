import type { ActionState } from "../../../components/admin/action-form";
import { validatePin } from "../../auth/pin";
import type { AssignmentStatus, MealSlot } from "../types";
import type { CookStatus } from "../verification";
import { CHECKS, type AdminData, type AdminHome, type CheckState, type MealLog, type PlannedMeal } from "./data";

type Row = Record<string, unknown>;
type Reply<T> = PromiseLike<{ data: T | null; error: { message: string } | null }>;

/** What reading needs from the database, as the signed-in admin: row-level security applies. */
export interface ReadDb {
  select(table: string, columns: string, where?: Record<string, string>): Reply<Row[]>;
  rpc(fn: string, args?: Record<string, unknown>): Reply<unknown>;
}

const text = (v: unknown) => (typeof v === "string" ? v : "");
const list = (v: unknown) => (Array.isArray(v) ? (v as string[]) : []);
const time = (v: unknown) => (typeof v === "string" ? v.slice(0, 5) : "00:00");

function checksFrom(documents: unknown) {
  const out: Partial<Record<string, CheckState>> = {};
  if (!Array.isArray(documents)) return out;
  for (const d of documents as { key?: unknown; state?: unknown }[]) {
    if (CHECKS.some((c) => c.key === d?.key) && (d.state === "done" || d.state === "in_progress")) out[d.key as string] = d.state;
  }
  return out;
}

export async function loadAdminData(db: ReadDb, from: string, to: string): Promise<AdminData> {
  const take = async <T>(name: string, reply: Reply<T>, empty: T): Promise<T> => {
    const { data, error } = await reply;
    if (error) throw new Error(`Could not read ${name}`);
    return data ?? empty;
  };
  const rows = (table: string, columns: string, where?: Record<string, string>) => take<Row[]>(table, db.select(table, columns, where), []);
  const [profiles, users, availability, assignments, overrides, homes, logs, applicants] = await Promise.all([
    rows("cook_profiles", "user_id,area,travel_areas,cuisines,skills,languages,experience_years,verification_status,created_at,suspended,removed_at,special_dishes"),
    rows("users", "id,full_name,phone,active", { role: "cook" }),
    rows("availability", "cook_id,weekday,start_time,end_time"),
    rows("assignments", "id,household_id,cook_id,status,meals,start_date,end_date,visit_start,visit_end,decline_reason"),
    rows("assignment_overrides", "assignment_id,day,cook_id"),
    take<unknown>("homes", db.rpc("admin_homes"), []),
    take<unknown>("meal logs", db.rpc("admin_logs", { p_from: from, p_to: to }), []),
    take<unknown>("applicants", db.rpc("admin_applicants"), []),
  ]);
  const applied = (Array.isArray(applicants) ? applicants : []) as { cookId: string; name?: string | null; phone?: string | null }[];
  const documents = await Promise.all(profiles.map((p) => take<unknown>("cook documents", db.rpc("cook_documents", { p_cook: p.user_id }), [])));

  return {
    cooks: profiles.map((p, i) => {
      const u = users.find((x) => x.id === p.user_id);
      const a = applied.find((x) => x.cookId === p.user_id);
      return {
        id: text(p.user_id),
        name: text(u?.full_name) || text(a?.name) || "Unnamed cook",
        phone: text(u?.phone) || text(a?.phone) || undefined,
        applicant: !!a,
        active: u?.active === true,
        status: p.verification_status as CookStatus,
        suspended: p.suspended === true,
        removed: !!p.removed_at,
        area: text(p.area) || undefined,
        travelAreas: list(p.travel_areas),
        cuisines: list(p.cuisines),
        skills: list(p.skills),
        languages: list(p.languages),
        experienceYears: typeof p.experience_years === "number" ? p.experience_years : null,
        specialDishes: list(p.special_dishes),
        createdAt: text(p.created_at),
        availability: availability.filter((a) => a.cook_id === p.user_id).map((a) => ({ weekday: a.weekday as number, start: time(a.start_time), end: time(a.end_time) })),
        leaveDates: [],
        checks: checksFrom(documents[i]),
      };
    }),
    homes: homes as AdminHome[],
    assignments: assignments.map((a) => ({
      id: text(a.id),
      householdId: text(a.household_id),
      cookId: text(a.cook_id) || null,
      status: a.status as AssignmentStatus,
      meals: list(a.meals) as MealSlot[],
      startDate: text(a.start_date),
      endDate: text(a.end_date) || null,
      window: { start: time(a.visit_start), end: time(a.visit_end) },
      declineReason: text(a.decline_reason) || null,
    })),
    overrides: overrides.map((o) => ({ assignmentId: text(o.assignment_id), date: text(o.day), cookId: text(o.cook_id) })),
    logs: logs as MealLog[],
  };
}

const CLASH: Record<string, string> = { cook_busy: "That cook already has a home at that time, or keeps the time for a paused home", home_covered: "This home already has a cook for those meals and dates" };
/** The refusals our own database functions write. Anything else stays private. */
const OURS = [
  "that sign-in name is already taken", "that PIN is too easy to guess", "the PIN must be exactly 4 digits", "the sign-in name must be 1 to 40 characters",
  "give a reason", "record the background check", "only a super admin can reopen", "cook steps go forward one at a time",
  "that cook is not approved or is turned off", "this home is not waiting for a cook", "this home has no visit on that day",
  "this home has no cook to replace", "choose a different cook", "choose today or a later date", "not allowed", "the replacement must be a different cook", "that cook already has a home at that time", "this home was deleted",
];

/** The clashes the database found, in words. Staff may save past these by giving a reason (AC-ADM-14). */
function clashes(message: string): string[] {
  return /^clash: (.+)$/.exec(message)?.[1].split(",").map((k) => CLASH[k] ?? "There is a clash") ?? [];
}

/** What a form shows after a refusal: warnings with a place for the reason, or a plain message. */
export function refusal(error: { message?: string }): { error: string; warnings?: string[] } {
  const warnings = clashes(error.message ?? "");
  return { error: plainError(error), ...(warnings.length ? { warnings } : {}) };
}

/** The reason counts only for the cook the warning was about, so another cook's clashes are still shown (AC-ADM-14). */
export function clashReason(prev: ActionState, form: FormData): string | null {
  const reason = form.get("reason");
  return prev.warnedFor && prev.warnedFor === form.get("cookId") && typeof reason === "string" ? reason.trim() || null : null;
}

/** Remembers which cook the warnings are about. */
export function warnedAbout(state: ActionState, form: FormData): ActionState {
  return state.warnings?.length ? { ...state, warnedFor: String(form.get("cookId") ?? "") } : state;
}

export function plainError(error: { message?: string } | null | undefined): string {
  const message = error?.message ?? "";
  const clash = clashes(message);
  if (clash.length) return clash.join(". ");
  if (message.startsWith("missing replacement")) return "Choose a replacement cook for each home first";
  return OURS.some((m) => message.startsWith(m)) ? message[0].toUpperCase() + message.slice(1) : "That did not save. Try again.";
}

// ---------- Add a cook (AC-ADM-19) ----------
export interface NewCook {
  name: string;
  phone: string;
  pin: string;
  area: string;
  languages: string[];
  skills: string[];
  specialDishes: string[];
}

/** The steps that need the server key. */
export interface AccountPort {
  create(input: { phone: string | null; name: string }): Promise<{ id: string } | { error: string }>;
  makeCook(id: string, name: string): Promise<void>;
  /** The database's refusal, or null when the PIN was set. */
  setPin(id: string, name: string, pin: string): Promise<string | null>;
  saveProfile(id: string, cook: NewCook): Promise<void>;
  remove(id: string): Promise<void>;
}

export type AddCookOutcome = { ok: true; cookId: string; pin: string } | { ok: false; error: string };

export async function addCookAccount(port: AccountPort, input: NewCook): Promise<AddCookOutcome> {
  const name = input.name.trim();
  if (!name || name.length > 40) return { ok: false, error: "Enter the cook's name" };
  const pin = validatePin(input.pin);
  if (!pin.ok) return { ok: false, error: pin.reason === "format" ? "The PIN must be 4 digits" : "Choose a PIN that is not easy to guess" };
  const phone = input.phone.replace(/[\s-]/g, "");
  if (phone && !/^\+?\d{10,15}$/.test(phone)) return { ok: false, error: "Check the phone number" };

  const made = await port.create({ name, phone: phone || null });
  if ("error" in made) return { ok: false, error: made.error };
  try {
    await port.makeCook(made.id, name);
    const refused = await port.setPin(made.id, name, input.pin);
    if (refused) {
      await port.remove(made.id);
      return { ok: false, error: plainError({ message: refused }) };
    }
    await port.saveProfile(made.id, { ...input, name, phone });
  } catch {
    await port.remove(made.id);
    return { ok: false, error: "That did not save. Try again." };
  }
  return { ok: true, cookId: made.id, pin: input.pin };
}

/** What is planned on each day: a dish that was not skipped, in a week that was confirmed when the cook was due (0101). */
export async function loadPlanned(db: ReadDb, days: string[]): Promise<NonNullable<AdminData["planned"]>> {
  const read = await Promise.all(days.map(async (date) => {
    const { data, error } = await db.rpc("admin_day_dishes", { p_date: date });
    if (error) throw new Error("Could not read planned dishes");
    return ((data ?? []) as Omit<PlannedMeal, "date">[]).map((d) => ({ ...d, date }));
  }));
  return { days, meals: read.flat() };
}
