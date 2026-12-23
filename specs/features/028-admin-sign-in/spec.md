# 028 Admin sign-in for real use

**Status: approved** ("Approve spec 028"), with the authenticator code and the proposed screens. Built; AC-ASI-08 takes effect when migration 0085 is applied (see first-super-admin.md). Today the only sign-in for staff is the development one (AC-PLN-42), which does not exist in
production and lands on the customer plan page. This builds AC-AUTH-23 and adds the two-step check spec 003 left open.

## Who
`super_admin`, `operations`, `support`, `ai_quality` and `dietitian`.

## Acceptance criteria

| Id | Criterion |
| --- | --- |
| AC-ASI-01 | `/admin/sign-in` offers a one-time link to an email address. It works in production. |
| AC-ASI-15 | A staff member may instead sign in with email and password (owner's decision 2026-12-23, while developing and testing). The authenticator code is still required. A wrong password and an account that is not staff get the same reply, and tries are limited. |
| AC-ASI-02 | The reply is the same for a staff address, an invited address and any other address. |
| AC-ASI-03 | A link is sent only to an active staff account or an unexpired invite. It never creates any other account. |
| AC-ASI-04 | A link works once and expires after 15 minutes. A used or expired link offers a new one. |
| AC-ASI-05 | Requests are limited to 5 per address and 20 per network in an hour, without changing the reply. |
| AC-ASI-06 | An invited person's first sign-in creates the account with the invited role (AC-AUTH-22). |
| AC-ASI-07 | Every staff member sets up an authenticator app at first sign-in and enters its code at each sign-in. |
| AC-ASI-08 | The database refuses staff access to a session that has not passed the code, not only the pages. |
| AC-ASI-09 | A super admin can reset another staff member's authenticator. It is audit-logged. Nobody can reset their own. |
| AC-ASI-10 | A staff session ends 12 hours after its last use (AC-AUTH-29). "Sign out" is on every admin page. |
| AC-ASI-11 | After sign-in staff go to their admin home. A signed-out visit to an admin page goes to `/admin/sign-in`. |
| AC-ASI-12 | A deactivated staff member gets no link, and an open session is refused (AC-AUTH-27). |
| AC-ASI-13 | The first super admin is made by a documented one-time step run by the project owner, never from a web page. |
| AC-ASI-14 | The development sign-in stays unavailable in production. |

## Not included
Google sign-in (AC-AUTH-23 allows it; needs OAuth client IDs). Recovery codes.

## Screens
The design file has no admin sign-in board. Proposed, for your approval: one centred card in the admin style, with three states
(enter email, "check your email", enter code) and the authenticator set-up with its QR code.

## Needed from you
1. ~~Approve the screens above~~ (approved).
2. An email sending service (SMTP) set in Supabase. The built-in one is for testing and is heavily rate-limited.
3. The hosted address, set as the Site URL and allowed redirect in Supabase.
4. The email address for the first super admin, entered by you.
5. ~~Yes or no to requiring the authenticator code~~ (yes).

## Tests
Database: AC-ASI-03, 06, 08, 09, 12. Unit: AC-ASI-02, 04, 05, 11, 14. By hand on the hosted site: AC-ASI-01, 07, 10.
