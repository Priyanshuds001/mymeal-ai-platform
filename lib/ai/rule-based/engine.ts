import { sampleIngredients } from "../../domain/sample-ingredients";
import { validateMeal } from "../../domain/safety";
import { poorChoice, proteinFamilies } from "../../domain/suits";
import type { Ingredient } from "../../domain/types";
import type { AiEngine, RecipeRequest, SubstitutionRequest } from "../engine";
import type { PlanRequest } from "../types";
import { namesOf, says } from "../model/grounding";
import { DISHES, servedTo, type Dish } from "./dishes";

/** Ingredients that can stand in for another, nearest first. The first one that is safe for everyone is offered. */
const SUBSTITUTES: Record<string, string[]> = {
  wheat_flour: ["jowar_flour", "bajra_flour", "ragi_flour", "rice_white"],
  semolina: ["poha", "oats", "rice_white"],
  oats: ["poha", "ragi_flour", "rice_white"],
  paneer: ["tofu", "soy_chunks"],
  chicken: ["paneer", "tofu", "soy_chunks", "egg"],
  egg: ["paneer", "tofu", "besan"],
  toor_dal: ["moong_dal", "masoor_dal", "chana_dal"],
  moong_dal: ["toor_dal", "masoor_dal", "chana_dal"],
  masoor_dal: ["moong_dal", "toor_dal", "chana_dal"],
  chana_dal: ["moong_dal", "toor_dal", "masoor_dal"],
  peanut: ["almond", "cashew", "coconut"],
  sunflower_oil: ["groundnut_oil"],
  groundnut_oil: ["sunflower_oil"],
  milk: ["curd", "buttermilk"],
};

/** How many of the richest unused dishes the rotation chooses from. */
const PROTEIN_CHOICE = 2;
/** A dish smaller than this cannot fill its meal even at the largest portion, so it is not preferred. */
const FULL_DISH_KCAL: Record<string, number> = { breakfast: 250, lunch: 300, dinner: 300, snack: 150 };
/** This much fruit in a dish makes it a fruit snack. */
const FRUIT_GRAMS = 50;

/** The items that pass, or all of them when none does: a preference never leaves a meal without a dish. */
const prefer = <T,>(items: T[], ok: (x: T) => boolean): T[] => {
  const kept = items.filter(ok);
  return kept.length > 0 ? kept : items;
};

export interface RuleBasedOptions {
  /** Changes which dish is picked first. The same seed always gives the same plan. */
  seed?: number;
  ingredients?: Record<string, Ingredient>;
  dishes?: Dish[];
}

/**
 * The deterministic engine: no model, no randomness. It is the test double, the offline fallback and the
 * first real engine. It filters dishes through the safety core, but the plan generator never relies on that.
 */
export class RuleBasedEngine implements AiEngine {
  readonly engineVersion = "rule-based-1.0.0";
  readonly promptVersion = "rules-1";
  private readonly seed: number;
  private readonly db: Record<string, Ingredient>;
  private readonly dishes: Dish[];

  constructor(opts: RuleBasedOptions = {}) {
    this.seed = opts.seed ?? 0;
    this.db = opts.ingredients ?? sampleIngredients;
    this.dishes = opts.dishes ?? DISHES;
  }

  private proteinDensity(d: Dish): number {
    let protein = 0;
    let kcal = 0;
    for (const l of d.lines) {
      protein += (this.db[l.ingredientId].proteinPer100g * l.grams) / 100;
      kcal += (this.db[l.ingredientId].kcalPer100g * l.grams) / 100;
    }
    return kcal > 0 ? protein / kcal : 0;
  }

  /** Whether the dish or something in it is one of the disliked foods. "Curd / dahi" counts under either name. */
  private disliked(d: Dish, dislikes: string[]): boolean {
    const words = dislikes.flatMap((x) => x.toLowerCase().split(/[^\p{L} ]+/u)).map((x) => x.trim().replace(/(?<=\w{3})s$/, "")).filter((x) => x.length > 2);
    const text = [d.name, ...d.lines.flatMap((l) => namesOf(this.db[l.ingredientId]))].join(" | ");
    return words.some((w) => says(text, w));
  }

  private kcal(d: Dish): number {
    return d.lines.reduce((sum, l) => sum + (this.db[l.ingredientId].kcalPer100g * l.grams) / 100, 0);
  }

  /**
   * AC-AI-16: the week rotates among the dishes richest in protein, so that protein targets are approached. Anyone with a condition or a
   * medicine is left on the plain rotation: how much protein suits them is the dietitian's decision.
   */
  private rotate(candidates: Dish[], s: PlanRequest["slots"][number]): Dish {
    const medical = s.eaters.some((e) => e.conditions.length || e.unmappedConditions.length || e.medicines.length);
    const full = prefer(candidates, (d) => this.kcal(d) >= FULL_DISH_KCAL[s.slot]);
    const from = medical ? full : [...full].sort((a, b) => this.proteinDensity(b) - this.proteinDensity(a)).slice(0, PROTEIN_CHOICE);
    return from[(this.seed + s.day * 2) % from.length];
  }

  async generatePlan(req: PlanRequest): Promise<unknown> {
    const usedBy = new Map<string, Set<string>>();
    const meals: unknown[] = [];
    // by person and day: the rich protein foods already served
    const served = new Map<string, Set<string>>();

    for (const s of req.slots) {
      const eatenToday = new Set([...proteinFamilies(s.sameDayIngredients ?? []), ...s.eaters.flatMap((e) => [...(served.get(`${e.id}:${s.day}`) ?? [])])]);
      const avoid = new Set(s.avoidDishNames);
      const anyFasting = s.eaters.some((e) => e.fastingToday);
      const pool = this.dishes.filter(
        (d) =>
          d.slot === s.slot &&
          (!s.packed || d.packable) &&
          !avoid.has(d.name) &&
          servedTo(d, s.eaters) &&
          validateMeal({ lines: d.lines, eaters: s.eaters, ingredients: this.db }).ok,
      );
      const unused = pool.filter((d) => s.eaters.every((e) => !usedBy.get(e.id)?.has(d.name)));
      // A fasting day has few allowed dishes, so a repeat is allowed there once the unused ones run out.
      const possible = unused.length > 0 ? unused : anyFasting ? pool : [];
      if (possible.length === 0) continue;
      // a dish nobody dislikes when there is one; otherwise the meal is still planned
      const liked = prefer(possible, (d) => !this.disliked(d, s.dislikes ?? []));
      // AC-AI-31 to 33: then one that suits everyone's health, then a protein food not yet eaten that day, then fruit on every other day
      const suited = prefer(liked, (d) => s.eaters.every((e) => poorChoice(e, d.lines, this.db).length === 0));
      const varied = prefer(suited, (d) => !proteinFamilies(d.lines.map((l) => l.ingredientId)).some((f) => eatenToday.has(f)));
      const candidates = s.slot === "snack" && s.day % 2 === 1 && !s.preferHighProtein ? prefer(varied, (d) => d.lines.some((l) => this.db[l.ingredientId].fruit && l.grams >= FRUIT_GRAMS)) : varied;

      const pick = s.preferHighProtein
        ? [...candidates].sort((a, b) => this.proteinDensity(b) - this.proteinDensity(a))[0]
        : this.rotate(candidates, s);

      for (const e of s.eaters) {
        usedBy.set(e.id, (usedBy.get(e.id) ?? new Set()).add(pick.name));
        const today = served.get(`${e.id}:${s.day}`) ?? new Set<string>();
        proteinFamilies(pick.lines.map((l) => l.ingredientId)).forEach((f) => today.add(f));
        served.set(`${e.id}:${s.day}`, today);
      }
      meals.push({
        day: s.day,
        slot: s.slot,
        personIds: s.eaters.map((e) => e.id),
        name: pick.name,
        method: pick.method,
        oilLevel: pick.oilLevel,
        spice: pick.spice,
        prepMinutes: pick.prepMinutes,
        packed: s.packed,
        lines: pick.lines.map((l) => ({ ...l })),
      });
    }

    return { engineVersion: this.engineVersion, promptVersion: this.promptVersion, meals, notes: [] };
  }

  async generateRecipe(req: RecipeRequest): Promise<unknown> {
    const dish = this.dishes.find((d) => d.name === req.dishName);
    if (!dish) throw new Error(`Unknown dish: ${req.dishName}`);
    return {
      engineVersion: this.engineVersion,
      promptVersion: this.promptVersion,
      name: dish.name,
      servings: req.servings,
      method: dish.method,
      oilLevel: dish.oilLevel,
      spice: dish.spice,
      prepMinutes: dish.prepMinutes,
      lines: dish.lines.map((l) => ({ ...l, grams: l.grams * req.servings })),
    };
  }

  async suggestSubstitution(req: SubstitutionRequest): Promise<unknown> {
    const safe = (SUBSTITUTES[req.ingredientId] ?? []).find(
      (id) => this.db[id] && validateMeal({ lines: [{ ingredientId: id, grams: 50 }], eaters: req.eaters, ingredients: this.db }).ok,
    );
    return {
      engineVersion: this.engineVersion,
      promptVersion: this.promptVersion,
      ingredientId: safe ?? null,
      reason: safe ? `${this.db[safe].name} suits everyone eating this meal.` : "No safe substitute is known for everyone eating this meal.",
    };
  }
}
