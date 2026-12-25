// Spec 019 part A: a listed medicine or supplement sends the plan to a dietitian (SAF-05), whichever path builds the person.
import { describe, expect, it } from "vitest";
import { household, member, START } from "../ai/fixtures";
import { generatePlan } from "../ai/generate-plan";
import { toPerson } from "../ai/inputs";
import { RuleBasedEngine } from "../ai/rule-based/engine";
import { memoryPorts } from "../ai/test-helpers";
import { eatersFrom } from "../cook/dish-eaters";
import { fastingNeedsReview } from "../onboarding/fasting";
import { holder, household as answers, TODAY } from "../onboarding/fixtures";
import { buildHouseholdView } from "../onboarding/household-view";
import { toHouseholdDraft } from "../onboarding/to-household-draft";
import { basePerson } from "./fixtures";
import { customerSafetyWords, listedMedicines, MEDICINE_ADVICE, MEDICINE_HINT, reviewerMedicines } from "./medicines";
import { stepSpec } from "../onboarding/form-spec";
import { requiresDietitianReview } from "./safety";
import { sampleIngredients } from "./sample-ingredients";
import { isMedicallyFlagged } from "./targets";

const taking = (...medicines: string[]) => ({ ...basePerson, medicines });

describe("AC-MED-04 what counts as a medicine", () => {
  it("words that mean none, on their own, are not medicines", () => {
    expect(listedMedicines(["None", " nil. ", "NO", "na", "N/A", "-", ""])).toEqual([]);
  });

  it("anything else counts, including other scripts", () => {
    expect(listedMedicines(["None", "Some tablet", "दवा", "no iron tablets"])).toEqual(["Some tablet", "दवा", "no iron tablets"]);
  });
});

describe("AC-MED-06 a listed medicine is a medical flag (SAF-05)", () => {
  it("flags the person and gives the reason", () => {
    expect(isMedicallyFlagged(taking("Some tablet"))).toBe(true);
    expect(requiresDietitianReview([taking("Some tablet")])).toEqual({ required: true, reasons: ["medicine or supplement"] });
  });

  it("an answer of none does not flag", () => {
    expect(requiresDietitianReview([taking("None")])).toEqual({ required: false, reasons: [] });
  });

  it("is carried from the household answers to the planner", () => {
    const draft = toHouseholdDraft(answers([holder({ medicines: ["Some tablet"] })]), TODAY, START);
    expect(toPerson(draft.members[0]).medicines).toEqual(["Some tablet"]);
  });

  it("AC-MED-07 an unknown medicine still gets a plan, saved as waiting for review", async () => {
    const ports = memoryPorts();
    const h = household({ members: [member({ medicines: ["A made up name"] })] });
    const result = await generatePlan(h, new RuleBasedEngine(), ports, { ingredients: sampleIngredients, startDate: START });
    expect(result.status).toBe("pending_dietitian_review");
    expect(ports.plans[0].reviewReasons).toContain("medicine or supplement");
    expect(ports.plans[0].meals.length).toBeGreaterThan(0);
  });

  it("shows the extra check on the household screen and for a fasting day", () => {
    const m = holder({ medicines: ["Some tablet"] });
    expect(buildHouseholdView(answers([m]), TODAY).rows[0].dietitianCheck).toBe(true);
    expect(fastingNeedsReview(m, TODAY)).toBe(true);
  });

  it("a cook's dish is not cleared for that person", () => {
    const profile = { id: "p1", name: "Asha", diet: "vegetarian" as const, conditions: [], unmapped_conditions: [], medicines: ["Some tablet"], pregnant: false, breastfeeding: false, birth_date: null, age_years: 30 };
    expect(eatersFrom(TODAY, [profile], [], [], [])[0].needsReview).toBe(true);
  });
});

describe("AC-MED-21 the safety line never claims medicines were checked", () => {
  it("says what was checked and adds the advice for a person with a medicine", () => {
    const w = customerSafetyWords([{ medicines: ["Some tablet"], allergies: [] }]);
    expect(w.checked).toBe("Every dish was checked against your diet and allergies.");
    expect(w.advice).toBe(MEDICINE_ADVICE);
  });

  it("keeps the allergen line, and gives no advice without a medicine", () => {
    const w = customerSafetyWords([{ medicines: ["none"], allergies: [{ allergen: "tree_nut" }] }, { allergies: [{ allergen: "tree_nut" }] }]);
    expect(w).toEqual({ checked: "No tree nut in any dish.", advice: null });
    expect(customerSafetyWords([{ allergies: [] }]).checked).toBe("Every dish was checked against your health details.");
  });
});

describe("AC-MED-23 what the reviewer sees", () => {
  it("with no signed list every medicine is to be checked by hand", () => {
    expect(reviewerMedicines(["Some tablet", "none", "Iron"])).toBe("Some tablet (not in our list: check by hand), Iron (not in our list: check by hand)");
    expect(reviewerMedicines(["nil"])).toBe("None");
  });
});

describe("AC-MED-22 the health form", () => {
  it("says before saving that a dietitian will check", () => {
    expect(MEDICINE_HINT).toBe("Separate with commas. A dietitian will check your plan before you can confirm it.");
    expect(JSON.stringify([1, 2, 3, 4].map((n) => stepSpec(n as 1, { offerFlags: true })))).toContain(MEDICINE_HINT);
  });
});
