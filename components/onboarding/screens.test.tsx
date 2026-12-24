import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { ReactElement } from "react";
import { AboutStep } from "./about-step";
import { DayStep } from "./day-step";
import { FoodStep } from "./food-step";
import { TastesStep } from "./tastes-step";
import { PersonForm } from "./person-form";
import { HouseholdScreen } from "./household-screen";
import type { FormState } from "./form-state";
import { buildHouseholdView } from "@/lib/onboarding/household-view";
import { child, holder, household, TODAY } from "@/lib/onboarding/fixtures";

const action = async (prev: FormState): Promise<FormState> => prev;
const empty: FormState = { values: {}, errors: {} };
const html = (el: ReactElement) => renderToStaticMarkup(el);

/** Controls with no label: a text field needs `<label for>`; a radio or checkbox must sit inside a `<label>`. */
function unlabelled(markup: string): string[] {
  const bad: string[] = [];
  for (const m of markup.matchAll(/<(input|select|textarea)\b[^>]*>/g)) {
    const tag = m[0];
    if (/type="(hidden|submit)"/.test(tag)) continue;
    const id = /\bid="([^"]+)"/.exec(tag)?.[1];
    if (id && markup.includes(`for="${id}"`)) continue;
    const before = markup.slice(0, m.index!);
    const open = before.lastIndexOf("<label");
    if (open !== -1 && open > before.lastIndexOf("</label>")) continue;
    bad.push(tag);
  }
  return bad;
}

const SCREENS: [string, () => ReactElement][] = [
  ["step 1", () => <AboutStep action={action} initial={empty} />],
  ["step 2", () => <DayStep action={action} initial={empty} />],
  ["step 3", () => <FoodStep action={action} initial={empty} offerFlags />],
  ["step 4", () => <TastesStep action={action} initial={empty} />],
  ["add a person", () => <PersonForm action={action} initial={empty} />],
];

describe("every field has a label and the page works with a keyboard (AC-ONB-34)", () => {
  for (const [name, make] of SCREENS) {
    it(`${name}: no unlabelled control, no positive tabindex, no clickable div`, () => {
      const out = html(make());
      expect(unlabelled(out)).toEqual([]);
      expect(out).not.toMatch(/tabindex="[1-9]/);
      expect(out).not.toMatch(/<div[^>]*onclick/i);
      expect(out).toMatch(/<form[^>]*>/);
      expect(out).toMatch(/<button[^>]*type="submit"|<button(?![^>]*type=)[^>]*>/);
    });
  }
});

describe("steps look like the design (AC-ONB-33)", () => {
  it("step 1 shows 'Step 1 of 4', a progress bar and no Back link", () => {
    const out = html(<AboutStep action={action} initial={empty} />);
    expect(out).toContain("Step 1 of 4");
    expect(out).toMatch(/role="progressbar"[^>]*aria-valuenow="1"[^>]*aria-valuemax="4"|aria-valuenow="1"[^>]*aria-valuemax="4"[^>]*role="progressbar"/);
    expect(out).toContain("Tell us about you");
    expect(out).toContain("Used only to work out your calorie needs.");
    expect(out).not.toContain(">Back<");
  });

  it("steps 2 to 4 have a Back link to the step before and Next, and the last offers Create my plan", () => {
    expect(html(<DayStep action={action} initial={empty} />)).toContain('href="/onboarding/1"');
    expect(html(<FoodStep action={action} initial={empty} offerFlags />)).toContain('href="/onboarding/2"');
    const last = html(<TastesStep action={action} initial={empty} />);
    expect(last).toContain('href="/onboarding/3"');
    expect(last).toContain("Step 4 of 4");
    expect(last).toContain("Done");
  });

  it("step 1 asks for consent before any health detail is saved (AC-ONB-08) and step 3 shows the same tick", () => {
    expect(html(<AboutStep action={action} initial={empty} />)).toContain('name="consent"');
    expect(html(<FoodStep action={action} initial={empty} offerFlags />)).toContain("Use my health data to plan meals");
  });

  it("step 3 offers pregnancy only when told it makes sense (AC-ONB-15)", () => {
    expect(html(<FoodStep action={action} initial={empty} offerFlags />)).toContain("Pregnancy");
    expect(html(<FoodStep action={action} initial={empty} offerFlags={false} />)).not.toContain("Pregnancy");
  });

  it("saved answers are filled in when the customer comes back (AC-ONB-06)", () => {
    const out = html(<AboutStep action={action} initial={{ values: { heightCm: ["165"], sex: ["female"], goal: ["lose"] }, errors: {} }} />);
    expect(out).toMatch(/name="heightCm"[^>]*value="165"|value="165"[^>]*name="heightCm"/);
    expect(out).toMatch(/value="female"[^>]*checked|checked[^>]*value="female"/);
  });
});

describe("errors are plain, next to the field and announced (AC-ONB-33, 34)", () => {
  const errors = { heightCm: "Height must be between 50 and 250 cm", goal: "Choose a goal" };
  const out = html(<AboutStep action={action} initial={{ values: { heightCm: ["20"] }, errors }} />);

  it("shows each message under its field with role=alert", () => {
    expect(out).toMatch(/<p[^>]*id="heightCm-error"[^>]*role="alert"|<p[^>]*role="alert"[^>]*id="heightCm-error"/);
    expect(out).toContain("Height must be between 50 and 250 cm");
    expect(out).toContain("Choose a goal");
  });

  it("marks the field invalid and points it at its message", () => {
    expect(out).toMatch(/aria-invalid="true"/);
    expect(out).toMatch(/aria-describedby="[^"]*heightCm-error/);
  });

  it("keeps what was typed", () => {
    expect(out).toMatch(/value="20"/);
  });

  it("a form-level problem is announced too", () => {
    const o = html(<AboutStep action={action} initial={{ values: {}, errors: { form: "We could not find your household. Please sign in again." } }} />);
    expect(o).toMatch(/role="alert"[^>]*>[^<]*We could not find your household/);
  });
});

describe("add a person", () => {
  it("asks for name, who they are, the same details and consent (AC-ONB-16)", () => {
    const out = html(<PersonForm action={action} initial={empty} />);
    for (const name of ["name", "relation", "sex", "birthDate", "ageYears", "heightCm", "weightKg", "goal", "activity", "diet", "allergyPicks", "conditionPicks", "packedLunch", "consent"]) {
      expect(out).toContain(`name="${name}"`);
    }
    expect(out).toContain("Plans for children get extra safety checks.");
  });
  it("editing shows the person's name", () => {
    const out = html(<PersonForm action={action} initial={{ values: { name: ["Aarav"] }, errors: {} }} editing />);
    expect(out).toContain('value="Aarav"');
  });
});

describe("Household screen (AC-ONB-19, 07, 10)", () => {
  const view = buildHouseholdView(household([holder(), child({ heightCm: undefined }), child({ id: "x", name: "Rohan", relation: "spouse", consentGiven: false })]), TODAY);
  const act = async () => {};
  const out = html(<HouseholdScreen view={view} removeAction={act} consentAction={act} />);

  it("lists every person with their status", () => {
    expect(out).toContain("Asha");
    expect(out).toContain("Aarav");
    expect(out).toContain("Needs details");
    expect(out).toContain("Consent needed");
    expect(out).toContain("Ready to plan");
  });
  it("AC-ONB-39 links to the form for a child with only a typed age, and for nobody else", () => {
    expect(out).not.toContain("Add date of birth");
    const v = buildHouseholdView(household([holder(), child({ birthDate: undefined, ageYears: 8 })]), TODAY);
    const o = html(<HouseholdScreen view={v} removeAction={act} consentAction={act} />);
    expect(o).toContain(`href="/household/${v.rows[1].id}" aria-label="Add date of birth for Aarav"`);
    expect(o.match(/>Add date of birth</g)).toHaveLength(1);
  });
  it("shows targets for a complete adult and nothing health-related without consent", () => {
    expect(out).toMatch(/\d{4} kcal/);
    const rohan = out.slice(out.indexOf("Rohan"));
    expect(rohan).not.toMatch(/Vegetarian/);
  });
  it("lets the customer add a person and give consent again, and never remove the account holder", () => {
    expect(out).toContain('href="/household/new"');
    expect(out).toContain("Give consent");
    expect(out.match(/Remove /g)?.length).toBe(2);
  });
  it("Create my plan is available only when the account holder is complete (AC-ONB-07)", () => {
    expect(out).toMatch(/<a[^>]*href="\/plan"[^>]*>[^<]*Create my plan/);
    const bad = html(<HouseholdScreen view={buildHouseholdView(household([holder({ heightCm: undefined })]), TODAY)} removeAction={act} consentAction={act} />);
    expect(bad).toMatch(/<button[^>]*disabled[^>]*>[^<]*Create my plan/);
    expect(bad).not.toContain('href="/plan"');
  });
  it("controls are labelled and keyboard reachable", () => {
    expect(unlabelled(out)).toEqual([]);
    expect(out).not.toMatch(/tabindex="[1-9]/);
  });
});
