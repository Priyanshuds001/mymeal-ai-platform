import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ALLERGY_WORD_LISTS, allergiesInText, writtenAllergies } from "./allergens";

/** The database test runs the same sentences through mymeal.written_allergies (db/tests/written_allergies.test.sql). */
describe("an allergy that also names something that is not food (AC-SF-03)", () => {
  it("keeps the food in the sentence, known or not", () => {
    for (const text of ["Skin allergy from brinjal", "Dust and kiwi allergy", "allergic to pollen, also to banana", "Animal products allergy"]) {
      expect(allergiesInText([text]), text).toEqual({ allergens: [], unknown: [text] });
    }
    expect(allergiesInText(["skin allergy from peanuts"])).toEqual({ allergens: ["peanut"], unknown: [] });
    expect(allergiesInText(["dust, peanut and kiwi allergy"])).toEqual({ allergens: ["peanut"], unknown: ["dust, peanut and kiwi allergy"] });
  });

  it("still blocks nothing for an allergy to something that is not food", () => {
    const texts = ["dust allergy", "Skin allergy", "seasonal allergies in spring", "allergic to cat hair", "dust mite allergy", "bee sting allergy", "penicillin allergy", "no drug allergies"];
    for (const text of texts) expect(allergiesInText([text]), text).toEqual({ allergens: [], unknown: [] });
  });
});

describe("MYAI-060 an allergy that is misspelled or written in Hindi", () => {
  it("still blocks the food it names", () => {
    for (const text of ["alergic to peanuts", "peanut alergy", "allegic to peanut", "Peanuts - allergie", "alargic to peanuts", "elergy peanut", "allergi peanut", "bad reaction to peanuts", "peanut reactions"])
      expect(allergiesInText([text]), text).toEqual({ allergens: ["peanut"], unknown: [] });
    expect(allergiesInText(["prawn alergy and kiwi"])).toEqual({ allergens: ["shellfish"], unknown: ["prawn alergy and kiwi"] });
  });
  it("blocks every dish when the food cannot be read, until the team has matched it", () => {
    for (const text of ["मूंगफली से एलर्जी", "दूध की अलर्जी", "शेंगदाण्याची ॲलर्जी"]) expect(allergiesInText([text]), text).toEqual({ allergens: [], unknown: [text] });
  });
  it("leaves ordinary dislikes and denials alone", () => {
    for (const text of ["large onions", "allegedly healthy food", "peanuts", "no alergies", "dust alergy", "energy drinks"]) expect(allergiesInText([text]), text).toEqual({ allergens: [], unknown: [] });
  });
});

describe("writtenAllergies, for the screens that list allergies (AC-SF-03)", () => {
  it("reads conditions, own dislikes and the household's, and leaves out what was also picked", () => {
    expect(writtenAllergies({ allergies: [{ allergen: "peanut" }], typedConditions: ["milk allergy"], dislikes: ["peanut allergy", "okra"] }, ["kiwi allergy"]))
      .toEqual({ allergens: ["milk"], unknown: ["kiwi allergy"] });
  });
});

describe("the database reads a sentence with the same words", () => {
  const sql = readFileSync(join(process.cwd(), "db/migrations/0133_misspelled_allergies.sql"), "utf8");
  const list = (name: string) => new RegExp(`\\b${name} constant text\\[\\] := string_to_array\\('([^']*)'`).exec(sql)?.[1].split(" ").sort();

  it("has the same foods and word lists as this file", () => {
    expect(JSON.parse(/foods constant jsonb := '([^']*)'/.exec(sql)![1])).toEqual(ALLERGY_WORD_LISTS.foods);
    expect(list("filler")).toEqual([...ALLERGY_WORD_LISTS.filler].sort());
    expect(list("denial")).toEqual([...ALLERGY_WORD_LISTS.denial].sort());
    expect(list("not_food")).toEqual([...ALLERGY_WORD_LISTS.notFood].sort());
    expect(list("around_not_food")).toEqual([...ALLERGY_WORD_LISTS.aroundNotFood].sort());
  });
});
