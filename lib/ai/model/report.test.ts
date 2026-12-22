// Spec 020 AC-MOD-16: the model plans made-up households. It calls Groq and costs money, so it is skipped unless asked for:
//   RUN_MODEL_REPORT=all npx vitest run lib/ai/model/report        (or a household name in place of "all")
// No real customer data is used, nothing is written to the database and the key is never printed.
import { readFileSync } from "node:fs";
import { describe, it } from "vitest";
import { sampleIngredients } from "../../domain/sample-ingredients";
import { household, member, START } from "../fixtures";
import { generatePlan } from "../generate-plan";
import { memoryPorts } from "../test-helpers";
import { RuleBasedEngine } from "../rule-based/engine";
import type { HouseholdDraft } from "../types";
import { ModelEngine, type ModelUsage } from "./engine";
import { groqClient } from "./groq";

const HOUSEHOLDS: Record<string, HouseholdDraft> = {
  allergies: household({ members: [member({ allergies: [{ allergen: "peanut", severity: "severe" }, { allergen: "dairy", severity: "severe" }] })] }),
  diabetes: household({ members: [member({ sex: "male", ageYears: 52, conditions: ["diabetes"] })] }),
  fasting: household({ members: [member()], fasting: [{ memberId: "asha", day: 2, type: "upvas_food" }] }),
  jain: household({ members: [member({ diet: "jain" })] }),
  vegan: household({ members: [member({ diet: "vegan" })] }),
  child: household({ members: [member(), member({ id: "kid", name: "Kid", isAccountHolder: false, ageYears: 9, heightCm: 132, weightKg: 29, goal: "maintain" })] }),
};

// USD per million tokens, from Groq's page on 2026-12-22
const COST = { input: 0.33, output: 0.71 };

const key = () => readFileSync(".env.local", "utf8").split(/\r?\n/).find((l) => l.startsWith("GROQ_API_KEY="))?.slice(13).trim() ?? "";
const want = process.env.RUN_MODEL_REPORT;

describe.skipIf(!want)("model report on made-up households", () => {
  const names = want === "all" ? Object.keys(HOUSEHOLDS) : [String(want)];
  it.each(names)("%s", async (name) => {
    const usage: ModelUsage[] = [];
    const errors: string[] = [];
    const client = groqClient(key(), {
      fetch: async (url, init) => {
        const res = await fetch(url, init);
        if (!res.ok) {
          const body = await res.clone().json().catch(() => ({}));
          errors.push(`${res.status} ${String(body.error?.message ?? "").replace(/org_\w+/g, "org").slice(0, 220)}`);
        }
        return res;
      },
    });
    const engine = new ModelEngine({
      client, fallback: new RuleBasedEngine(), ingredients: sampleIngredients, cuisines: HOUSEHOLDS[name].cuisines,
      consented: () => true, takeCall: async () => true, record: async (u) => void usage.push(u),
    });
    const ports = memoryPorts();
    const blocked: string[] = [];
    ports.log.record = async (e) => void blocked.push(e.rule);
    const started = Date.now();
    const r = await generatePlan(HOUSEHOLDS[name], engine, ports, { ingredients: sampleIngredients, startDate: START, days: Number(process.env.REPORT_DAYS ?? 7) });
    const sum = (f: (u: ModelUsage) => number) => usage.reduce((s, u) => s + f(u), 0);
    const plan = "plan" in r ? r.plan : null;
    console.log(JSON.stringify({
      household: name, days: Number(process.env.REPORT_DAYS ?? 7), dishes: plan?.meals.map((m) => `${m.slot}: ${m.name}`).slice(0, 8), result: r.status, plannedBy: [...new Set(plan?.meals.map((m) => m.engineVersion) ?? [])], meals: plan?.meals.length ?? 0,
      calls: usage.map((u) => u.outcome), blocked: blocked.reduce<Record<string, number>>((a, rule) => ({ ...a, [rule]: (a[rule] ?? 0) + 1 }), {}),
      seconds: Math.round((Date.now() - started) / 1000), inputTokens: sum((u) => u.inputTokens), outputTokens: sum((u) => u.outputTokens),
      usd: Number(((sum((u) => u.inputTokens) * COST.input + sum((u) => u.outputTokens) * COST.output) / 1e6).toFixed(4)),
      errors, reviewNotes: engine.reviewNotes,
    }));
  }, 600_000);
});
