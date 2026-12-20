import type { PlanRequest, Person } from "./types";

export interface RecipeRequest {
  dishName: string;
  servings: number;
}

export interface SubstitutionRequest {
  ingredientId: string;
  eaters: Person[];
}

/**
 * The replaceable AI engine (SRS 3.1). Every method returns `unknown` on purpose: the caller must
 * parse it with the schemas in `schemas.ts` and must never trust it. `calculate_targets` is not here:
 * targets are formulas in `lib/domain/targets.ts`, not model output.
 */
export interface AiEngine {
  readonly engineVersion: string;
  readonly promptVersion: string;
  generatePlan(req: PlanRequest): Promise<unknown>;
  generateRecipe(req: RecipeRequest): Promise<unknown>;
  suggestSubstitution(req: SubstitutionRequest): Promise<unknown>;
}
