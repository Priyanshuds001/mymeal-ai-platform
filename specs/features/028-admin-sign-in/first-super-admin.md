# The first super admin (AC-ASI-13)

Run once by the project owner in the Supabase SQL editor. No web page does this.

1. In Supabase, Authentication, Users: add a user with your email address (or use your existing account).
2. In the SQL editor, with your address in place of `you@example.com`:

```sql
update mymeal.users set role = 'admin', admin_role = 'super_admin'
where id = (select id from auth.users where lower(email) = lower('you@example.com'));
```

3. Open `/admin/sign-in`, ask for a link, and set up your authenticator app. Invite everyone else from "Admin team and roles".
4. Only then apply migration `0085_staff_need_the_code.sql`, which makes the database require the code.

## Lost authenticator

A super admin resets it from "Admin team and roles". If the only super admin loses theirs, remove the factor in Supabase
(Authentication, Users, the account, MFA factors) and sign in again.

## Settings to set in Supabase

- Authentication, URL configuration: add `https://<your address>/admin/sign-in/confirm` (and `http://localhost:3001/admin/sign-in/confirm`
  while building) to the allowed redirect addresses.
- Authentication, Providers, Email: set the email link expiry to 900 seconds (AC-ASI-04).
- An SMTP sender. The built-in one sends only to project members and only a few messages an hour.

On the web host, set `SITE_URL` to the public address.
