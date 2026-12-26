/** The picks on the food-and-health screen, in screen order. */
export const ALLERGEN_PICKS = ["Peanuts", "Shellfish", "Dairy", "Gluten", "Soy", "Tree nuts", "Sesame"] as const;

const TAGS: Record<string, string> = {
  peanut: "peanut", peanuts: "peanut", groundnut: "peanut", groundnuts: "peanut",
  dairy: "milk", milk: "milk",
  gluten: "gluten", wheat: "gluten",
  soy: "soy", soya: "soy", soybean: "soy", soybeans: "soy",
  "tree nut": "tree_nut", "tree nuts": "tree_nut", cashew: "tree_nut", cashews: "tree_nut", almond: "tree_nut", almonds: "tree_nut",
  walnut: "tree_nut", walnuts: "tree_nut", pistachio: "tree_nut", pistachios: "tree_nut",
  sesame: "sesame", til: "sesame",
  shellfish: "shellfish", prawn: "shellfish", prawns: "shellfish", shrimp: "shellfish", crab: "shellfish",
  egg: "egg", eggs: "egg",
  fish: "fish",
  mustard: "mustard",
  // common Hindi and Marathi kitchen words (MYAI-016)
  moongphali: "peanut", mungfali: "peanut", moongfali: "peanut", singdana: "peanut", shengdana: "peanut",
  kaju: "tree_nut", badam: "tree_nut", akhrot: "tree_nut", pista: "tree_nut",
  doodh: "milk", dudh: "milk", dahi: "milk", paneer: "milk",
  gehun: "gluten", maida: "gluten",
  anda: "egg", ande: "egg",
  machli: "fish", machhi: "fish",
  jhinga: "shellfish", kolambi: "shellfish",
  sarson: "mustard",
};

/** Every tag a picked or typed allergy can map to; anything else is not a tag the safety rules know. */
export const KNOWN_ALLERGENS: ReadonlySet<string> = new Set(Object.values(TAGS));

// how people spell allergy, allergic and allergies: alergy, allegic, elergy, alargic (MYAI-060)
const MISSPELT = /^(al+[ea]r+g|al+eg|el+[ea]rg)(y|ies|ie|ic|i|ys|en|ens)$/;
const SPEAKS_OF_ALLERGY = /allerg|intoleran|c?oeliac|celiac|anaphyla|gluten[ -]sensitiv|reaction|\b(al+[ea]r+g|al+eg|el+[ea]rg)(y|ies|ie|ic|i|ys|en|ens)\b|[एअॲऍ]लर्ज/i;
// These word lists are copied into mymeal.written_allergies (migration 0133) for the cook; allergens.test.ts fails if they differ.
// things people are allergic to that are not food
const NOT_FOOD = new Set("dust pollen mite mites pet pets cat cats dog dogs animal animals insect insects bee bees latex nickel penicillin sulfa drug drugs medicine medicines seasonal skin".split(" "));
// words that go with those and name no food; any other word beside them may be a food ("skin allergy from brinjal")
const AROUND_NOT_FOOD = new Set("hair fur dander sting stings bite bites hay fever rhinitis asthma eczema dermatitis rash rashes hives itching itchy winter summer spring monsoon season seasons weather cream creams soap soaps detergent perfume smoke medication medications antibiotic antibiotics tablet tablets injection injections house in on during only when due gets get causes cause".split(" "));
const EXTRA: Record<string, string> = { coeliac: "gluten", celiac: "gluten", lactose: "milk" };
const FILLER = new Set("and or to of a an the my i is am has have also with from severe severely mild allergy allergies allergic intolerance intolerant disease free food foods sensitivity sensitive anaphylaxis bad reaction reactions".split(" "));
// a sentence that starts like this may be a denial ("no known allergies") or not ("no peanuts, severe allergy")
const STARTS_WITH_NO = /^\s*(no|nil|none)\b/i;
const DENIAL = new Set("no nil none not known any other except but than apart please anything at all history that know so far intolerances".split(" "));

export const ALLERGY_WORD_LISTS = { foods: { ...TAGS, ...EXTRA }, filler: FILLER, denial: DENIAL, notFood: NOT_FOOD, aroundNotFood: AROUND_NOT_FOOD };

/**
 * An allergy written somewhere else, as a condition or a dislike (AC-SF-03). `unknown` holds a text that speaks of an allergy
 * to something we cannot name, which blocks every dish like any other unmatched allergy (SAF-12).
 */
export function allergiesInText(texts: string[]): { allergens: string[]; unknown: string[] } {
  const allergens = new Set<string>();
  const unknown: string[] = [];
  for (const text of texts) {
    if (!SPEAKS_OF_ALLERGY.test(text)) continue;
    const negated = STARTS_WITH_NO.test(text);
    let rest = ` ${text.toLowerCase().replace(/[^a-z]+/g, " ").split(" ").map((w) => (MISSPELT.test(w) ? "allergy" : w)).join(" ")} `;
    const notFood = rest.split(" ").some((w) => NOT_FOOD.has(w));
    let named = false;
    // longest first, so "tree nuts" is read before anything inside it
    for (const [word, tag] of Object.entries({ ...TAGS, ...EXTRA }).sort((a, b) => b[0].length - a[0].length)) {
      if (!rest.includes(` ${word} `)) continue;
      allergens.add(tag);
      named = true;
      rest = rest.split(` ${word} `).join(" ");
    }
    const left = rest.split(" ").filter((w) => w && !FILLER.has(w) && !(negated && DENIAL.has(w)) && !(notFood && (NOT_FOOD.has(w) || AROUND_NOT_FOOD.has(w))));
    // only a sentence that names nothing else is a denial or a dust allergy: any food left in it still counts
    if ((negated || notFood) && !named && !left.length) continue;
    if (!named || left.length) unknown.push(text);
  }
  return { allergens: [...allergens], unknown };
}

export type AllergyClass ={ typed: false; allergen: string } | { typed: true; text: string };

/**
 * Maps what the customer picked or typed to an allergen tag the safety rules know.
 * Anything else stays as typed text so an admin can map it (SAF-12); it is never dropped.
 */
export function classifyAllergy(input: string): AllergyClass | null {
  if (typeof input !== "string") return null;
  const text = input.trim();
  if (text === "") return null;
  const key = text.toLowerCase().replace(/\s+/g, " ");
  // own keys only: "constructor" or "__proto__" must stay typed text, never reach an inherited member
  return Object.hasOwn(TAGS, key) ? { typed: false, allergen: TAGS[key] } : { typed: true, text };
}

/**
 * Allergies a person wrote as a condition or a dislike and did not also pick, for the screens that list allergies.
 * `homeDislikes` is the household's list, which belongs to the account holder.
 */
export function writtenAllergies(m: { allergies?: { allergen: string }[]; typedConditions?: string[]; dislikes?: string[] }, homeDislikes: string[] = []): { allergens: string[]; unknown: string[] } {
  const { allergens, unknown } = allergiesInText([...new Set([...(m.typedConditions ?? []), ...(m.dislikes ?? []), ...homeDislikes])]);
  const picked = new Set((m.allergies ?? []).map((a) => a.allergen));
  return { allergens: allergens.filter((a) => !picked.has(a)), unknown };
}
