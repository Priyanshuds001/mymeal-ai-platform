import type { ChangeRecord, ConsentRecord, HouseholdAnswers } from "./types";

/**
 * What the onboarding rules need from storage. The Supabase version comes in part 2;
 * tests use `MemoryOnboardingPort`. Consent and change records are append-only: there is no update or delete.
 */
export interface OnboardingPort {
  load(householdId: string): Promise<HouseholdAnswers | null>;
  /** `health` is true when the save carries anything beyond names and relations. */
  save(h: HouseholdAnswers, opts: { health: boolean }): Promise<void>;
  appendConsent(r: ConsentRecord): Promise<void>;
  /** Oldest first. */
  consentRecords(householdId: string, memberId: string): Promise<ConsentRecord[]>;
  appendChange(c: ChangeRecord): Promise<void>;
}
