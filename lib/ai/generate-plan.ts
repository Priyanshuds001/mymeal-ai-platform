import { SLOT_SHARE } from "../domain/slot-share";
import { computeNutrition } from "../domain/nutrition";
import { maxPortion, fastCovers, requiresDietitianReview, validateMeal } from "../domain/safety";
import { calculateTargets } from "../domain/targets";
import type { Ingredient } from "../domain/types";
import type { AiEngine } from "./engine";
import { applyDefaults, checkInputs, toPerson } from "./inputs";
import type { Ports } from "./ports";
import { parsePlanOutput, type EngineMeal } from "./schemas";
import type { HouseholdDraft, InputCheck, MealSlot, Person, SlotRequest, StoredMeal, StoredPlan, ValidationLogEntry } from "./types";

export const SLOT_ORDER: MealSlot[] = ["breakfast", "lunch", "dinner", "snack"];
// also used outside the planner, so it lives with the other food rules
export { SLOT_SHARE };

export const PORTION_MIN = 0.5;
export const PORTION_MAX = 2;
const KCAL_TOLERANCE = 0.15;
const PROTEIN_SHORT = 0.8;
const DEFAULT_MAX_ATTEMPTS = 3;
const DEFAULT_TIMEOUT_MS = 60_000;

export const CUSTOMER_MESSAGE = "Your plan is being prepared. We will let you know when it is ready.";

export interface GenerateOptions {
  ingredients: Record<string, Ingredient>;
  startDate: string;
  /** How many times the engine is asked before a plan is rejected. Default 3. */
  maxAttempts?: number;
  /** Per engine call. Default 60 seconds (NFR-06). */
  timeoutMs?: number;
  days?: number;
}

interface Planned {
  plan: StoredPlan;
  attempts: number;
  monitoring: { flagged: boolean; reasons: string[] };
}

export type PlanResult =
  | { status: "needs_input"; missing: string[]; skipped: InputCheck["skipped"] }
  | { status: "already_running" }
  | { status: "engine_unavailable" }
  | { status: "rejected"; plan: StoredPlan; customerMessage: string }
  | ({ status: "validated" } & Planned)
  | ({ status: "pending_dietitian_review" } & Planned);

interface Need {
  day: number;
  slot: MealSlot;
  /** Groups of people who still need a dish for this slot. */
  groups: string[][];
  avoid: Set<string>;
  boost: boolean;
  /** Meals removed so the slot could be regenerated; put back if the engine cannot do better. */
  fallback: StoredMeal[];
}

function withTimeout<T>(run: () => Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("engine timed out")), ms);
  });
  return Promise.race([Promise.resolve().then(run), timeout]).finally(() => clearTimeout(timer));
}

const sameSet = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x));
const keyOf = (day: number, slot: MealSlot) => `${day}:${slot}`;
const isClamped = (m: StoredMeal) => Object.values(m.portions).some((f) => f === PORTION_MIN || f === PORTION_MAX);

/**
 * Plans a week. The engine is asked for dishes; everything it returns is parsed, checked with the safety core,
 * and has its nutrition recomputed. A dish that fails is asked for again, up to `maxAttempts`, and then the
 * plan is rejected and sent to the admin queue. Nothing partial is ever returned as a plan.
 */
export async function generatePlan(draft: HouseholdDraft, engine: AiEngine, ports: Ports, opts: GenerateOptions): Promise<PlanResult> {
  const check = checkInputs(draft);
  if (check.missing.length > 0) return { status: "needs_input", missing: check.missing, skipped: check.skipped };

  const lockKey = `${draft.id}:${opts.startDate}`;
  if (!ports.lock.acquire(lockKey)) return { status: "already_running" };
  try {
    return await build(draft, check, engine, ports, opts);
  } finally {
    ports.lock.release(lockKey);
  }
}

async function build(draft: HouseholdDraft, check: InputCheck, engine: AiEngine, ports: Ports, opts: GenerateOptions): Promise<PlanResult> {
  const db = opts.ingredients;
  const maxAttempts = opts.maxAttempts ?? DEFAULT_MAX_ATTEMPTS;
  const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const days = opts.days ?? 7;
  const planId = ports.newId();
  const defaults = applyDefaults(draft);

  const people = check.planned.map((m) => toPerson(m));
  const byId = new Map(people.map((p) => [p.id, p]));
  const targets = new Map(people.map((p) => [p.id, calculateTargets(p)]));
  const wanted = SLOT_ORDER.filter((s) => draft.mealsWanted.includes(s));
  const wantedShare = wanted.reduce((sum, s) => sum + SLOT_SHARE[s], 0);
  const packedIds = new Set(draft.packedLunchMemberIds ?? []);

  const fastingOf = (id: string, day: number, slot?: MealSlot) => draft.fasting?.find((f) => f.memberId === id && f.day === day && (!slot || fastCovers(f, slot)))?.type;
  const eatersFor = (ids: string[], day: number, slot: MealSlot): Person[] =>
    ids.map((id) => {
      const f = fastingOf(id, day, slot);
      return f ? { ...byId.get(id)!, fastingToday: f } : byId.get(id)!;
    });
  const isPacked = (slot: MealSlot, g: string[]) => slot === "lunch" && g.every((id) => packedIds.has(id));

  const accepted: StoredMeal[] = [];
  const failureRules = new Map<string, Set<string>>();
  const noteFailure = (day: number, slot: MealSlot, rule: string) => {
    const k = keyOf(day, slot);
    failureRules.set(k, (failureRules.get(k) ?? new Set()).add(rule));
  };

  const namesUsedBy = (ids: string[], day: number, slot: MealSlot): string[] => [
    ...new Set(accepted.filter((m) => !(m.day === day && m.slot === slot) && m.personIds.some((p) => ids.includes(p))).map((m) => m.name)),
  ];

  function finalize(em: EngineMeal, personIds: string[], versions: { engineVersion: string; promptVersion: string }): StoredMeal {
    const dishKcal = computeNutrition(em.lines, db, 1).kcal;
    const portions: Record<string, number> = {};
    const nutritionPerPerson: StoredMeal["nutritionPerPerson"] = {};
    for (const id of personIds) {
      const target = targets.get(id)!.kcal * SLOT_SHARE[em.slot];
      const wanted = dishKcal > 0 ? Math.min(PORTION_MAX, Math.max(PORTION_MIN, target / dishKcal)) : PORTION_MAX;
      const f = Math.min(wanted, maxPortion(em.lines)); // a bigger portion never carries more salt, sugar or oil than one serving may
      portions[id] = f;
      nutritionPerPerson[id] = computeNutrition(em.lines, db, f);
    }
    const total = Object.values(portions).reduce((a, b) => a + b, 0);
    return {
      day: em.day,
      slot: em.slot,
      personIds,
      name: em.name,
      method: em.method,
      oilLevel: em.oilLevel,
      spice: em.spice,
      prepMinutes: em.prepMinutes,
      packed: em.packed,
      lines: em.lines,
      portions,
      totalLines: em.lines.map((l) => ({ ingredientId: l.ingredientId, grams: l.grams * total })),
      nutritionPerPerson,
      engineVersion: em.engineVersion ?? versions.engineVersion,
      promptVersion: em.promptVersion ?? versions.promptVersion,
    };
  }

  /** What is wrong with this dish for each person eating it. Empty map means it is fine for all. */
  async function problemsWith(em: EngineMeal, g: string[], day: number, slot: MealSlot): Promise<Map<string, Set<string>>> {
    const problems = new Map<string, Set<string>>();
    const add = (id: string, rule: string) => problems.set(id, (problems.get(id) ?? new Set()).add(rule));
    const log = async (e: Omit<ValidationLogEntry, "planId" | "day" | "slot" | "outcome">) =>
      ports.log.record({ planId, day, slot, outcome: "blocked", ...e });

    const unknown = em.lines.filter((l) => !db[l.ingredientId]);
    if (unknown.length > 0) {
      for (const id of g) {
        add(id, "UNKNOWN_INGREDIENT");
        for (const u of unknown) await log({ rule: "UNKNOWN_INGREDIENT", personId: id, ingredientId: u.ingredientId, detail: "Ingredient is not in the verified database" });
      }
    } else {
      const result = validateMeal({ lines: em.lines, eaters: eatersFor(g, day, slot), ingredients: db });
      for (const v of result.violations) {
        add(v.personId, v.rule);
        await log({ rule: v.rule, personId: v.personId, ingredientId: v.ingredientId, detail: v.detail });
      }
    }

    // FR-AI-02: no repeats within the week for a person. A fasting day has few dishes, so it is exempt.
    for (const id of g) {
      if (fastingOf(id, day, slot)) continue;
      if (accepted.some((a) => a.personIds.includes(id) && a.name === em.name && !(a.day === day && a.slot === slot))) add(id, "REPEAT");
    }
    return problems;
  }

  const initialGroups = (slot: MealSlot): string[][] => {
    const ids = people.map((p) => p.id);
    if (slot !== "lunch") return [ids];
    return [ids.filter((id) => packedIds.has(id)), ids.filter((id) => !packedIds.has(id))].filter((g) => g.length > 0);
  };

  const toRequests = (needs: Need[]): SlotRequest[] =>
    [...needs]
      .sort((a, b) => a.day - b.day || SLOT_ORDER.indexOf(a.slot) - SLOT_ORDER.indexOf(b.slot))
      .flatMap((n) =>
        n.groups.map((g) => ({
          day: n.day,
          slot: n.slot,
          eaters: eatersFor(g, n.day, n.slot),
          packed: isPacked(n.slot, g),
          avoidDishNames: [...new Set([...n.avoid, ...namesUsedBy(g, n.day, n.slot)])],
          preferHighProtein: n.boost,
          sameDayIngredients: [...new Set(accepted.filter((m) => m.day === n.day && m.slot !== n.slot && m.personIds.some((id) => g.includes(id))).flatMap((m) => m.lines.map((l) => l.ingredientId)))],
          dislikes: [...new Set(check.planned.filter((m) => g.includes(m.id)).flatMap((m) => m.dislikes ?? []))],
        })),
      );

  const dayKcal = (id: string, day: number) =>
    accepted.filter((m) => m.day === day && m.personIds.includes(id)).reduce((s, m) => s + m.nutritionPerPerson[id].kcal, 0);
  const dayTarget = (id: string) => targets.get(id)!.kcal * wantedShare;
  const isOff = (id: string, day: number) => Math.abs(dayKcal(id, day) - dayTarget(id)) / dayTarget(id) > KCAL_TOLERANCE;

  /** Meals that missed a day's calorie target because the portion hit its limit: ask the engine for others. */
  function kcalRetryNeeds(): Need[] {
    const retry = new Set<StoredMeal>();
    for (let day = 0; day < days; day++)
      for (const p of people)
        if (isOff(p.id, day)) for (const m of accepted) if (m.day === day && m.personIds.includes(p.id) && isClamped(m)) retry.add(m);
    const byKey = new Map<string, StoredMeal[]>();
    for (const m of retry) byKey.set(keyOf(m.day, m.slot), [...(byKey.get(keyOf(m.day, m.slot)) ?? []), m]);
    const needs: Need[] = [];
    for (const meals of byKey.values()) {
      for (const m of meals) accepted.splice(accepted.indexOf(m), 1);
      needs.push({ day: meals[0].day, slot: meals[0].slot, groups: meals.map((m) => m.personIds), avoid: new Set(meals.map((m) => m.name)), boost: false, fallback: meals });
    }
    return needs;
  }

  let needs: Need[] = [];
  for (let day = 0; day < days; day++)
    for (const slot of wanted) needs.push({ day, slot, groups: initialGroups(slot), avoid: new Set(), boost: false, fallback: [] });

  let attempts = 0;
  for (;;) {
    if (needs.length === 0) {
      if (attempts >= maxAttempts) break;
      needs = kcalRetryNeeds();
      if (needs.length === 0) break;
    }
    if (attempts >= maxAttempts) break;
    attempts++;

    let raw: unknown;
    try {
      raw = await withTimeout(() => engine.generatePlan({ householdId: draft.id, startDate: opts.startDate, defaults, slots: toRequests(needs) }), timeoutMs);
    } catch {
      return { status: "engine_unavailable" };
    }

    const parsed = parsePlanOutput(raw);
    if (!parsed.ok) {
      for (const n of needs) noteFailure(n.day, n.slot, "ENGINE_OUTPUT");
      continue;
    }

    const taken = new Set<number>();
    const next: Need[] = [];
    for (const n of needs) {
      const unresolved: string[][] = [];
      const failedNames = new Set<string>();
      for (const g of n.groups) {
        const idx = parsed.plan.meals.findIndex((m, i) => !taken.has(i) && m.day === n.day && m.slot === n.slot && sameSet(m.personIds, g));
        if (idx < 0) {
          noteFailure(n.day, n.slot, "NO_DISH");
          unresolved.push(...(g.length > 1 ? g.map((id) => [id]) : [g]));
          continue;
        }
        taken.add(idx);
        const em = parsed.plan.meals[idx];
        const problems = await problemsWith(em, g, n.day, n.slot);
        const passers = g.filter((id) => !problems.has(id));
        if (passers.length > 0) accepted.push(finalize(em, passers, parsed.plan));
        for (const id of g.filter((x) => problems.has(x))) {
          for (const rule of problems.get(id)!) noteFailure(n.day, n.slot, rule);
          unresolved.push([id]);
          failedNames.add(em.name);
        }
      }
      if (unresolved.length > 0) next.push({ ...n, groups: unresolved, avoid: new Set([...n.avoid, ...failedNames]) });
    }
    needs = next;
  }

  // A slot that could not be improved keeps the meal it had.
  for (const n of needs)
    for (const f of n.fallback)
      if (!accepted.some((a) => a.day === f.day && a.slot === f.slot && a.personIds.some((p) => f.personIds.includes(p)))) accepted.push(f);

  const gaps: { day: number; slot: MealSlot }[] = [];
  for (let day = 0; day < days; day++)
    for (const slot of wanted)
      if (people.some((p) => accepted.filter((m) => m.day === day && m.slot === slot && m.personIds.includes(p.id)).length !== 1)) gaps.push({ day, slot });

  const skipped = check.skipped;
  const versions = { engineVersion: engine.engineVersion, promptVersion: engine.promptVersion };

  if (gaps.length > 0) {
    const plan: StoredPlan = {
      id: planId,
      householdId: draft.id,
      startDate: opts.startDate,
      status: "rejected",
      ...versions,
      meals: [],
      notes: [],
      reviewReasons: [`Validation failed after ${attempts} attempts`],
      skipped,
      defaults,
    };
    await ports.store.savePlan(plan);
    await ports.queue.enqueue({
      planId,
      householdId: draft.id,
      reason: `The engine could not produce a safe plan in ${attempts} attempts`,
      failures: gaps.map((g) => ({ ...g, rules: [...(failureRules.get(keyOf(g.day, g.slot)) ?? ["NO_DISH"])].sort() })),
    });
    return { status: "rejected", plan, customerMessage: CUSTOMER_MESSAGE };
  }

  const notes: string[] = [];

  // FR-AI-14: fasting days that fall short of protein are noted, and the days either side lean towards protein.
  const boostDays = new Set<number>();
  for (const f of draft.fasting ?? []) {
    const p = byId.get(f.memberId);
    if (!p || f.day < 0 || f.day >= days) continue;
    const protein = accepted.filter((m) => m.day === f.day && m.personIds.includes(p.id)).reduce((s, m) => s + m.nutritionPerPerson[p.id].proteinG, 0);
    const target = targets.get(p.id)!.proteinG * wantedShare;
    if (protein < PROTEIN_SHORT * target) {
      notes.push(`Day ${f.day + 1} (fasting): ${p.name} gets about ${Math.round(protein)} g protein against a ${Math.round(target)} g target.`);
      for (const d of [f.day - 1, f.day + 1]) if (d >= 0 && d < days) boostDays.add(d);
    }
  }
  if (boostDays.size > 0) {
    const boostNeeds: Need[] = [...boostDays].flatMap((day) =>
      wanted.flatMap((slot) => {
        const groups = accepted.filter((m) => m.day === day && m.slot === slot).map((m) => m.personIds);
        return groups.length ? [{ day, slot, groups, avoid: new Set<string>(), boost: true, fallback: [] as StoredMeal[] }] : [];
      }),
    );
    try {
      const raw = await withTimeout(() => engine.generatePlan({ householdId: draft.id, startDate: opts.startDate, defaults, slots: toRequests(boostNeeds) }), timeoutMs);
      const parsed = parsePlanOutput(raw);
      if (parsed.ok) {
        let adjusted = 0;
        for (const n of boostNeeds)
          for (const g of n.groups) {
            const em = parsed.plan.meals.find((m) => m.day === n.day && m.slot === n.slot && sameSet(m.personIds, g));
            const old = accepted.find((m) => m.day === n.day && m.slot === n.slot && sameSet(m.personIds, g));
            if (!em || !old || em.name === old.name) continue;
            if ((await problemsWith(em, g, n.day, n.slot)).size > 0) continue;
            const better = finalize(em, g, parsed.plan);
            if (isClamped(better) && !isClamped(old)) continue;
            accepted.splice(accepted.indexOf(old), 1, better);
            adjusted++;
          }
        if (adjusted > 0) notes.push(`${adjusted} meal(s) on the days around a fasting day were changed to higher-protein dishes.`);
      }
    } catch {
      // Best effort only: the plan is already complete and safe without it.
    }
  }

  // AC-AI-15: a day that cannot reach its calorie target is stated, not hidden.
  for (let day = 0; day < days; day++)
    for (const p of people)
      if (isOff(p.id, day)) {
        const kcal = dayKcal(p.id, day);
        const target = dayTarget(p.id);
        const pct = Math.round((Math.abs(kcal - target) / target) * 100);
        notes.push(`Day ${day + 1}: ${p.name}'s calories are ${pct}% ${kcal < target ? "below" : "above"} the target (${Math.round(kcal)} of ${Math.round(target)} kcal) because the available dishes could not reach it.`);
      }

  // SAF-05: a plan with a medical flag never goes straight to confirmed.
  const reviewPeople = people.map((p) => {
    const f = draft.fasting?.find((x) => x.memberId === p.id && x.day >= 0 && x.day < days);
    return f ? { ...p, fastingToday: f.type } : p;
  });
  const review = requiresDietitianReview(reviewPeople);
  // Nobody has given dates for festival fasts, so the planner cannot place them: a dietitian checks the week instead.
  if (people.some((p) => draft.festivalFasters?.includes(p.id))) review.reasons.push("festival fast to be placed");
  // AC-SF-05: a day with far too little food does not reach the cook on a note alone. A fast is allowed to be lighter.
  const starved = people.some((p) =>
    Array.from({ length: days }, (_, day) => day).some(
      (day) => accepted.some((m) => m.day === day && m.personIds.includes(p.id)) && dayKcal(p.id, day) < dayTarget(p.id) * (fastingOf(p.id, day) ? 0.5 : 0.75),
    ),
  );
  if (starved) review.reasons.push("too little food");
  // AC-MOD-18: one AI dish is enough. Anything not known to be the rule-based engine counts as AI.
  if (accepted.some((m) => !m.engineVersion.startsWith("rule-based"))) review.reasons.push("planned by AI");
  review.required = review.reasons.length > 0;

  const meals = [...accepted].sort((a, b) => a.day - b.day || SLOT_ORDER.indexOf(a.slot) - SLOT_ORDER.indexOf(b.slot) || a.personIds[0].localeCompare(b.personIds[0]));
  const plan: StoredPlan = {
    id: planId,
    householdId: draft.id,
    startDate: opts.startDate,
    status: review.required ? "pending_dietitian_review" : "validated",
    ...versions,
    meals,
    notes,
    reviewReasons: review.reasons,
    skipped,
    defaults,
  };
  await ports.store.savePlan(plan);
  const monitoring = { flagged: review.required, reasons: review.reasons };
  return plan.status === "validated" ? { status: "validated", plan, attempts, monitoring } : { status: "pending_dietitian_review", plan, attempts, monitoring };
}
