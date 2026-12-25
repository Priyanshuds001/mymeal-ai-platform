import { fastCovers } from "../domain/safety";
/** The people of one home as the safety check needs them, from database rows. Server only: these are health details. */
import { listedMedicines } from "../domain/medicines";
import { CONFIG } from "../domain/targets";
import { allergiesInText } from "../onboarding/allergens";
import { ageFromBirthDate } from "../onboarding/member";
import type { Diet, FastingType } from "../domain/types";
import type { Eater } from "./dish-check";

export type ProfileRow = { id: string; name: string; diet: Diet | null; conditions: string[] | null; unmapped_conditions: string[] | null; medicines?: string[] | null; dislikes?: string[] | null; pregnant: boolean; breastfeeding: boolean; birth_date: string | null; age_years: number | null };
export type AllergyRow = { profile_id: string; allergen: string; confirmed: boolean };
export type FastRow = { profile_id: string; kind: string; on_date: string | null; weekday: number | null; fasting_type: FastingType; status: string; ends_at_night?: boolean };
export type PreferenceRow = { profile_id: string; dislikes: string[] | null };
export type ConsentRow = { profile_id: string; action: string; seq: number | string };

export function eatersFrom(day: string, profiles: ProfileRow[], allergies: AllergyRow[], fasts: FastRow[], consent: ConsentRow[], slot = "", preferences: PreferenceRow[] = []): Eater[] {
  const weekday = (new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7; // Monday is 0, as in the database
  return profiles.map((p) => {
    const mine = allergies.filter((a) => a.profile_id === p.id);
    // the household's dislikes are saved under the account holder (AC-SF-03)
    const homeDislikes = preferences.filter((x) => x.profile_id === p.id).flatMap((x) => x.dislikes ?? []);
    const written = allergiesInText([...new Set([...(p.unmapped_conditions ?? []), ...(p.dislikes ?? []), ...homeDislikes])]);
    const latest = consent.filter((c) => c.profile_id === p.id).sort((a, b) => Number(b.seq) - Number(a.seq))[0];
    const fast = fasts.find((f) => f.profile_id === p.id && f.status === "active" && fastCovers({ atNight: f.ends_at_night }, slot) && (f.on_date === day || (f.kind === "weekday" && f.weekday === weekday)));
    const age = p.birth_date ? ageFromBirthDate(p.birth_date, day) : p.age_years;
    return {
      id: p.id,
      name: p.name,
      diet: p.diet,
      allergies: [...mine.filter((a) => a.confirmed).map((a) => a.allergen), ...written.allergens],
      unmappedAllergies: [...mine.filter((a) => !a.confirmed).map((a) => a.allergen), ...written.unknown],
      fastingToday: fast?.fasting_type,
      // a home with a child needs a dietitian (AC-GATE-02), and an age that is not known may be a child's
      needsReview: age === null || age < CONFIG.adultAge || !!(p.conditions?.length || p.unmapped_conditions?.length || listedMedicines(p.medicines).length || p.pregnant || p.breastfeeding) || (!!latest && latest.action !== "given"),
    };
  });
}
