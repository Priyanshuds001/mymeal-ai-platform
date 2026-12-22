import type { Ingredient, Person } from "./types";

export const basePerson: Person = {
  id: "p1",
  name: "Asha",
  sex: "female",
  ageYears: 30,
  heightCm: 165,
  weightKg: 65,
  targetWeightKg: 60,
  goal: "lose",
  paceKgPerWeek: 0.25,
  activity: "light",
  diet: "vegetarian",
  allergies: [],
  unmappedAllergies: [],
  conditions: [],
  unmappedConditions: [],
  medicines: [],
  pregnant: false,
  breastfeeding: false,
};

const ing = (id: string, over: Partial<Ingredient>): Ingredient => ({
  id,
  name: id,
  kcalPer100g: 100,
  proteinPer100g: 5,
  carbsPer100g: 15,
  fatPer100g: 2,
  fibrePer100g: 2,
  allergens: [],
  groups: [],
  upvasAllowed: false,
  ...over,
});

export const ingredientDb: Record<string, Ingredient> = {
  sabudana: ing("sabudana", { kcalPer100g: 350, proteinPer100g: 0.2, carbsPer100g: 86, fatPer100g: 0.2, upvasAllowed: true }),
  peanut: ing("peanut", { kcalPer100g: 567, proteinPer100g: 26, carbsPer100g: 16, fatPer100g: 49, allergens: ["peanut"], upvasAllowed: true }),
  potato: ing("potato", { kcalPer100g: 77, groups: ["root_vegetable"], upvasAllowed: true }),
  rock_salt: ing("rock_salt", { kcalPer100g: 0, proteinPer100g: 0, carbsPer100g: 0, fatPer100g: 0, fibrePer100g: 0, upvasAllowed: true }),
  wheat_flour: ing("wheat_flour", { kcalPer100g: 340, allergens: ["gluten"], groups: ["grain"] }),
  chicken: ing("chicken", { kcalPer100g: 165, proteinPer100g: 31, carbsPer100g: 0, groups: ["meat"] }),
  egg: ing("egg", { kcalPer100g: 143, proteinPer100g: 13, groups: ["egg"], allergens: ["egg"] }),
  onion: ing("onion", { kcalPer100g: 40, groups: ["onion_garlic"] }),
  milk: ing("milk", { kcalPer100g: 60, proteinPer100g: 3.2, allergens: ["milk"], upvasAllowed: true }),
  // packaged item with no allergen declaration (SAF-02)
  masala_mix: ing("masala_mix", { allergens: null }),
};
