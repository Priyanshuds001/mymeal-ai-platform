import { describe, expect, it } from "vitest";
import { addDays, availableDaysText, groupLeave, shares, weekOf } from "./schedule";

describe("AC-CKR-01 the schedule's week", () => {
  it("runs Monday to Sunday around the day", () => {
    expect(weekOf("2026-12-22")).toEqual(["2026-12-21", "2026-12-22", "2026-12-23", "2026-12-24", "2026-12-25", "2026-12-26", "2026-12-27"]);
    expect(weekOf("2026-12-27")[0]).toBe("2026-12-21");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
  });
});

describe("AC-CKR-03 time off is listed in runs", () => {
  const row = (day: string, reason = "Family", status = "requested", visits = 3) => ({ day, reason, status, visits });
  it("joins neighbouring days with the same reason and answer", () => {
    expect(groupLeave([row("2026-12-25"), row("2026-12-26")])).toEqual([{ title: "Fri 25 to Sat 26 Dec", reason: "Family", status: "requested", visits: 6 }]);
  });
  it("keeps different answers and gaps apart", () => {
    const groups = groupLeave([row("2026-12-25"), row("2026-12-26", "Family", "approved"), row("2027-01-04", "Not well")]);
    expect(groups.map((g) => g.title)).toEqual(["Fri 25 Dec", "Sat 26 Dec", "Mon 4 Jan"]);
  });
});

describe("AC-CKR-04 the share of each star count", () => {
  it("is a whole percent, and nothing when there are no reviews", () => {
    expect(shares([3, 1, 0, 0, 0])).toEqual([75, 25, 0, 0, 0]);
    expect(shares([0, 0, 0, 0, 0])).toEqual([0, 0, 0, 0, 0]);
  });
});

describe("AC-CKR-06 availability in a line", () => {
  it("names a run or lists the days", () => {
    expect(availableDaysText([0, 1, 2, 3, 4, 5])).toBe("Mon to Sat");
    expect(availableDaysText([0, 2])).toBe("Mon, Wed");
    expect(availableDaysText([])).toBe("No days set");
  });
});
