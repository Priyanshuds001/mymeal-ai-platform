import { describe, expect, it } from "vitest";
import { groupNotices, routeFor, timeLabel, unreadCount, type NoticeRow } from "./notifications";

// 21 Dec 2026, 15:30 in India (10:00 UTC)
const NOW = new Date("2026-12-21T10:00:00Z");
const row = (id: string, created_at: string, over: Partial<NoticeRow> = {}): NoticeRow => ({ id, message: id, kind: "meal", target: "today", read_at: null, created_at, ...over });

describe("notification targets (AC-ACC-13)", () => {
  const built = new Set(["today", "plan"] as const);
  it("opens a screen only from the fixed list and only when that screen exists", () => {
    expect(routeFor("today", built)).toBe("/today");
    expect(routeFor("plan", built)).toBe("/plan");
    expect(routeFor("subscription", built)).toBeNull(); // on the list, not built yet
  });
  it("never follows free text", () => {
    expect(routeFor("https://evil.example", built)).toBeNull();
    expect(routeFor("/today", built)).toBeNull();
    expect(routeFor(null, built)).toBeNull();
  });
});

describe("grouping (AC-ACC-12)", () => {
  it("groups by the India calendar day, newest first, and leaves out empty groups", () => {
    const g = groupNotices(
      [
        row("old", "2026-12-18T05:00:00Z"),
        row("late-yesterday-utc-but-today-in-india", "2026-12-20T20:00:00Z"), // 01:30 IST on 21 Dec
        row("yesterday", "2026-12-20T09:00:00Z"),
        row("morning", "2026-12-21T01:20:00Z"),
      ],
      NOW,
    );
    expect(g.map((x) => x.title)).toEqual(["Today", "Yesterday", "Earlier"]);
    expect(g[0].rows.map((r) => r.id)).toEqual(["morning", "late-yesterday-utc-but-today-in-india"]);
    expect(g[1].rows.map((r) => r.id)).toEqual(["yesterday"]);
    expect(g[2].rows.map((r) => r.id)).toEqual(["old"]);
  });
  it("returns no groups for no notices", () => {
    expect(groupNotices([], NOW)).toEqual([]);
  });
});

describe("unread count and time (AC-ACC-15)", () => {
  it("counts only unread notices", () => {
    expect(unreadCount([row("a", "2026-12-21T01:00:00Z"), row("b", "2026-12-21T02:00:00Z", { read_at: "2026-12-21T03:00:00Z" })])).toBe(1);
  });
  it("shows a clock time for today and yesterday and the weekday for older ones, in India time", () => {
    expect(timeLabel("2026-12-21T01:20:00Z", NOW)).toBe("6:50 am");
    expect(timeLabel("2026-12-20T09:00:00Z", NOW)).toBe("2:30 pm");
    expect(timeLabel("2026-12-16T09:00:00Z", NOW)).toBe("Wed");
  });
});
