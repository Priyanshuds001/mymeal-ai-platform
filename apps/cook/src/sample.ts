/** The hygiene checklist as the board lists it. It is ticked on the phone and not sent (the checklist is P2). */
export const CHECKS: { key: string; title: string; note?: string; warning?: boolean }[] = [
  { key: "hands", title: "Wash hands for 20 seconds", note: "With soap and clean water" },
  { key: "apron", title: "Clean apron and hair covered" },
  { key: "surfaces", title: "Clean surfaces and utensils", note: "Before and after each dish" },
  { key: "separate", title: "Use separate utensils", warning: true },
  { key: "labels", title: "Check labels on packaged items", note: "Spice mixes, oil, flour" },
];
