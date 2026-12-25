# 012 Native apps (Expo)
Status: Approved (two apps, Expo managed workflow, Admin stays on the web; every default under "Decisions I made" stands)
Covers: the Customer and Cook front ends as native iOS and Android apps. Builds on 002 to 006 (database, auth, onboarding, plan review),
008 (cook app rules) and 007 (admin stays on the web). No new product rules: every rule, screen and acceptance criterion in those specs still holds.

## Why this spec exists
You asked for a native app. The SRS (3.2) and `01-architecture.md` describe one Next.js web codebase with a front end per role. The Customer and Cook
screens built so far are web screens. This spec moves those two front ends to Expo (React Native) and keeps the backend, database and rules.
The Admin console stays a web app, because it is used on a desktop by staff.

## What stays and what changes
| Part | Now | After this spec |
|---|---|---|
| Database, RLS, migrations 0001 to 0018 | Supabase | Unchanged |
| Pure rules (`lib/domain`, `lib/onboarding`, `lib/plan-review`, `lib/cook`) | TypeScript, no I/O | Unchanged, shared by web and native |
| Supabase adapters (read as the signed-in user) | Server-side in Next.js | Run in the app with the user's own session; RLS and the security-definer functions are the guard |
| Plan generation, swap offers, anything using the service-role key | Server actions | Next.js route handlers (`/api/...`) that the app calls with the user's token. The service-role key never ships in an app |
| Customer and Cook screens | Next.js pages | Expo Router screens |
| Admin screens | Next.js | Unchanged (web) |

## Shape
- `apps/customer` and `apps/cook`: two Expo apps (Expo Router, TypeScript), so each has its own store listing, icon and name. One repo; one shared package.
- `packages/core`: the pure rules and ports moved out of `lib/` (or re-exported from it) so the web app and both native apps import the same code.
  Moving files must not change a test: the full Vitest suite passes before and after.
- `packages/supabase`: the Supabase client factory for native (session kept in the phone's secure storage) and the adapters that run with the user's token.
- `apps/web` (the current Next.js app): Admin console plus the `/api` routes that need the service-role key.
- Screens follow `specs/reference/design-screens.md` at 375 px, then scale up for tablets.

## Acceptance criteria

### A. Foundation and sign-in
- AC-NAT-01 The shared rules package has no React, no Next.js and no Supabase import (a test searches its source). Every existing Vitest test still passes after the move.
- AC-NAT-02 A customer signs in with a mobile number and a code, or with Google (FR-CUS-01, spec 003). The session is kept in secure storage (Keychain or Keystore), never in plain storage, and survives closing the app.
- AC-NAT-03 A cook signs in with name and a 4-digit PIN (FR-COOK-29, spec 003). The wrong-PIN lockout from 003 applies unchanged.
- AC-NAT-04 No file under `apps/` contains the service-role key, and the app bundle has no environment variable with that key (a test searches the apps and their config). Only the publishable key and project URL are in the app.
- AC-NAT-05 A signed-out person sees only the sign-in screen. After signing out, the stored session is removed and Back does not return to a signed-in screen.
- AC-NAT-06 A customer app session cannot open cook screens, and a cook session cannot open customer screens (the 003 role rules, tested from the app's route guard and again by the database).

### B. Customer app
- AC-NAT-07 Onboarding, Household, Plan, Today, Meal and Pause screens show the same content and follow the same rules as 004 and 006. A shared-rules test proves each screen's data comes from the existing builders (`buildHouseholdView`, `buildPlanView` and the others), not from new copies of the logic.
- AC-NAT-08 Make my plan calls the server route. A missing or expired session returns a plain "sign in again" message and loses nothing the customer typed.
- AC-NAT-09 The 6 pm India-time cut-off, consent rules, stale-version refusal ("changed somewhere else") and health-change consent behave exactly as in the web version (the existing adapter tests run against the native adapters).
- AC-NAT-10 Every screen works at 375 px and with the largest system text size, with a screen-reader label on every button and field (carries over 004's and 006's accessibility criteria).

### C. Cook app
- AC-NAT-11 The cook app implements spec 008 unchanged in rules. Its meal log is saved on the phone first and uploaded when the network returns, with no duplicates (008 AC-COOK-09 and the outbox).
- AC-NAT-12 The offline queue survives closing the app and restarting the phone. A log the server refuses (a switched-off cook, or a safety re-check failure) is kept visible with the plain reason, never silently dropped.
- AC-NAT-13 The Hindi, Marathi and English strings from 008 are used; the language is chosen on first launch and can be changed in settings.

### D. Notifications and release
- AC-NAT-14 A push token is stored only after the person allows notifications, and removed when they sign out. A message never contains a health detail, allergy or condition (title and body are written from a fixed list of safe sentences).
- AC-NAT-15 Both apps build for iOS and Android with EAS Build from a clean checkout, and start on a real device or emulator to the sign-in screen.
- AC-NAT-16 Deleting the account from the app removes the session and any stored data on the phone (the server-side export and delete rules come with the later privacy spec).

## Build order (each is a vertical slice: tests first, then build, then trace in `TRACE.md`)
1. **012-A** Move the shared rules into `packages/core`, create the Expo app skeleton and the Supabase native client, sign-in (AC-NAT-01 to 06). Done when the Customer app signs in on your phone.
2. **012-B** Customer screens, in the order sign-in, household, onboarding, plan, today, meal, pause (AC-NAT-07 to 10), with the `/api` route for plan generation.
3. **012-C** Cook app (AC-NAT-11 to 13), after 008's rules and database are built.
4. **012-D** Push notifications and store builds (AC-NAT-14 to 16).

## Decisions I made (change any you disagree with)
- **Two apps, not one.** Customers and cooks are different people with different store listings and permissions. If you want one app with a role switch, say so.
- **Expo Router with TypeScript**, using the managed workflow, so no Xcode or Android Studio is needed to start; you test with the Expo Go app on your phone.
- **Web stays for Admin only.** The native Customer app has replaced the customer web pages, so they were removed (25 December 2026), with their development sign-in page.
- **No service-role key on a phone, ever.** Anything that needs it goes through a route on the server.

## Needs from you
1. **An Expo account** (free) for builds. You create it; do not paste its password into chat.
2. **To publish:** an Apple Developer account (about 99 USD a year) and a Google Play developer account (about 25 USD once). Not needed to test on your own phone.
3. **Google sign-in for native** needs OAuth client IDs for iOS and Android from Google Cloud (same as the web Google item in 003).
4. **SMS provider and TRAI DLT registration** for the mobile code (already open from 003).
5. **A phone** (iPhone or Android) with the Expo Go app, for the first real test.

## Out of scope
- The Admin console as a native app (it stays on the web).
- Payments, subscriptions (spec 010) and the family link page (spec 011).
- Over-the-air update policy and store listing text.
- The server-side privacy export and delete (later privacy spec).
