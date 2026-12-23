// Spec 030: the fixed question list.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { currentAnswers, missingRequired, QUESTIONS, validAnswer } from "./questions";

describe("diet questions", () => {
  it("AC-DIE-06 asks only what applies and is not answered", () => {
    expect(missingRequired({})).toEqual([]);
    expect(missingRequired({ conditions: ["kidney"] })).toEqual(["kidney_stage", "doctor_limit"]);
    expect(missingRequired({ conditions: ["diabetes"], pregnant: true }, { diabetes_type: "type_2" })).toEqual(["pregnancy_stage"]);
  });
  it("AC-DIE-09 takes fixed choices only", () => {
    expect(validAnswer("kidney_stage", "stage_3")).toBe(true);
    expect(validAnswer("kidney_stage", "very bad")).toBe(false);
    expect(validAnswer("dislikes", "brinjal,okra")).toBe(true);
    expect(validAnswer("dislikes", "brinjal,my own words")).toBe(false);
    expect(validAnswer("appetite", "small,large")).toBe(false);
    expect(validAnswer("nope", "x")).toBe(false);
  });
});

it("the database takes the same choices as the app", () => {
  const sql = readFileSync("db/migrations/0094_diet_answers.sql", "utf8");
  for (const q of QUESTIONS) expect(sql).toContain(`when '${q.id}' then array[${q.choices.map((x) => `'${x.value}'`).join(", ")}]`);
});

describe("answers that still count", () => {
  const now = new Date("2026-06-01T00:00:00Z");
  const row = (question_id: string, updated_at: string) => ({ question_id, answer: "first", updated_at });
  it("drops an out of date pregnancy answer, so it is asked again", () => {
    expect(currentAnswers({ pregnant: true }, [row("pregnancy_stage", "2026-01-01T00:00:00Z")], now)).toEqual({});
    expect(currentAnswers({ pregnant: true }, [row("pregnancy_stage", "2026-05-20T00:00:00Z")], now)).toEqual({ pregnancy_stage: "first" });
  });
  it("drops an answer once the question no longer applies", () => {
    expect(currentAnswers({ pregnant: false }, [row("pregnancy_stage", "2026-05-20T00:00:00Z")], now)).toEqual({});
  });
});
