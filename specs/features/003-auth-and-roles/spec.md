# 003 Auth and roles
Status: Built (rules, database and server logic). Hardened after ECC security, database, TypeScript and healthcare reviews; see 'Amendments made at build start' and 'Review follow-ups'.
Covers: FR-CUS-01, FR-COOK-12 (sign-in half), FR-COOK-29, FR-ADM-22, FR-ADM-27 (PIN and turn-off half), NFR-02, NFR-03 (sign-in events),
SAF-10 (who may read health data). Builds on 002 (`mymeal.users`, row-level security helpers, `audit_log`).

## What this delivers
Who a person is and which of the three apps they may use. Customers sign in with a mobile number and a code, or with Google.
Cooks sign in with a mobile number and a code, or (once an admin has set it up) with their name and a 4-digit PIN. Admins are invited
by email and given one of four roles. A person who is switched off loses access at once, even with a session still open.
Screens (sign-in pages, team screen) come with the apps that own them (004, 007, 008); this spec builds the rules and the
database and server pieces they call.

## Shape
- `db/migrations/0006_auth.sql`: `users.active`, `users.language`, the `cook_credentials` table, the new-user trigger, `verify_cook_pin`,
  `set_cook_pin`, and `my_role()` / `is_admin()` updated so an inactive user has no role.
- `lib/auth/` (pure TypeScript, no I/O): `phone.ts` (Indian mobile numbers), `pin.ts` (PIN rules), `permissions.ts` (who may do what),
  `app-access.ts` (which role may enter which app), `session.ts` (session lengths).
- `lib/auth/ports.ts`: the `AuthPort` the apps call (request code, verify code, Google, PIN sign-in, sign out) and a fake for tests.
  The Supabase implementation sits behind it, server-side only.
- One Next.js project, three areas: customer (`/`), cook (`/cook`), admin (`/admin`). Each area is guarded on the server before it
  renders. (At build time I read `node_modules/next/dist/docs/` first, because this Next.js version differs from what I know.)

## Acceptance criteria
### Mobile numbers and codes (FR-CUS-01, FR-COOK-12)
- AC-AUTH-01 A mobile number is accepted as `+91` followed by 10 digits starting 6 to 9. Spaces, dashes, a leading `0` or `91` and a pasted `+91` are normalised to `+91XXXXXXXXXX`. Anything else is rejected before any SMS is sent.
- AC-AUTH-02 Asking for a code for a valid number always answers "code sent", whether or not the number has an account, so the answer never reveals who is registered.
- AC-AUTH-03 A code is 6 digits and works once, for 10 minutes. A wrong code, an expired code or a reused code signs nobody in and says "code is wrong or expired".
- AC-AUTH-04 No more than 3 codes can be requested for one number in 10 minutes, and 10 in a day. The fourth request is refused with a wait time; no SMS is sent.
- AC-AUTH-05 After 5 wrong codes for a number, codes for it are refused for 15 minutes.

### Customers (FR-CUS-01)
- AC-AUTH-06 The first successful sign-in with a number or a Google account creates a `mymeal.users` row with role `customer` and the phone or name from the sign-in. A later sign-in reuses it.
- AC-AUTH-07 Sign-in details a client can set about itself (`user_metadata`) never decide the role. Only server-set `app_metadata` can create a cook, dietitian or admin; otherwise the role is `customer`.
- AC-AUTH-08 Google sign-in links to an existing customer only when the Google email is verified; an unverified email creates a separate customer.
- AC-AUTH-09 A customer can read and change only their own `users` row (name, phone), never `role`, `admin_role` or `active` (updates to those columns are refused by the database).

### Cooks: code (FR-COOK-12)
- AC-AUTH-10 A number that signs in from the cook app and has no account becomes a `cook` user with no cook profile. It can reach the apply screens only; jobs stay hidden until the verification status is `approved` (002).
- AC-AUTH-11 A number registered as a customer, dietitian or admin is refused in the cook app with "This number is registered for a different app". Nobody holds two roles.

### Cooks: name and PIN (FR-COOK-29, FR-ADM-27)
- AC-AUTH-12 A PIN is exactly 4 digits. An admin cannot set an obvious PIN: all digits the same, or a straight run up or down (`1234`, `4321`).
- AC-AUTH-13 The PIN is stored only as a salted hash. No function, view or log returns it, and `cook_credentials` is not readable by the `anon` or `authenticated` roles.
- AC-AUTH-14 `set_cook_pin` can be called by the server only (the service role) and by an admin whose role may manage cooks. It writes an audit entry without the PIN.
- AC-AUTH-15 Sign-in with the right sign-in name and PIN succeeds. The name is matched ignoring case and surrounding spaces, and sign-in names are unique.
- AC-AUTH-16 A wrong name and a wrong PIN give the same answer, "Name or PIN is wrong", in the same shape and about the same time. It never says which was wrong.
- AC-AUTH-17 After 5 wrong PINs in a row for one name, that name is locked for 15 minutes, even for the right PIN. A right PIN before then resets the count.
- AC-AUTH-18 After 3 lockouts within 24 hours the name stays locked until an admin resets the PIN, and the lock is audit-logged. The cook sees "Ask the admin team to reset your PIN".
- AC-AUTH-19 A reset PIN takes effect at once, clears the failed count and any lock, and signs out every open session for that cook.
- AC-AUTH-20 A cook with `active = false` cannot sign in by PIN or by code.
- AC-AUTH-21 Language choice (Hindi, English, Marathi) is stored on the user (`users.language`) and can be changed before sign-in; it never changes who is signed in.

### Admin team and roles (FR-ADM-22)
- AC-AUTH-22 Only a `super_admin` can invite staff, change a role or deactivate staff. An invite names an email and one of `super_admin`, `operations`, `support`, `ai_quality`, and expires after 7 days.
- AC-AUTH-23 An invited person signs in by an emailed link or by Google with that same email; there is no admin password. An email that was not invited cannot create an admin.
- AC-AUTH-24 The last active `super_admin` cannot be deactivated or changed to another role.
- AC-AUTH-25 Every invite, role change, deactivation and PIN reset writes an audit entry with the actor, the subject and the time; entries cannot be edited or deleted (002).
- AC-AUTH-26 The permission table below is the one source of truth. `can(user, action)` in TypeScript and the database helpers agree on it for every role and action (a test checks the database against the table).

### Switching a person off and sessions
- AC-AUTH-27 `active = false` on any user makes `my_role()` and `is_admin()` return nothing, so every row-level security policy refuses them, even with a token that is still valid.
- AC-AUTH-28 Turning off a cook keeps their meal logs and assignments (FR-ADM-27); it only stops sign-in.
- AC-AUTH-29 Session lengths: customer 30 days, cook 30 days, admin 12 hours, each refreshed by use. Signing out ends that session only; "sign out everywhere" ends all of them.

### Which app a role may enter (NFR-02)
- AC-AUTH-30 `customer` may enter only the customer area, `cook` only the cook area, `admin` and `dietitian` only the admin area. Entering another area redirects to the person's own with no data shown.
- AC-AUTH-31 A signed-out visitor to any area except its sign-in page is sent to that area's sign-in page. The family page (011) stays public by design and is not covered here.

### Sending the code, and Google in the app (added 26 Dec 2026)
- AC-AUTH-32 "Resend" opens after 60 seconds, because Supabase sends one number at most one text a minute. A text that was not sent says so; it is not called an internet problem.
- AC-AUTH-33 The cook app asks for and checks codes through the same server route, so the limits of AC-AUTH-04 and 05 cover both apps together. It lets in cooks, and customers who come to apply (AC-CKR-13); staff are refused.
- AC-AUTH-34 "Continue with Google" shows in the customer app only while Google is switched on in Supabase. It opens in the phone's browser sheet and returns to `mymeal://auth-callback` with a one-time code (PKCE). Closing Google's page shows no error. An account of another role, or a switched-off one, is signed out again and told why.

## Amendments made at build start
These come from the approved design meeting the existing database, and from an ECC security review (`ecc:security-reviewer`) run on this spec
before any code. None of them weakens an acceptance criterion.
- AC-AUTH-11 is checked after the code is verified, not when it is requested. Otherwise it would contradict AC-AUTH-02 (a request must never reveal who is registered).
- AC-AUTH-03: a code's length, single use and 10-minute life are Supabase settings, not our code. Our service rejects anything that is not 6 digits and gives one answer for every failure. The Supabase side can only be checked live once an SMS provider exists.
- AC-AUTH-08 is a Supabase setting (no automatic linking of accounts by an unverified email). It is a live check, not a unit test.
- AC-AUTH-04, 05: the counters live in Postgres (`mymeal.auth_throttle`, `mymeal.throttle_hit()`), updated atomically, so they hold across serverless instances. They are keyed by the mobile number and, separately, by the caller's IP (against SMS pumping). In-memory counters are used in unit tests only.
- AC-AUTH-09: done with column grants (a customer may update only `full_name`, `phone`, `language`) plus a trigger that refuses any change to `role`, `admin_role` or `active` unless it comes from the service role. A plain "update own row" policy would have let a customer make themselves super admin.
- AC-AUTH-27: `mymeal.is_active()` is added to `my_role()`, `my_admin_role()`, `is_admin()`, `can_review_health()`, `read_health_profile()`, and a RESTRICTIVE policy `active_only` is added to every table in `mymeal`, so policies that use `auth.uid()` directly also refuse an inactive user. The test deactivates one user of each role and checks them.
- AC-AUTH-25: `audit_log` gains `subject_user_id`, `details jsonb` (never a PIN) and `actor_kind` so a service-side action can be recorded.
- AC-AUTH-22, 23: invites live in a new table `mymeal.staff_invites` (email, admin_role, invited_by, expires_at, used_at). An invite is used only when the new account's email is confirmed, and emails are compared in lower case.
- AC-AUTH-24: enforced by a trigger that locks the active super admin rows, so two simultaneous demotions cannot both succeed.
- AC-AUTH-13, 14: `verify_cook_pin`, `set_cook_pin`, `throttle_hit` and the invite functions can be executed by the service role only (explicit revoke from `public`, `anon`, `authenticated`), except where the spec says an admin may call them, and then the function checks the caller itself. `cook_credentials`, `auth_throttle` and `staff_invites` have RLS on and no grants.
- AC-AUTH-16: the PIN check always runs a hash comparison, against a fixed dummy hash when the name is unknown, so a wrong name costs the same as a wrong PIN. A name that is locked answers "locked", which shows the name exists once it has been locked; that is a known limit.
- AC-AUTH-17: attempts made while a name is locked are not counted, so an attacker cannot extend the lock.
- AC-AUTH-19: signing out every session deletes that user's rows in `auth.sessions` and `auth.refresh_tokens`. An access token already issued lives until it expires, but `is_active()` and the PIN reset time cut it off sooner.
- AC-AUTH-30, 31 are routing help, not a security boundary. Data is protected by row-level security. The service-role key is only ever imported by server code.
- Built now: the rules, the database objects and their tests, and the pure TypeScript. Not built now: the Supabase adapters and the route guards, because they need your keys and an SMS provider to be exercised (see "Needs from you").

## Permissions (admin sub-roles)
`Y` allowed, `-` not allowed. Dietitian is a separate role (not an admin sub-role) and has only the health-review row.

| Action | super_admin | operations | support | ai_quality | dietitian |
|---|---|---|---|---|---|
| Invite, change role, deactivate staff | Y | - | - | - | - |
| Assign cooks, schedule, cook directory | Y | Y | - | - | - |
| Verify cooks, add cook, reset PIN, turn cook off | Y | Y | - | - | - |
| Customers list and complaints | Y | Y | Y | - | - |
| Read a health profile (with a reason, audited) | Y | - | - | Y | Y |
| Send WhatsApp to customers | Y | Y | Y | - | - |
| Read payments and payouts | Y | Y | Y | - | - |
| AI configuration (publish, roll back, limits) | Y | - | - | - | - |
| AI monitoring and safety log | Y | - | - | Y | - |

The rows for health and payments match what 002 already enforces (`can_review_health`, `can_read_payments`). The others are new and are my
reading of FR-ADM-22; please correct any row before you approve.

## Out of scope here
- The sign-in screens, the team screen and the cook apply form (004, 007, 008). Here: rules, database and server pieces.
- WhatsApp sending itself (011) and notification SMS beyond the sign-in code.
- Two-step verification for admins (listed as an open question).
- Deleting an account and exporting data (NFR-01 export and delete), which come with the customer data features.

## Needs from you (outside the code)
1. **SMS provider for codes.** Supabase needs one (for example Twilio or MSG91). Sending SMS in India requires the sender and message
   template to be registered under TRAI's DLT rules; that is your business registration, not something I can do. Until then I build
   and test against the fake `AuthPort`, and codes cannot be sent to real phones.
2. **Google sign-in.** A Google Cloud OAuth client (ID and secret) entered in the Supabase dashboard. I never need the secret.
3. **Supabase settings:** add `mymeal` to "Exposed schemas", and put the project URL, publishable key and (server-only) service-role key
   in `.env.local`. Keys go in that file yourself; do not paste them into chat.
4. **New dependencies:** `@supabase/supabase-js` and `@supabase/ssr`.

## Open questions (defaults used)
- PIN sessions: the review suggests a PIN-only session should be shorter than 30 days, because a 4-digit PIN is a weak factor. The default stays at 30 days as approved; say if you want it shortened (for example 7 days).
- A CAPTCHA on the "send code" request, and a per-IP limit, are recommended against SMS fraud. The per-IP limit is built; the CAPTCHA is a screen-level choice for 004 and 008.
- Staff invites: revoke and resend are not specified. Default: a new invite replaces the old one.
- Cook sign-in name: default is a unique name an admin sets (typed on the sign-in screen). The design says "pick your name"; a
  public list of cook names would reveal who works for you, so I type it instead. Say if you want a list.
- Lockout: 5 wrong PINs then 15 minutes, 3 lockouts in a day then admin reset. A 4-digit PIN has only 10,000 values, so these limits are
  the real protection. Tell me if you want them stricter.
- Admin two-step verification: not included. Staff can read health data, so I recommend adding it before launch.
- Session lengths in AC-AUTH-29 are my defaults.
- Roles that you still have to confirm: the permission table above.

## Review follow-ups (ECC reviews run after the build)
Fixed in `0007_auth_hardening.sql` and `lib/auth`:
- Sign-up triggers never block a sign-up (fall back to a customer row, log a warning).
- A locked cook name says "locked" only to someone holding the right PIN, so locking cannot be used to find names.
- Switching someone off also bans them at Supabase sign-in; the server (service role) may do it.
- Code guesses are reserved in the throttle before the provider is asked, so parallel guesses cannot beat the five-try limit; a locked number gets no new codes; a missing caller address shares one limit bucket.
- Smaller: deadlock-free last-super-admin lock, index-friendly session cleanup, once-per-query active check, old throttle rows purged, friendly "name taken" message, odd-input guards in phone and session code.
- A test now fails if any table lacks the `active_only` policy.

Settings you must keep on, and decisions still open:
- **Supabase "Confirm email" must be ON.** A staff invite is accepted for a confirmed email; with confirmation off, anyone could sign up first as an invited address. Google sign-in is safe (Google proves the address).
- **Per-name and per-IP limit on the cook sign-in call** belongs in the server adapter built with 004/008 (the database function alone lets anyone lock a known cook name for 15 minutes; three lockouts in a day need an admin).
- **Gaps in spec 002 policies found by the healthcare review, not fixed here because they change who may do what (your call):**
  1. A household owner or operations can clear `medical_flag` on a plan, or edit meals after a dietitian approved it, which bypasses the dietitian gate. Proposed: only the server writes `medical_flag`; an approval is tied to a plan version and voided when meals change.
  2. Super admin and AI quality can currently insert dietitian reviews; only dietitians should (new action `approve_medical_plan`).
  3. A cook cannot see allergens for the household. Proposed: an allergen-only view for accepted or active assignments; conditions stay hidden.
  4. Staff read some health-related data without an audited reason (`validation_log`, `medical_flag`, review notes). Proposed: an audited bundle read for plans awaiting review.
  5. Deleting a person, a customer-facing "who accessed my data" view and consent records are not built (DPDP). They belong with the customer data features.
  6. Admin two-step verification is still recommended before launch.
