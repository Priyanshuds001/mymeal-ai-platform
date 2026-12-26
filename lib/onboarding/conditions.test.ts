import { describe, expect, it } from "vitest";
import { conditionsInText, withWritten } from "./conditions";

describe("MYAI-057 conditions written in the customer's own words", () => {
  it.each([
    ["CKD stage 4", "kidney"], ["chronic kidney disease", "kidney"], ["Renal failure", "kidney"], ["on dialysis", "kidney"], ["nephrotic syndrome", "kidney"], ["high creatinine", "kidney"], ["किडनी की बीमारी", "kidney"],
    ["Type 2 diabetes", "diabetes"], ["diabetic", "diabetes"], ["pre-diabetes", "diabetes"], ["prediabetic", "diabetes"], ["T2DM", "diabetes"], ["Sugar", "diabetes"], ["high blood sugar", "diabetes"], ["sugar patient", "diabetes"], ["मधुमेह", "diabetes"], ["डायबिटीज", "diabetes"],
    ["High BP", "hypertension"], ["hypertensive", "hypertension"], ["blood pressure", "hypertension"], ["B.P.", "hypertension"], ["हाई बीपी", "hypertension"],
    ["hypothyroidism", "thyroid"], ["थायराइड", "thyroid"],
    ["hyperlipidemia", "cholesterol"], ["high triglycerides", "cholesterol"], ["LDL cholesterol 190", "cholesterol"],
    ["polycystic ovaries", "pcos"], ["PCOD problem", "pcos"],
    ["heart disease", "heart"], ["had a heart attack", "heart"], ["cardiac bypass", "heart"], ["angina", "heart"],
  ])("%s is read as %s", (text, want) => expect(conditionsInText([text])).toEqual([want]));

  it("reads several from one line", () => expect(conditionsInText(["diabetes, high bp and CKD"]).sort()).toEqual(["diabetes", "hypertension", "kidney"]));

  it.each(["lupus", "low bp", "low blood pressure", "low blood sugar", "hypoglycemia", "diabetes insipidus", "kidney stone", "no diabetes", "peanut allergy", "heartburn", ""])(
    "%s is not one of them", (text) => expect(conditionsInText([text])).toEqual([]));

  it("a denial of one does not hide another", () => {
    expect(conditionsInText(["no diabetes but CKD stage 3"])).toEqual(["kidney"]);
    expect(conditionsInText(["low bp, diabetes"])).toEqual(["diabetes"]);
    expect(conditionsInText(["kidney stone and kidney failure"])).toEqual(["kidney"]);
  });

  it("adds what is written to what was picked, once", () => {
    expect(withWritten(["diabetes"], ["sugar", "CKD"])).toEqual(["diabetes", "kidney"]);
    expect(withWritten([], [])).toEqual([]);
  });
});
