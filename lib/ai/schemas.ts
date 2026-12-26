import { z } from "zod";

/**
 * Engine output is untrusted. These schemas reject anything malformed (they never repair it), drop
 * fields we do not use (so nutrition an engine states is discarded, SAF-04), and refuse text that
 * names a diagnosis or a treatment (SAF-07).
 *
 * Known limit: the language check is a word list. It stops obvious phrasing, not every way of saying it.
 */
const MEDICAL_CLAIM = /\b(cures?|cured|curing|diagnos\w*|prescrib\w*|prescription|treatment for|treats? (?:your|the|a)|heals?|therapy for)\b/i;

const text = z
  .string()
  .min(1)
  .refine((s) => !MEDICAL_CLAIM.test(s), "names a diagnosis or a treatment");

const line = z.object({ ingredientId: z.string().min(1), grams: z.number().positive().finite() });

const meal = z.object({
  day: z.number().int().min(0).max(27),
  slot: z.enum(["breakfast", "lunch", "dinner", "snack"]),
  personIds: z.array(z.string().min(1)).min(1),
  name: text,
  method: text,
  oilLevel: z.enum(["low", "regular"]),
  spice: z.enum(["mild", "medium", "hot"]),
  prepMinutes: z.number().int().positive(),
  packed: z.boolean().optional().default(false),
  /** A water-only meal is never planned, so at least one ingredient is required (SAF-13). */
  lines: z.array(line).min(1),
  /** Who wrote this dish, when one plan holds dishes from two engines. Set by our code, never by a model. */
  engineVersion: z.string().min(1).optional(),
  promptVersion: z.string().min(1).optional(),
});

const planOutput = z.object({
  engineVersion: z.string().min(1),
  promptVersion: z.string().min(1),
  meals: z.array(meal),
  notes: z.array(text).optional().default([]),
});

const recipeOutput = z.object({
  engineVersion: z.string().min(1),
  promptVersion: z.string().min(1),
  name: text,
  servings: z.number().positive(),
  method: text,
  oilLevel: z.enum(["low", "regular"]),
  spice: z.enum(["mild", "medium", "hot"]),
  prepMinutes: z.number().int().positive(),
  lines: z.array(line).min(1),
});

const substitutionOutput = z.object({
  engineVersion: z.string().min(1),
  promptVersion: z.string().min(1),
  ingredientId: z.string().min(1).nullable(),
  reason: text,
});

export type EngineMeal = z.infer<typeof meal>;
export type EnginePlan = z.infer<typeof planOutput>;
export type EngineRecipe = z.infer<typeof recipeOutput>;
export type EngineSubstitution = z.infer<typeof substitutionOutput>;

function describe(error: z.ZodError): string {
  return error.issues.map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`).join("; ");
}

export function parsePlanOutput(raw: unknown): { ok: true; plan: EnginePlan } | { ok: false; error: string } {
  const r = planOutput.safeParse(raw);
  return r.success ? { ok: true, plan: r.data } : { ok: false, error: describe(r.error) };
}

export function parseRecipeOutput(raw: unknown): { ok: true; recipe: EngineRecipe } | { ok: false; error: string } {
  const r = recipeOutput.safeParse(raw);
  return r.success ? { ok: true, recipe: r.data } : { ok: false, error: describe(r.error) };
}

export function parseSubstitutionOutput(raw: unknown): { ok: true; substitution: EngineSubstitution } | { ok: false; error: string } {
  const r = substitutionOutput.safeParse(raw);
  return r.success ? { ok: true, substitution: r.data } : { ok: false, error: describe(r.error) };
}
