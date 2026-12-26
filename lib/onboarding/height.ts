import { isoFromTyped } from "./dates";
import { ageOf } from "./member";

const MIN_CM = 50;
const MAX_CM = 250;

/** AC-ONB-42: many people in India know their height in feet and inches, and the plan needs centimetres. */
export function feetAndInches(cm: number): string {
  const inches = Math.round(cm / 2.54);
  return `${Math.floor(inches / 12)} ft ${inches % 12} in`;
}

/** The dropdown's rows: every height the form accepts, as "180 cm = 5 ft 11 in". */
export const HEIGHTS: { cm: number; label: string }[] = Array.from({ length: MAX_CM - MIN_CM + 1 }, (_, i) => ({ cm: MIN_CM + i, label: `${MIN_CM + i} cm = ${feetAndInches(MIN_CM + i)}` }));

/** The height the list opens at: the saved one, else a usual one for the person's age. It is never saved unless it is tapped. */
export function openAtCm(height: string | undefined, ageYears: string | undefined, birthDate: string | undefined, today: string): number {
  const cm = Math.round(Number(height?.trim() || NaN));
  if (cm >= MIN_CM && cm <= MAX_CM) return cm;
  const age = ageOf({ birthDate: birthDate?.trim() ? isoFromTyped(birthDate) : undefined, ageYears: ageYears?.trim() ? Number(ageYears) : undefined }, today);
  return age !== null && age < 13 ? 75 + 6 * age : 165;
}
