import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { sampleIngredients } from "./sample-ingredients";

describe("sample ingredients", () => {
  it("AC-AI-28 has exactly the ids of the SQL seed", () => {
    const sql = readFileSync(join(process.cwd(), "db/migrations/0003_seed_ingredients.sql"), "utf8");
    const ids = [...sql.matchAll(/^\s*\('([a-z_]+)', '/gm)].map((m) => m[1]).sort();
    expect(ids.length).toBeGreaterThan(50);
    expect(Object.keys(sampleIngredients).sort()).toEqual(ids);
  });

  it("matches the SQL values for calories, protein and allergens", () => {
    const sql = readFileSync(join(process.cwd(), "db/migrations/0003_seed_ingredients.sql"), "utf8");
    const row = sql.match(/\('paneer', '[^']*', ([\d.]+), ([\d.]+), [\d.]+, [\d.]+, [\d.]+, '\{([a-z_,]*)\}'/)!;
    expect(sampleIngredients.paneer.kcalPer100g).toBe(Number(row[1]));
    expect(sampleIngredients.paneer.proteinPer100g).toBe(Number(row[2]));
    expect(sampleIngredients.paneer.allergens).toEqual(row[3].split(","));
  });
});
