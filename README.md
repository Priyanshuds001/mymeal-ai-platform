# MyMeal AI platform

AI plans safe meals; an admin sends a home cook. Built specs-first from the MyMeal AI SRS.

- Specs: `specs/` (start at `specs/README.md`, roadmap in `specs/roadmap.md`)
- Stack: Next.js + TypeScript + Tailwind, Postgres (Supabase) with RLS, Vitest, AI engine behind a versioned interface
- Next launch: `db/LAUNCH-0096-0107.md` (database updates first, then the website and apps)
- Safety core: `lib/domain` (targets, verified nutrition, allergen/diet/fasting rule engine, dietitian gate)

```bash
npm install
npm test        # Vitest
npm run typecheck
npm run dev
```
