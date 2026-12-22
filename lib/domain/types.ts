/** `other` and `undisclosed` are planned with the average of the two calorie formulas (AC-GAP-03). */
export type Sex = "female" | "male" | "other" | "undisclosed";
export type Goal = "lose" | "maintain" | "gain";
export type Activity = "sedentary" | "light" | "moderate" | "active" | "very_active";
export type Diet = "vegetarian" | "vegan" | "jain" | "eggetarian" | "non_vegetarian";
export type Severity = "mild" | "moderate" | "severe";
export type FastingType = "upvas_food" | "fruits_milk";

export interface Person {
  id: string;
  name: string;
  sex: Sex;
  ageYears: number;
  heightCm: number;
  weightKg: number;
  targetWeightKg: number;
  goal: Goal;
  /** kg per week; ignored when goal is maintain */
  paceKgPerWeek: number;
  activity: Activity;
  diet: Diet;
  allergies: { allergen: string; severity: Severity }[];
  /** Typed allergies the system could not map to an allergen tag (SAF-12) */
  unmappedAllergies: string[];
  conditions: string[];
  unmappedConditions: string[];
  /** As typed; any listed one needs a dietitian (spec 019) */
  medicines: string[];
  pregnant: boolean;
  breastfeeding: boolean;
  /** set when this person is fasting on the day being planned */
  fastingToday?: FastingType;
}

export interface Ingredient {
  id: string;
  name: string;
  kcalPer100g: number;
  proteinPer100g: number;
  carbsPer100g: number;
  fatPer100g: number;
  fibrePer100g: number;
  /** null means "no declaration": never assumed safe (SAF-02) */
  allergens: string[] | null;
  /** food groups it breaks for a diet, e.g. meat, egg, root_vegetable */
  groups: string[];
  upvasAllowed: boolean;
  /** true for fruit; allowed on a fruits-and-milk fast */
  fruit?: boolean;
}

export interface RecipeLine {
  ingredientId: string;
  grams: number;
}

export type Provenance = "verified" | "estimated";

export interface Nutrition {
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  fibreG: number;
  source: Provenance;
}
