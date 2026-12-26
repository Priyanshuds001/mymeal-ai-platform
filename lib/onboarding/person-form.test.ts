import { describe, expect, it } from "vitest";
import { ageParts } from "./dates";
import { holder, household } from "./fixtures";
import { CUISINES, NOT_SURE, personSpec, shownFields, stepSpec, togglePick } from "./form-spec";
import { toHouseholdDraft } from "./to-household-draft";

const TODAY = "2026-12-26";

describe("age from the date of birth (AC-ONB-43)", () => {
  it("counts whole years and months up to today", () => {
    expect(ageParts("2019-03-14", TODAY)).toEqual({ years: 7, months: 9 });
    expect(ageParts("2019-12-26", TODAY)).toEqual({ years: 7, months: 0 });
    expect(ageParts("2019-12-27", TODAY)).toEqual({ years: 6, months: 11 });
    expect(ageParts("2026-11-30", TODAY)).toEqual({ years: 0, months: 0 });
  });
  it("gives nothing for a date to come or one that is not real", () => {
    for (const bad of ["2026-12-27", "2019-02-30", "14/0", ""]) expect(ageParts(bad, TODAY)).toBeNull();
  });
});

describe("cuisines: Not sure (AC-ONB-44)", () => {
  it("is offered in sign-up and for each person", () => {
    for (const fields of [stepSpec(4, { offerFlags: false }).fields, personSpec(2).fields]) {
      const f = fields.find((x) => x.name === "cuisines")!;
      expect("options" in f && f.options.at(-1)?.value).toBe(NOT_SURE);
    }
  });
  it("stands alone", () => {
    expect(togglePick(["Bengali", "Punjabi"], NOT_SURE)).toEqual([NOT_SURE]);
    expect(togglePick([NOT_SURE], "Bengali")).toEqual(["Bengali"]);
    expect(togglePick([NOT_SURE], NOT_SURE)).toEqual([]);
    expect(togglePick(["Bengali"], "Punjabi")).toEqual(["Bengali", "Punjabi"]);
  });
  it("lets the planner use every cuisine", () => {
    expect(toHouseholdDraft(household([holder()], { cuisines: [NOT_SURE] }), TODAY, TODAY).cuisines).toEqual(CUISINES);
    expect(toHouseholdDraft(household([holder()], { cuisines: ["Bengali"] }), TODAY, TODAY).cuisines).toEqual(["Bengali"]);
  });
});

describe("fasting questions (AC-ONB-45)", () => {
  const FAST = ["fastWeekdays", "festivals", "fastUntil", "fastType", "rockSalt"];
  const shown = (fields: ReturnType<typeof personSpec>["fields"], mode?: string) => shownFields(fields, mode ? { fastMode: [mode] } : {}).map((f) => f.name).filter((n) => FAST.includes(n));
  it("shows only what fits how the person fasts, in both forms", () => {
    for (const fields of [personSpec(2).fields, stepSpec(2, { offerFlags: false }).fields]) {
      expect(shown(fields)).toEqual([]);
      expect(shown(fields, "none")).toEqual([]);
      expect(shown(fields, "weekly")).toEqual(["fastWeekdays", "fastUntil", "fastType", "rockSalt"]);
      expect(shown(fields, "festival")).toEqual(["festivals", "fastUntil", "fastType", "rockSalt"]);
      expect(shown(fields, "date")).toEqual(["fastUntil", "fastType", "rockSalt"]);
      expect(shownFields(fields, {}).length).toBe(fields.length - 5);
    }
  });
});
