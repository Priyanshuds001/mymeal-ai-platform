import { CUISINES, NOT_SURE } from "./form-spec";
import type { FastingDay, HouseholdDraft, MemberDraft } from "../ai/types";
import { allergiesInText } from "./allergens";
import { daysBetween, parseIsoDate, weekdayIndex } from "./dates";
import { withWritten } from "./conditions";
import { ageOf, paceToKg, toDomainGoal } from "./member";
import type { HouseholdAnswers, MemberAnswers } from "./types";

/** `homeDislikes` is the household's list, which is saved as the account holder's own. */
function toMemberDraft(m: MemberAnswers, today: string, homeDislikes: string[] = []): MemberDraft {
  const draft: MemberDraft = { id: m.id, name: m.name, isAccountHolder: m.isAccountHolder };
  // No consent, no health data: the planner gets identity only and treats the person as incomplete (AC-ONB-10).
  // An answer without an explicit consent flag counts as no consent.
  if (m.consentGiven !== true) {
    draft.allergiesDeclared = false;
    draft.conditionsDeclared = false;
    return draft;
  }
  const age = ageOf(m, today);
  if (m.sex) draft.sex = m.sex;
  if (age !== null) draft.ageYears = age;
  if (m.heightCm !== undefined) draft.heightCm = m.heightCm;
  if (m.weightKg !== undefined) draft.weightKg = m.weightKg;
  if (m.targetWeightKg !== undefined) draft.targetWeightKg = m.targetWeightKg;
  if (m.goal) draft.goal = toDomainGoal(m.goal);
  if (m.pace && (m.goal === "lose" || m.goal === "gain")) draft.paceKgPerWeek = paceToKg(m.pace);
  if (m.activity) draft.activity = m.activity;
  if (m.diet) draft.diet = m.diet;
  draft.allergiesDeclared = m.allergiesDeclared === true;
  draft.allergies = [...(m.allergies ?? []), ...(m.blocked ?? []).map(({ allergen, severity }) => ({ allergen, severity }))];
  // an allergy written as a condition or a dislike counts too (AC-SF-03)
  const written = allergiesInText([...new Set([...(m.typedConditions ?? []), ...(m.dislikes ?? []), ...homeDislikes])]);
  for (const allergen of written.allergens) {
    if (!draft.allergies.some((a) => a.allergen === allergen)) draft.allergies.push({ allergen, severity: "severe" });
  }
  draft.unmappedAllergies = [...(m.typedAllergies ?? []), ...written.unknown];
  draft.conditionsDeclared = m.conditionsDeclared === true;
  draft.conditions = withWritten(m.conditions ?? [], m.typedConditions ?? []);
  draft.unmappedConditions = m.typedConditions ?? [];
  draft.medicines = m.medicines ?? [];
  draft.pregnant = m.pregnant ?? false;
  draft.breastfeeding = m.breastfeeding ?? false;
  const dislikes = [...new Set([...(m.dislikes ?? []), ...homeDislikes])];
  if (dislikes.length) draft.dislikes = dislikes;
  return draft;
}

/** Fasting rules become days of the plan week (day 0 is the start date). Festivals have no date, so they add no day (see festivalFasters). */
function fastingDays(members: MemberAnswers[], planStart: string): FastingDay[] {
  const start = parseIsoDate(planStart);
  if (!start) return [];
  const out: FastingDay[] = [];
  for (const m of members) {
    if (m.consentGiven !== true) continue;
    for (const rule of m.fasting ?? []) {
      const night = rule.atNight ? { atNight: true } : {};
      if (rule.kind === "weekday" && Number.isInteger(rule.weekday) && rule.weekday >= 0 && rule.weekday <= 6) {
        out.push({ memberId: m.id, day: (rule.weekday - weekdayIndex(start) + 7) % 7, type: rule.type, ...night });
      } else if (rule.kind === "date") {
        const on = parseIsoDate(rule.onDate);
        const day = on ? daysBetween(start, on) : -1;
        if (day >= 0 && day <= 6) out.push({ memberId: m.id, day, type: rule.type, ...night });
      }
    }
  }
  return out;
}

/** What the customer entered, in the shape the planner (spec 005) reads. */
export function toHouseholdDraft(h: HouseholdAnswers, today: string, planStart: string): HouseholdDraft {
  const draft: HouseholdDraft = {
    id: h.id,
    members: h.members.map((m) => toMemberDraft(m, today, m.isAccountHolder ? h.dislikes : [])),
    mealsWanted: h.mealsWanted,
    cuisines: h.cuisines.includes(NOT_SURE) ? [...CUISINES] : h.cuisines,
    fasting: fastingDays(h.members, planStart),
    festivalFasters: h.members.filter((m) => m.consentGiven === true && m.fasting?.some((r) => r.kind === "festival")).map((m) => m.id),
    packedLunchMemberIds: h.members.filter((m) => m.packedLunch === true).map((m) => m.id),
  };
  if (h.spice) draft.spice = h.spice;
  if (h.oil) draft.oil = h.oil;
  if (h.weeklyBudgetInr !== undefined) draft.weeklyBudgetInr = h.weeklyBudgetInr;
  if (h.equipment) draft.equipment = h.equipment;
  return draft;
}
