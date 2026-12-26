# Switching on sign-in: text message codes and Google

What only the owner can do, and how to check it. Never paste a key, secret or code into chat; they go only into Supabase, Twilio and Google.

Checked on live on 26 Dec 2026 (read-only): phone sign-in is on and set to Twilio; Google is off; one account has signed in with a phone
number. Whether that was a real text or a Supabase test number is not known.

Order matters: release the website first, then new versions of both phone apps. The new cook app needs the new website.

## 1. Text message codes

**In Twilio**

1. Upgrade the account if it is still a trial. A trial account only texts numbers you have verified yourself.
2. In the SMS geographic permissions, allow **India only**. This is the main protection against people running up your SMS bill.
3. India's rules (TRAI DLT) need your business, sender name and message text registered on a mobile operator's DLT portal. Ask Twilio
   support what your account needs for sign-in codes to Indian numbers. The message in Supabase must match the registered text.
4. Set a spending alert.

**In Supabase, under Authentication**

1. Providers, Phone: enabled, with the Twilio details saved.
2. Code length **6**. Code expiry **600 seconds** (10 minutes).
3. Keep "Confirm phone" on. If it is off, no code is asked for.
4. Test phone numbers: remove them all before real customers. Anyone who knows one can sign in without a text.
5. Rate Limits: check the number of texts an hour for the whole project. The default is low (30 in Supabase's documentation).
   Raise it before inviting many customers.
6. Leave CAPTCHA off. The apps do not send one, so switching it on would stop phone sign-in.

## 2. Google

**In Google Cloud**

1. Make a project, then fill in the consent screen: app name MyMeal AI, support email, your website and privacy page. Choose "External".
2. Create an OAuth client of type **Web application**. The apps sign in through the browser, so no Android or iPhone client is needed.
3. Authorised redirect address: `https://tjxggzqawexpbqcnafqp.supabase.co/auth/v1/callback`
4. Publish the consent screen. While it is in "Testing", only the test users you list can sign in.

**In Supabase, under Authentication**

1. Providers, Google: paste the client ID and secret, then enable it.
2. URL Configuration, Redirect URLs: add `mymeal://auth-callback`. Without it Google sign-in ends on the website, not in the app.

The Google button appears in the customer app by itself once this is on. The cook app has no Google sign-in: cooks apply with a phone number.

## 3. Checks on a real phone

Use your own numbers and accounts, on builds made after this change.

| Try | It should |
|---|---|
| Customer app, new number, Send code | A text arrives; the code signs you in and sign-up starts |
| The same number again, after signing out | Opens the same home, not a new one |
| Resend after the countdown | A new text arrives and the new code works |
| A wrong code | "That code is wrong or expired" |
| Five wrong codes | "Too many wrong codes", for 15 minutes |
| A code older than 10 minutes | Refused |
| Airtel, Jio and Vi numbers | A text arrives on each |
| Cook app, an approved cook's number | Opens Today |
| Cook app, a new number | Opens the application |
| Cook's number in the customer app | "This number is registered for a different app" |
| Continue with Google, on Android and iPhone | Signs in and returns to the app |
| Continue with Google, then close the page | Back on the sign-in screen, no error |
| Close the app fully and open it again | Still signed in |

If no text arrives, look at Twilio's message log first, then Supabase's Auth logs.

A phone number and a Google account are separate sign-ins. Someone who joins with a number and later uses Google gets a second, empty
account, so tell customers to keep using the way they joined with.
