/** Rating a meal and the cook (spec 009, AC-EAT-09, 11, 12). Pure checks; `rate_meal` in the database repeats them. */
export const QUANTITIES = ["too_little", "just_right", "too_much"] as const;
export const COOK_TAGS = ["on_time", "clean_kitchen", "followed_recipe"] as const;
export const MAX_COMMENT = 500;

export type Quantity = (typeof QUANTITIES)[number];
export type CookTag = (typeof COOK_TAGS)[number];

export interface Rating {
  taste: number;
  quantity: Quantity;
  tags: CookTag[];
  comment: string;
  /** The customer's stars for the cook, 1 to 5, or null when not given (AC-GAP-04). */
  cookStars: number | null;
}

export type RatingCheck = { ok: true; rating: Rating } | { ok: false; error: string };

export function validateRating(input: { taste: unknown; quantity: unknown; tags: unknown; comment: unknown; cookStars?: unknown }): RatingCheck {
  const { taste, quantity, tags, comment } = input;
  if (typeof taste !== "number" || !Number.isInteger(taste) || taste < 1 || taste > 5) return { ok: false, error: "Choose 1 to 5 stars for taste" };
  if (typeof quantity !== "string" || !(QUANTITIES as readonly string[]).includes(quantity)) return { ok: false, error: "Say whether the quantity was right" };
  if (!Array.isArray(tags) || tags.some((t) => typeof t !== "string" || !(COOK_TAGS as readonly string[]).includes(t))) return { ok: false, error: "Choose from the tags shown" };
  const cookStars = input.cookStars ?? null;
  if (cookStars !== null && (typeof cookStars !== "number" || !Number.isInteger(cookStars) || cookStars < 1 || cookStars > 5)) return { ok: false, error: "Choose 1 to 5 stars for your cook" };
  const text = typeof comment === "string" ? comment.trim() : "";
  if (text.length > MAX_COMMENT) return { ok: false, error: `Keep your comment under ${MAX_COMMENT} characters` };
  return { ok: true, rating: { taste, quantity: quantity as Quantity, tags: [...new Set(tags as CookTag[])], comment: text, cookStars: cookStars as number | null } };
}

/** The allergens on the household lists plus the words of a reaction (AC-EAT-11). A first version; the admin team can extend it. */
const WORDS = [
  "peanut", "peanuts", "shellfish", "dairy", "gluten", "soy", "sesame", "nuts",
  "reaction", "rash", "vomit", "vomited", "vomiting", "ill", "allergy", "allergic", "swelling", "hives",
];
const PATTERN = new RegExp(`\\b(${WORDS.join("|")})\\b`, "i");

/** Whole words only, so "brilliant" and "skillful" are not read as "ill". */
export const mentionsAllergy = (comment: string): boolean => PATTERN.test(comment);
