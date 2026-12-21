# Architecture and stack

| Concern | Choice | Why |
|---|---|---|
| Web app | Next.js (App Router) + TypeScript + Tailwind | Admin console and the server routes that need the service-role key. Changed by spec 012: the SRS 3.2 "one web codebase" no longer covers Customer and Cook |
| Native apps | Expo (React Native) + Expo Router + TypeScript: `apps/customer`, `apps/cook` | Spec 012 (approved at your request): Customer and Cook are native iOS and Android apps over the same Supabase backend and shared rules package |
| Database | Postgres (Supabase) with row-level security | SRS NFR-02: roles enforced in the database |
| Domain rules | Pure TypeScript in `lib/domain` | SAF-04/06.1: rules run in backend code, not the model; unit-testable with no I/O |
| AI engine | `lib/ai` interface with versioned, schema-validated calls; managed LLM behind it | NFR-04, FR-AI-10 |
| Tests | Vitest (domain, unit), Playwright later (flows) | ECC tdd-workflow: RED, GREEN, refactor |
| Payments | Indian gateway, references only | NFR-09 |

## Rules every feature follows
1. Read the spec first; change the spec in the same commit as behaviour.
2. Model output is untrusted until `validateMeal` passes. Nutrition totals come from ingredients, never from AI text.
3. Unknown allergen data blocks use. Nothing is assumed safe.
4. Health data reads are audit-logged. Audit and validation logs are append-only.
5. Every nutrition figure carries `source: verified | estimated`.
6. The apps never call a model directly.
