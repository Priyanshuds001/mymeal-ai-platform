import { describe, expect, it } from "vitest";
import { emptyLog, groceryItems, halves, leftoversAnswered, nextLevel, review, setLeftover, toggleFor, logPayload, applyChecks, dishProblems, uncheckedProblems } from "./log";

describe("MYAI-001 a dish the server has not answered for", () => {
  const made = (name: string) => [{ name, amount: 1, for: ["p1"], typed: true }];
  it("is held back when its name holds something the home must avoid", () => {
    expect(uncheckedProblems(made("Peanut chikki"), "Dal", [], ["peanut", "tree_nut"])).toHaveLength(1);
    expect(uncheckedProblems(made("Kaju katli"), "Dal", [], ["kaju"])).toHaveLength(1);
    expect(uncheckedProblems(made("Drumstick curry"), "Dal", [], ["drumstick"])).toHaveLength(1);
  });
  it("is not held back when nothing in the name is avoided, when it is the planned dish, or once the server has answered", () => {
    expect(uncheckedProblems(made("Lemon rice"), "Dal", [], ["peanut"])).toEqual([]);
    expect(uncheckedProblems(made("Peanut chikki"), "Peanut chikki", [], ["peanut"])).toEqual([]);
    expect(uncheckedProblems(made("Peanut chikki"), "Dal", [{ dish: "Peanut chikki", profileId: "p1", ok: null, reason: null }], ["peanut"])).toEqual([]);
  });
});

describe("AC-COOK-24 step 1 needs food left, or Nothing left", () => {
  it("is unanswered at first, answered either way", () => {
    expect(leftoversAnswered(emptyLog())).toBe(false);
    expect(leftoversAnswered({ ...emptyLog(), nothingLeft: true })).toBe(true);
  });
  it("needs to know who left each dish", () => {
    const log = setLeftover(emptyLog(), "Moong chilla", { halves: 1 });
    expect(leftoversAnswered(log)).toBe(false);
    expect(leftoversAnswered(setLeftover(log, "Moong chilla", { by: ["Aarav"] }))).toBe(true);
  });
  it("removes a dish at zero and clears Nothing left when food is marked", () => {
    const log = setLeftover({ ...emptyLog(), nothingLeft: true }, "Moong chilla", { halves: 1 });
    expect(log.nothingLeft).toBe(false);
    expect(setLeftover(log, "Moong chilla", { halves: 0 }).leftovers).toEqual({});
  });
  it("writes amounts in halves", () => {
    expect([1, 2, 3].map(halves)).toEqual(["½", "1", "1½"]);
  });
});

describe("AC-COOK-27 who each dish is for", () => {
  it("adds and removes a member", () => {
    const made = [{ name: "Roti", amount: 6, for: ["Asha"] }];
    expect(toggleFor(made, "Roti", "Aarav")[0].for).toEqual(["Asha", "Aarav"]);
    expect(toggleFor(made, "Roti", "Asha")[0].for).toEqual([]);
  });
});

describe("AC-COOK-30 jar levels", () => {
  it("goes round the five levels", () => {
    expect(nextLevel(undefined)).toBe("Finished");
    expect(nextLevel("Finished")).toBe("Almost gone");
    expect(nextLevel("Full")).toBe("Finished");
  });
  it("puts Low and Finished items on the grocery list", () => {
    expect(groceryItems({ Atta: "Low", Paneer: "Finished", Onion: "Full" })).toEqual(["Atta", "Paneer"]);
  });
});

describe("AC-COOK-33 the review says what each step holds", () => {
  it("summarises the four steps", () => {
    const log = setLeftover(emptyLog(), "Moong chilla", { halves: 1, by: ["Aarav"] });
    const r = review({ ...log, made: [{ name: "Roti", amount: 6, for: ["Asha"] }], stock: { Atta: "Low" }, tags: ["Guest came"], note: "Gas low" });
    expect(r).toEqual(["½ Moong chilla left by Aarav.", "6 Roti for Asha.", "Atta low. Atta to buy.", "Guest came. Gas low"]);
  });
  it("includes what was bought today in the stock line", () => {
    const [, , stock] = review({ ...emptyLog(), bought: [{ item: "Atta", amount: 2, unit: "kg" }] });
    expect(stock).toBe("Bought today: Atta 2 kg.");
  });
  it("says when a step is empty", () => {
    expect(review({ ...emptyLog(), nothingLeft: true })).toEqual(["Nothing left.", "No dishes added.", "Not marked.", "No notes."]);
  });
});

describe("sending a log", () => {
  const log = { ...emptyLog(), leftovers: { Poha: { halves: 1, by: ["p1", "unsure"] } }, made: [{ name: "Poha", amount: 2, for: ["p1"] }], stock: { rice: "Low" as const }, note: "  ok ", tags: ["Complaint"] };
  it("AC-COOK-35 turns the filled-in log into what the database takes", () => {
    expect(logPayload(log)).toEqual({
      leftovers: [{ dish: "Poha", halves: 1, by: ["p1", "unsure"] }],
      made: [{ name: "Poha", amount: 2, for: ["p1"] }],
      stock: [{ item: "rice", level: "Low" }],
      bought: [], note: "ok", tags: ["Complaint"],
    });
  });
  it("AC-COOK-33 reviews with names, never ids", () => {
    const [left, made, stock] = review(log, { p1: "Asha", unsure: "Not sure", rice: "Rice" });
    expect(left).toBe("½ Poha left by Asha and Not sure.");
    expect(made).toBe("2 Poha for Asha.");
    expect(stock).toBe("Rice low. Rice to buy.");
  });
});

describe("AC-CKR-11 what the server's check means for the dishes chosen", () => {
  const results = [
    { dish: "Vegetable upma", profileId: "a", ok: true, reason: null },
    { dish: "Poha with peanuts", profileId: "a", ok: false, reason: "contains peanut, which Asha avoids" },
  ];
  const made = (name: string, who: string[]) => ({ name, amount: 1, for: who });
  it("counts a dish as checked only for people it was cleared or planned for", () => {
    const out = applyChecks([made("Vegetable upma", ["a"]), made("Vegetable upma", ["a", "b"]), made("Besan chilla", ["b"]), made("Aunty special", [])], "Besan chilla", ["b"], results);
    expect(out.map((m) => m.typed)).toEqual([false, true, false, true]);
  });
  it("names what is unsafe only when that person is chosen", () => {
    expect(dishProblems([made("Poha with peanuts", ["b"])], results)).toEqual([]);
    expect(dishProblems([made("Poha with peanuts", ["a"])], results)).toEqual(["Poha with peanuts contains peanut, which Asha avoids."]);
    // nobody chosen: it could be served to anyone in the home
    expect(dishProblems([made("Poha with peanuts", [])], results)).toEqual(["Poha with peanuts contains peanut, which Asha avoids."]);
  });
});
