import { describe, expect, it, vi } from "vitest";
import { handleFamily, type FamilyDeps } from "./api";
import { createLimiter } from "./rate-limit";
import { familyHome, familyWords, menuViews, reportMeals, REPORT_CATEGORIES, type FamilyInfo, type FamilyMeal } from "./view";

describe("rate limiter", () => {
  it("allows up to the limit inside a window, then refuses, then frees", () => {
    let t = 0;
    const l = createLimiter(() => t);
    expect([l.allow("k", 2, 1000), l.allow("k", 2, 1000), l.allow("k", 2, 1000)]).toEqual([true, true, false]);
    t = 1001;
    expect(l.allow("k", 2, 1000)).toBe(true);
  });
  it("counts each key on its own", () => {
    const l = createLimiter(() => 0);
    expect(l.allow("a", 1, 1000)).toBe(true);
    expect(l.allow("b", 1, 1000)).toBe(true);
    expect(l.allow("a", 1, 1000)).toBe(false);
  });
  it("does not grow without bound: old keys are dropped", () => {
    let t = 0;
    const l = createLimiter(() => t, 3);
    for (let i = 0; i < 10; i++) l.allow(`k${i}`, 1, 1000);
    expect(l.size()).toBeLessThanOrEqual(3);
    t = 5000;
  });
});

const TOKEN = "a".repeat(64);
const MEAL = "11111111-1111-4111-8111-111111111111";
const okRpc = (data: unknown = null) => vi.fn(async () => ({ data, error: null as { code?: string } | null }));
const deps = (rpc = okRpc(), over: Partial<FamilyDeps> = {}): FamilyDeps => ({ rpc, limiter: createLimiter(() => 0), ...over });
const call = (d: FamilyDeps, body: unknown, ip = "1.2.3.4") => handleFamily(d, { ip, body });

describe("AC-FAM-02 a link that does not work looks the same whatever the reason", () => {
  it("answers a wrong, malformed or missing token with the same 404 and calls no database function for a malformed one", async () => {
    const rpc = vi.fn(async () => ({ data: null, error: { code: "P0002" } }));
    const wrong = await call(deps(rpc), { action: "meals", token: TOKEN });
    const short = await call(deps(rpc), { action: "meals", token: "abc" });
    const none = await call(deps(rpc), { action: "meals" });
    expect([wrong, short, none].map((r) => [r.status, r.body])).toEqual([[404, { status: "link_not_working" }], [404, { status: "link_not_working" }], [404, { status: "link_not_working" }]]);
    expect(rpc).toHaveBeenCalledTimes(1);
  });
  it("rejects a body that is not an object or has an unknown action", async () => {
    expect((await call(deps(), null)).status).toBe(400);
    expect((await call(deps(), { action: "delete", token: TOKEN })).status).toBe(400);
  });
  it("limits requests per address and per link, answering 429", async () => {
    const d = deps(okRpc([]));
    let last = 200;
    for (let i = 0; i < 70; i++) last = (await call(d, { action: "meals", token: TOKEN }, "9.9.9.9")).status;
    expect(last).toBe(429);
    const other = await call(d, { action: "meals", token: "b".repeat(64) }, "9.9.9.9");
    expect(other.status).toBe(429); // same address
    const elsewhere = await call(deps(okRpc([]), { limiter: d.limiter }), { action: "meals", token: "b".repeat(64) }, "8.8.8.8");
    expect(elsewhere.status).toBe(200);
  });
});

describe("AC-FAM-03 the meals reply holds only the allow-listed fields", () => {
  it("drops anything else the database function might return", async () => {
    const rows = [{ meal_id: MEAL, slot_date: "2026-12-22", slot: "lunch", dish: "Paneer bhurji", status_word: "Upcoming", cook_first: "Sunita", options: null, chosen: null, allergies: ["milk"], weight_kg: 60, kcal: 500 }];
    const rpc = okRpc(rows);
    const r = await call(deps(rpc), { action: "meals", token: TOKEN });
    expect(rpc).toHaveBeenCalledWith("family_meals", { p_token: TOKEN });
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ status: "ok", meals: [{ mealId: MEAL, date: "2026-12-22", slot: "lunch", dish: "Paneer bhurji", status: "Upcoming", cook: "Sunita", options: null, chosen: null }] });
    expect(JSON.stringify(r.body)).not.toMatch(/allerg|weight|kcal|milk/);
  });
  it("says try_again when the database is down, never the database's words", async () => {
    const r = await call(deps(vi.fn(async () => ({ data: null, error: { code: "XX000" } }))), { action: "meals", token: TOKEN });
    expect(r).toEqual({ status: 503, body: { status: "try_again" } });
  });
});

describe("AC-FAM-04 choosing a menu", () => {
  it("sends only the link, the meal and the option", async () => {
    const rpc = okRpc();
    const r = await call(deps(rpc), { action: "choose", token: TOKEN, mealId: MEAL, option: "Dal palak and jeera rice", household: "other" });
    expect(r.body).toEqual({ status: "ok" });
    expect(rpc).toHaveBeenCalledWith("family_choose", { p_token: TOKEN, p_meal: MEAL, p_option: "Dal palak and jeera rice" });
  });
  it("refuses a bad meal id or option before calling the database", async () => {
    const rpc = okRpc();
    expect((await call(deps(rpc), { action: "choose", token: TOKEN, mealId: "x", option: "A" })).status).toBe(400);
    expect((await call(deps(rpc), { action: "choose", token: TOKEN, mealId: MEAL, option: "" })).status).toBe(400);
    expect((await call(deps(rpc), { action: "choose", token: TOKEN, mealId: MEAL, option: "x".repeat(121) })).status).toBe(400);
    expect(rpc).not.toHaveBeenCalled();
  });
  it("maps the database's answers to plain statuses", async () => {
    const d = (code: string) => deps(vi.fn(async () => ({ data: null, error: { code } })));
    const body = { action: "choose", token: TOKEN, mealId: MEAL, option: "A" };
    expect(await call(d("23514"), body)).toEqual({ status: 409, body: { status: "cook_started" } });
    expect(await call(d("55000"), body)).toEqual({ status: 409, body: { status: "choice_closed" } });
    expect(await call(d("22023"), body)).toEqual({ status: 400, body: { status: "not_offered" } });
    expect((await call(d("P0002"), body)).body).toEqual({ status: "link_not_working" });
  });
});

describe("AC-FAM-06 reporting a problem", () => {
  const body = { action: "report", token: TOKEN, category: "late", meal: "Lunch today", detail: "Lunch came 40 minutes late today" };
  it("sends the category, meal and message to the database and nothing else", async () => {
    const rpc = okRpc();
    const r = await call(deps(rpc), { ...body, health: "diabetic" });
    expect(r.body).toEqual({ status: "ok" });
    expect(rpc).toHaveBeenCalledWith("family_report", { p_token: TOKEN, p_category: "late", p_meal: "Lunch today", p_detail: "Lunch came 40 minutes late today" });
  });
  it("checks the category and message length before calling the database", async () => {
    const rpc = okRpc();
    expect((await call(deps(rpc), { ...body, category: "refund" })).status).toBe(400);
    expect((await call(deps(rpc), { ...body, detail: "too short" })).status).toBe(400);
    expect((await call(deps(rpc), { ...body, detail: "x".repeat(1001) })).status).toBe(400);
    expect((await call(deps(rpc), { ...body, meal: "x".repeat(81) })).status).toBe(400);
    expect(rpc).not.toHaveBeenCalled();
  });
  it("tells the family when there are already several open reports", async () => {
    const r = await call(deps(vi.fn(async () => ({ data: null, error: { code: "23514" } }))), body);
    expect(r).toEqual({ status: 200, body: { status: "too_many_open" } });
  });
  it("allows five reports an hour per link, then 429", async () => {
    const d = deps(okRpc());
    const statuses: number[] = [];
    for (let i = 0; i < 7; i++) statuses.push((await call(d, body, `7.7.7.${i}`)).status);
    expect(statuses).toEqual([200, 200, 200, 200, 200, 429, 429]);
  });
});

describe("AC-FAM-03, 07 the info action: the family name and which abilities are on", () => {
  const deps = (rpc: FamilyDeps["rpc"]): FamilyDeps => ({ rpc, limiter: createLimiter(() => 0) });
  it("returns only the name and the five switches", async () => {
    const rpc = okRpc([{ family_name: "Kulkarni", can_view: true, can_choose: false, can_rate: true, can_report: true, can_message: false, household_id: "secret", owner_id: "secret" }]);
    const r = await handleFamily(deps(rpc), { ip: "1.1.1.1", body: { action: "info", token: TOKEN } });
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ status: "ok", info: { name: "Kulkarni", canView: true, canChoose: false, canRate: true, canReport: true, canMessage: false } });
    expect(rpc).toHaveBeenCalledWith("family_info", { p_token: TOKEN });
  });
  it("gives the same answer as every other bad link, with no database call for a malformed token", async () => {
    const rpc = okRpc();
    const r = await handleFamily(deps(rpc), { ip: "1.1.1.1", body: { action: "info", token: "short" } });
    expect(r).toEqual({ status: 404, body: { status: "link_not_working" } });
    expect(rpc).not.toHaveBeenCalled();
    const gone = vi.fn(async () => ({ data: null, error: { code: "P0002" } }));
    expect((await handleFamily(deps(gone), { ip: "1.1.1.1", body: { action: "info", token: TOKEN } })).status).toBe(404);
  });
  it("treats an empty answer as a link that is not working", async () => {
    const r = await handleFamily(deps(okRpc([])), { ip: "1.1.1.1", body: { action: "info", token: TOKEN } });
    expect(r.status).toBe(404);
  });
});

describe("AC-FAM-03, 04, 06, 07 the family page's view", () => {
  const info: FamilyInfo = { name: "Kulkarni", canView: true, canChoose: true, canRate: true, canReport: true, canMessage: true };
  const today = "2026-12-17";
  const meal = (o: Partial<FamilyMeal>): FamilyMeal => ({ mealId: "m", date: today, slot: "lunch", dish: "Paneer bhurji", status: "Served", cook: "Sunita", options: null, chosen: null, ...o });
  const meals: FamilyMeal[] = [
    meal({ mealId: "y1", date: "2026-12-16", slot: "dinner", dish: "Khichdi" }),
    meal({ mealId: "b", slot: "breakfast", dish: "Moong chilla" }),
    meal({ mealId: "l", slot: "lunch", dish: "Paneer bhurji" }),
    meal({ mealId: "d", slot: "dinner", dish: null, status: "Upcoming", options: ["Dal palak and jeera rice", "Chana masala and roti"] }),
    meal({ mealId: "t1", date: "2026-12-18", slot: "lunch", dish: "Rajma", status: "Upcoming" }),
  ];
  const v = familyHome(info, meals, today);

  it("shows the date and the family name", () => {
    expect(v.dateLine).toBe("Thursday 17 December");
    expect(v.title).toBe("Kulkarni family");
  });
  it("lists today's meals as slot and cook's first name, dish and status, and offers a choice when options were sent", () => {
    expect(v.today.map((c) => [c.label, c.title, c.status, c.action])).toEqual([
      ["Breakfast · Sunita", "Moong chilla", "Served", null],
      ["Lunch · Sunita", "Paneer bhurji", "Served", null],
      ["Dinner · Sunita", "Choose your dinner", "Choose", "choose"],
    ]);
    expect(v.today[2].note).toBe("2 options from the kitchen");
  });
  it("shows the week from today on, grouped by day, without yesterday", () => {
    expect(v.week.map((d) => d.heading)).toEqual(["Thursday 17 December", "Friday 18 December"]);
    expect(v.week[1].cards[0]).toMatchObject({ title: "Rajma", status: "Upcoming" });
  });
  it("shows what was chosen, and no option list, once the family has chosen", () => {
    const c = familyHome(info, [meal({ mealId: "d", slot: "dinner", dish: null, status: "Upcoming", options: ["A dish", "B dish"], chosen: "B dish" })], today).today[0];
    expect(c).toMatchObject({ title: "B dish", status: "Chosen", action: null, note: "You chose this" });
  });
  it("does not offer a choice for a meal that is served or skipped", () => {
    const c = familyHome(info, [meal({ status: "Skipped", options: ["A dish", "B dish"] })], today).today[0];
    expect(c.action).toBeNull();
    expect(c.status).toBe("Skipped");
  });
  it("says when a meal has no dish yet, and has no cook name when none is assigned", () => {
    const c = familyHome(info, [meal({ dish: null, cook: null, status: "Upcoming" })], today).today[0];
    expect(c.title).toBe("Menu to be confirmed");
    expect(c.label).toBe("Lunch");
  });
  it("hides every ability a staff member switched off", () => {
    const off = familyHome({ ...info, canView: false, canChoose: false, canReport: false, canMessage: false }, meals, today);
    expect(off.tabs).toEqual([]);
    expect(off.today).toEqual([]);
    expect(familyHome({ ...info, canChoose: false }, meals, today).today[2].action).toBeNull();
    expect(familyHome({ ...info, canChoose: false }, meals, today).tabs).toEqual(["meals", "message"]);
    expect(v.tabs).toEqual(["meals", "menu", "message"]);
    // only the report route exists, so the Message tab follows the report switch
    expect(familyHome({ ...info, canReport: false, canMessage: true }, meals, today).tabs).not.toContain("message");
  });
  it("builds the Choose a menu page from meals that have options", () => {
    const m = menuViews(info, meals, today);
    expect(m).toEqual([{ mealId: "d", heading: "Today · Dinner", title: "Choose your dinner", options: ["Dal palak and jeera rice", "Chana masala and roti"], chosen: null, canChange: true }]);
    expect(menuViews({ ...info, canChoose: false }, meals, today)).toEqual([]);
  });
  it("offers the meals already served or due today for 'Which meal?', in the board's words", () => {
    expect(reportMeals(meals, today)).toEqual(["Breakfast today", "Lunch today", "Dinner today", "Dinner yesterday"]);
  });
  it("has the board's four report choices, matching the server's categories", () => {
    expect(REPORT_CATEGORIES).toEqual([{ id: "late", label: "Food was late" }, { id: "quality", label: "Quality" }, { id: "missing", label: "Something missing" }, { id: "other", label: "Other" }]);
  });
  it("says every failure in plain words, and the dead-link sentence exactly as the spec words it", () => {
    expect(familyWords("link_not_working")).toBe("This link is not working. Ask your family for a new one.");
    for (const s of ["slow_down", "try_again", "cook_started", "choice_closed", "not_offered", "too_many_open", "bad_request", "anything_else"]) expect(familyWords(s).length).toBeGreaterThan(10);
    expect(familyWords("anything_else")).toBe(familyWords("try_again"));
  });
});
