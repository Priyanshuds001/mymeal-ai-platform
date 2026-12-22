/** Example data copied from the design boards. It is not anyone's real visit; every screen that uses it says so. */
export const INGREDIENTS: [string, string][] = [
  ["Paneer", "300 g"], ["Onion", "120 g"], ["Tomato", "150 g"], ["Green chilli", "2"], ["Whole wheat atta", "360 g"], ["Cooking oil", "2 tsp"],
];

export const CHECKS: { key: string; title: string; note?: string; warning?: boolean }[] = [
  { key: "hands", title: "Wash hands for 20 seconds", note: "With soap and clean water" },
  { key: "apron", title: "Clean apron and hair covered" },
  { key: "surfaces", title: "Clean surfaces and utensils", note: "Before and after each dish" },
  { key: "separate", title: "Use separate utensils", note: "This household has a severe peanut allergy", warning: true },
  { key: "labels", title: "Check labels on packaged items", note: "Spice mixes, oil, flour" },
];

export const METHOD = ["Heat 2 tsp oil, cook onion until soft.", "Add tomato and chilli, cook 5 minutes.", "Crumble in paneer, cook 4 minutes."];
