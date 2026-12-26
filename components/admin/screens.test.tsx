import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SAMPLE, SAMPLE_TODAY } from "@/lib/admin/screens/sample";
import { assignView, assignmentsView, directoryView, mealPanel, profileView, scheduleView, verificationView } from "@/lib/admin/screens/views";
import { AiScreen, type AiConfig } from "./ai-screen";
import { AssignPage } from "./assign-screen";
import { AssignmentsScreen } from "./assignments-screen";
import { HomeScreen, MemberForm } from "./customer-screens";
import { AddCookScreen, DirectoryScreen, ProfileScreen } from "./cooks-screens";
import { ScheduleScreen } from "./schedule-screen";
import { Shell } from "./shell";
import { VerificationScreen } from "./verification-screen";
import { VisitNotesScreen } from "./visit-notes-screen";

const noop = async () => ({});
const html = (node: React.ReactElement) => renderToStaticMarkup(node).replace(/<!-- -->/g, "");
const has = (markup: string, ...words: string[]) => words.forEach((w) => expect(markup).toContain(w));

describe("spec 025 visit notes", () => {
  it("AC-VN-02, 03 lists unchecked dishes and leftovers with who they belong to", () => {
    const out = html(<VisitNotesScreen days={7} rows={[{ id: "1", home: "#H-1 Rao", cook: "Sunita", when: "Lunch · 22 Dec", unchecked: ["Kheer"], leftovers: [{ dish: "Dal", portion: 0.5, person: "Asha" }, { dish: "Rice", portion: 1, person: null }] }]} />);
    has(out, "Visit notes", "#H-1 Rao", "Sunita", "Lunch · 22 Dec", "Kheer", "Dal · 0.5 portion · Asha", "Rice · 1 portion · Not sure", "Last 30 days");
    expect(out).not.toContain("<button");
  });

  it("AC-VN-06 says when there is nothing", () => {
    has(html(<VisitNotesScreen days={30} rows={[]} />), "No unchecked dishes or leftovers in the last 30 days.");
  });
});

describe("MYAI-070 the AI page", () => {
  const config: AiConfig = { generation: true, modelPlanner: true, trialDays: 7, minKcalFemale: 1200, minKcalMale: 1500, maxPace: 0.75, reviewAbove: 0.5, latest: null, calls: { total: 0, failed: 0, lastFailure: null } };
  const page = (calls: AiConfig["calls"]) => html(<AiScreen config={{ ...config, calls }} onSave={noop} />);
  it("says when the AI is not answering", () => {
    has(page(config.calls), "No calls in the last 7 days");
    has(page({ total: 12, failed: 0, lastFailure: null }), "12 calls in the last 7 days, all answered");
    has(page({ total: 4, failed: 4, lastFailure: "2026-12-26T06:00:00Z" }), "4 of 4 calls failed in the last 7 days", "26 Dec", "Check the Groq key", "role=\"alert\"");
  });
});

describe("AC-ADM-38 a deleted home", () => {
  it("does not offer a cook or a second delete", () => {
    const page = (deleted: boolean) => html(<HomeScreen canEdit act={{ addMember: noop, service: noop }} home={{
      id: "h", code: "H-1", name: "Rao", flat: "", area: "Baner", whatsapp: "", plan: "No plan", status: deleted ? "Deleted" : "No subscription", consent: "", link: "Off",
      served: 0, openIssues: 0, rules: [], favourites: [], avoid: [], notes: "", menuApproval: true, members: [], cooks: [], canPause: false, canCancel: false, deleted,
    }} />);
    has(page(false), "Assign a cook", ">Delete home<");
    const gone = page(true);
    has(gone, "This home was deleted");
    expect(gone).not.toContain("Assign a cook");
    expect(gone).not.toContain(">Delete home<");
  });
});

describe("spec 004 editing a member", () => {
  const form = (over: object) => html(<MemberForm member={{ id: "m1" }} reason="call" save={noop} health={{ name: "Leo", birthDate: null, ageYears: null, sex: null, heightCm: null, weightKg: null, activity: null, goal: null, diet: null, conditions: [], typedConditions: [], allergies: [], fasting: [], ...over }} />);
  const required = (over: object) => /<input(?=[^>]*name="birthDate")[^>]*required/.test(form(over));

  it("AC-ONB-40 a child must have a date of birth, and staff see the age on record", () => {
    expect(required({ ageYears: 8 })).toBe(true);
    expect(required({ goal: "healthy_growth" })).toBe(true);
    expect(required({ birthDate: "2018-05-10" })).toBe(true);
    expect(required({ ageYears: 34 })).toBe(false);
    expect(required({})).toBe(false);
    has(form({ ageYears: 8 }), "Only an age (8) is on record. Anyone under 18 needs a date of birth.");
    expect(form({ birthDate: "2018-05-10" })).not.toContain("needs a date of birth");
  });
});

describe("admin screens match the design boards", () => {
  it("the side menu lists every section and marks the open one", () => {
    const out = html(<Shell active="/admin/verification">x</Shell>);
    has(out, "MyMeal AI", "Operations today", "SCHEDULE", "All assignments", "Assign a cook", "Cooks and verification", "Cook directory", "Leave and replacement", "Admin team and roles");
    expect(out).toMatch(/aria-current="page"[^>]*>Cooks and verification/);
  });

  it("Schedule", () => {
    const view = scheduleView(SAMPLE, "2026-12-14", SAMPLE_TODAY);
    const panel = mealPanel(SAMPLE, "k", "lunch", "2026-12-18", SAMPLE_TODAY);
    const out = html(<ScheduleScreen view={view} panel={panel} changeDay={noop} dialog={null} />);
    has(out, "Every home and meal for the week: who cooks, and what was logged or missed.", "14 to 20 December", "‹ Previous week", "Next week ›", "This week", "✓ logged", "Home and meal", "Thu 17", "Change the cook for this day only", "Save for this day", "Empty meals", "have no cook");
  });

  it("All assignments", () => {
    const out = html(<AssignmentsScreen data={assignmentsView(SAMPLE, SAMPLE_TODAY, { tab: "all", q: "" })} tab="all" />);
    has(out, "Every home and meal, who cooks it and when it ends.", "Ending soon", "Search home or cook", "#H-2041 Kulkarni", "No end date", "Empty", "A cook gets a request to accept every new assignment.");
  });

  it("Assign a cook", () => {
    const out = html(<AssignPage view={assignView(SAMPLE, "k", SAMPLE_TODAY, {})!} homes={[{ id: "k", label: "Kulkarni" }]} filters={{}} replace={null} emptyMeals={["dinner"]} assign={noop} />);
    has(out, "You decide who cooks for this household.", "The cook must be able to handle", "Peanut allergy", "The cook sees recipes and prep notes only, not the health profile.", "Available cooks", "Free at both visits", "Fewest homes today", "The household is told who is coming once they accept.");
  });

  it("Cooks and verification", () => {
    const out = html(<VerificationScreen view={verificationView(SAMPLE, { tab: "new", selected: null })} canReopen={false} setCheck={noop} review={noop} />);
    has(out, "Check each new cook before they can be assigned to a home.", "Trial visit", "Applications", "Police verification", "Food handling certificate", "Two references", "Approve cook", "Reject", "Approve unlocks after every check is done.");
  });

  it("Cook directory, profile and Add a cook", () => {
    has(html(<DirectoryScreen view={directoryView(SAMPLE, SAMPLE_TODAY, { tab: "all", area: "", skill: "" })} filter={{ tab: "all", area: "", skill: "" }} />), "Every approved cook, where they work and how they are doing.", "Add a cook", "Visits this week", "Area: all", "Skill: all");
    const profile = html(<ProfileScreen view={profileView(SAMPLE, "s", SAMPLE_TODAY)!} pinChanged="2 Dec" panel={null} others={[]} actions={{ resetPin: noop, setActive: noop, remove: noop, stop: noop, save: noop }} />);
    has(profile, "Cook: Sunita", "Name and 4-digit PIN", "PIN changed", "Reset PIN", "Turn off", "Delete", "Special dishes", "Stop after today", "Documents");
    has(html(<AddCookScreen add={noop} />), "A name and a 4-digit PIN is enough to start. The rest can wait.", "4-digit PIN", "Make one", "Allergy-aware", "Upvas cooking", "Give the PIN to the cook in person.", "Add cook");
  });
});
