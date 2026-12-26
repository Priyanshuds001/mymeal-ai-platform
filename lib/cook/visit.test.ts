import { describe, expect, it } from "vitest";
import { finishedNote, allergyTick, missingToServe, missingToStart, readyCount, amount, clock, nextVisit, portions, visitState, homeColor, homeTag } from "./visit";

describe("MYAI-076 an ingredient marked as finished", () => {
  it("is named before the cook starts, and only for this dish", () => {
    const list = [{ id: "spinach", name: "Spinach" }, { id: "dal", name: "Toor dal" }, { id: "oil", name: "Oil" }];
    expect(finishedNote(list, [])).toBeNull();
    expect(finishedNote(list, ["rice"])).toBeNull();
    expect(finishedNote(list, ["spinach"])).toBe("Spinach is marked as finished. Check with the home or ask the admin team before you start.");
    expect(finishedNote(list, ["oil", "spinach"])).toBe("Spinach and Oil are marked as finished. Check with the home or ask the admin team before you start.");
  });
});

describe("AC-COOK-19 what is still to confirm is counted", () => {
  it("counts only the ticks that belong to the list", () => {
    expect(readyCount(["a", "b", "c"], ["a", "c", "x"])).toEqual({ done: 2, total: 3, left: 1 });
  });
});

describe("AC-COOK-38 finishing needs served, portions and a clean kitchen", () => {
  it("names what is missing", () => {
    expect(missingToServe(["served"])).toEqual(["the portions", "the clean kitchen"]);
    expect(missingToServe(["served", "portions", "kitchen"])).toEqual([]);
  });
});

describe("showing a visit from the database", () => {
  it("writes a person's portion to one decimal", () => {
    expect(portions(1.373489010989011)).toBe("1.4 portions");
    expect(portions(1)).toBe("1 portion");
    expect(portions(0.96)).toBe("1 portion");
  });
  it("writes clock times and amounts the way the boards do", () => {
    expect([clock("11:00:00"), clock("18:30:00"), clock("00:05:00"), clock("12:00:00")]).toEqual(["11:00 am", "6:30 pm", "12:05 am", "12:00 pm"]);
    expect([amount(300), amount(1200), amount(1000)]).toEqual(["300 g", "1.2 kg", "1 kg"]);
  });
  it("AC-COOK-15 picks the first meal still to be served", () => {
    const v = (mealId: string, status: string) => ({ mealId, status });
    expect(nextVisit([v("a", "served"), v("b", "skipped"), v("c", "scheduled")])?.mealId).toBe("c");
    expect(nextVisit([v("a", "served")])).toBeUndefined();
  });
});

describe("a visit's state", () => {
  const at = (india: string) => new Date(`${india}+05:30`);
  const visit = (status: string) => ({ status, visitEnd: "12:00:00" });

  it("is open until the visit ends, then time over", () => {
    expect(visitState(visit("scheduled"), "2026-12-23", at("2026-12-23T12:00:00"))).toBe("open");
    expect(visitState(visit("scheduled"), "2026-12-23", at("2026-12-23T12:01:00"))).toBe("time_over");
    expect(visitState(visit("scheduled"), "2026-12-24", at("2026-12-23T23:00:00"))).toBe("open");
    expect(visitState(visit("scheduled"), "2026-12-22", at("2026-12-23T00:10:00"))).toBe("time_over");
  });

  it("keeps a started meal open so it can be logged", () => {
    expect(visitState(visit("preparing"), "2026-12-23", at("2026-12-23T15:00:00"))).toBe("open");
  });

  it("says served or skipped whatever the time", () => {
    expect(visitState(visit("confirmed_eaten"), "2026-12-23", at("2026-12-23T08:00:00"))).toBe("served");
    expect(visitState(visit("skipped"), "2026-12-23", at("2026-12-23T08:00:00"))).toBe("skipped");
  });
});

describe("before cooking may start (AC-COOK-22)", () => {
  const list = ["hands", "apron"];
  it("needs the allergy note accepted and every hygiene tick", () => {
    expect(missingToStart(["peanut"], list, [])).toEqual(["accept the allergy note", "finish the hygiene checklist (0 of 2 done)"]);
    expect(missingToStart(["peanut"], list, ["hands", "apron"])).toEqual(["accept the allergy note"]);
    expect(missingToStart(["peanut"], list, ["hands", allergyTick(["peanut"])])).toEqual(["finish the hygiene checklist (1 of 2 done)"]);
    expect(missingToStart(["peanut"], list, ["hands", "apron", allergyTick(["peanut"])])).toEqual([]);
  });
  it("asks for no allergy note at a home without one", () => expect(missingToStart([], list, list)).toEqual([]));
  it("asks again when the allergies change, but not when only their order does", () => {
    const ticked = [...list, allergyTick(["peanut", "milk"])];
    expect(missingToStart(["milk", "peanut"], list, ticked)).toEqual([]);
    expect(missingToStart(["milk", "peanut", "kiwi allergy"], list, ticked)).toEqual(["accept the allergy note"]);
  });
});

describe("a home's tag and colour", () => {
  it("writes the tag as the database does, and keeps one colour for a home", () => {
    expect(homeTag("8be1abcd-0000-0000-0000-000000000000")).toBe("H-8BE1");
    expect(homeColor("H-8BE1")).toBe(homeColor("H-8BE1"));
    expect(homeColor("H-8BE1")).not.toBe(homeColor("H-C668"));
  });
});
