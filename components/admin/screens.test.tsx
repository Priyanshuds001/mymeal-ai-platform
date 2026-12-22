import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SAMPLE, SAMPLE_TODAY } from "@/lib/admin/screens/sample";
import { assignView, assignmentsView, directoryView, mealPanel, profileView, scheduleView, verificationView } from "@/lib/admin/screens/views";
import { AssignPage } from "./assign-screen";
import { AssignmentsScreen } from "./assignments-screen";
import { AddCookScreen, DirectoryScreen, ProfileScreen } from "./cooks-screens";
import { ScheduleScreen } from "./schedule-screen";
import { Shell } from "./shell";
import { VerificationScreen } from "./verification-screen";

const noop = async () => ({});
const html = (node: React.ReactElement) => renderToStaticMarkup(node).replace(/<!-- -->/g, "");
const has = (markup: string, ...words: string[]) => words.forEach((w) => expect(markup).toContain(w));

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
    has(out, "Every home and meal for the week: who cooks, and what was logged or missed.", "14 to 20 December", "‹ Previous week", "Next week ›", "This week", "✓ logged", "Home and meal", "Thu 17", "Change the cook for this day only", "Save for today", "Empty meals", "have no cook");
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
    has(out, "Check each new cook before they can be assigned to a home.", "Trial visit", "Applications", "Police verification", "Food handling certificate", "Two references", "Approve cook", "Ask for more", "Reject", "Approve unlocks after every check is done.");
  });

  it("Cook directory, profile and Add a cook", () => {
    has(html(<DirectoryScreen view={directoryView(SAMPLE, SAMPLE_TODAY, { tab: "all", area: "", skill: "" })} filter={{ tab: "all", area: "", skill: "" }} />), "Every approved cook, where they work and how they are doing.", "Add a cook", "Visits this week", "Area: all", "Skill: all");
    const profile = html(<ProfileScreen view={profileView(SAMPLE, "s", SAMPLE_TODAY)!} pinChanged="2 Dec" panel={null} others={[]} actions={{ resetPin: noop, setActive: noop, remove: noop, stop: noop, save: noop }} />);
    has(profile, "Cook: Sunita", "Name and 4-digit PIN", "PIN changed", "Reset PIN", "Turn off", "Delete", "Special dishes", "Stop after today", "Documents");
    has(html(<AddCookScreen add={noop} />), "A name and a 4-digit PIN is enough to start. The rest can wait.", "4-digit PIN", "Make one", "Allergy-aware", "Upvas cooking", "Give the PIN to the cook in person.", "Add cook");
  });
});
