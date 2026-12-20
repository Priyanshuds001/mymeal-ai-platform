# 003 Auth and roles
Status: Draft (needs your review before tests and code)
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
- Cook sign-in name: default is a unique name an admin sets (typed on the sign-in screen). The design says "pick your name"; a
  public list of cook names would reveal who works for you, so I type it instead. Say if you want a list.
- Lockout: 5 wrong PINs then 15 minutes, 3 lockouts in a day then admin reset. A 4-digit PIN has only 10,000 values, so these limits are
  the real protection. Tell me if you want them stricter.
- Admin two-step verification: not included. Staff can read health data, so I recommend adding it before launch.
- Session lengths in AC-AUTH-29 are my defaults.
- Roles that you still have to confirm: the permission table above.
