import { describe, expect, it } from "vitest";
import { ALLERGEN_PICKS, classifyAllergy } from "./allergens";
import { classifyCondition, flagsOffered } from "./conditions";

describe("allergies (AC-ONB-12, 13)", () => {
  it("maps the picks and common spellings to the tags the safety rules use", () => {
    const cases: [string, string][] = [
      ["Peanuts", "peanut"], ["groundnut", "peanut"], ["Dairy", "milk"], ["milk", "milk"], ["Gluten", "gluten"], ["wheat", "gluten"],
      ["Soy", "soy"], ["soya", "soy"], ["Tree nuts", "tree_nut"], ["cashew", "tree_nut"], ["Sesame", "sesame"], ["til", "sesame"],
      ["Shellfish", "shellfish"], ["prawn", "shellfish"], ["egg", "egg"], ["  FISH ", "fish"],
    ];
    for (const [typed, tag] of cases) expect(classifyAllergy(typed)).toEqual({ typed: false, allergen: tag });
  });
  it("keeps an unknown allergy as typed text for an admin to map", () => {
    for (const [typed, tag] of [["kaju", "tree_nut"], ["Badam", "tree_nut"], ["moongphali", "peanut"], ["Jhinga", "shellfish"], ["paneer", "milk"]]) expect(classifyAllergy(typed), typed).toEqual({ typed: false, allergen: tag });
    expect(classifyAllergy("kiwi")).toEqual({ typed: true, text: "kiwi" });
  });
  it("returns null for blank input", () => {
    expect(classifyAllergy("   ")).toBeNull();
  });
  it("every pick on the screen maps to a tag", () => {
    for (const label of ALLERGEN_PICKS) expect(classifyAllergy(label)).toMatchObject({ typed: false });
  });
});

describe("conditions (AC-ONB-14, 15)", () => {
  it("maps listed conditions", () => {
    expect(classifyCondition("Diabetes")).toEqual({ kind: "condition", typed: false, condition: "diabetes" });
    expect(classifyCondition("thyroid")).toEqual({ kind: "condition", typed: false, condition: "thyroid" });
    expect(classifyCondition("Kidney condition")).toEqual({ kind: "condition", typed: false, condition: "kidney" });
    expect(classifyCondition("high blood pressure")).toEqual({ kind: "condition", typed: false, condition: "hypertension" });
    expect(classifyCondition("BP")).toEqual({ kind: "condition", typed: false, condition: "hypertension" });
  });
  it("keeps an unknown condition as typed text", () => {
    expect(classifyCondition("lupus")).toEqual({ kind: "condition", typed: true, text: "lupus" });
  });
  it("turns pregnancy and breastfeeding into flags, not conditions", () => {
    expect(classifyCondition("Pregnancy")).toEqual({ kind: "flag", flag: "pregnant" });
    expect(classifyCondition("breastfeeding")).toEqual({ kind: "flag", flag: "breastfeeding" });
  });
  it("returns null for blank input", () => {
    expect(classifyCondition("")).toBeNull();
  });
  it("offers pregnancy and breastfeeding only to females aged 12 to 55", () => {
    expect(flagsOffered("female", 30)).toEqual(["pregnant", "breastfeeding"]);
    expect(flagsOffered("male", 30)).toEqual([]);
    expect(flagsOffered("female", 8)).toEqual([]);
    expect(flagsOffered("female", 60)).toEqual([]);
  });
});

describe("lookup tables ignore inherited object keys (review: prototype keys)", () => {
  it("keeps constructor, __proto__, toString and hasOwnProperty as typed text", () => {
    for (const word of ["constructor", "__proto__", "toString", "hasOwnProperty", "valueOf"]) {
      expect(classifyAllergy(word)).toEqual({ typed: true, text: word });
      expect(classifyCondition(word)).toEqual({ kind: "condition", typed: true, text: word });
    }
  });
  it("lactose and sugar are not silently mapped to an allergy or diabetes", () => {
    expect(classifyAllergy("lactose")).toEqual({ typed: true, text: "lactose" });
    expect(classifyCondition("sugar")).toEqual({ kind: "condition", typed: true, text: "sugar" });
  });
});
