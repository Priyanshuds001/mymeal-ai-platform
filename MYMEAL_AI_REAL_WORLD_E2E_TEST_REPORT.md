# MyMeal AI: real-world end-to-end test report

> **On the `dev` branch the database updates have new numbers**, because `new-fixes` already used 0107 to 0109. In this file, 0107 to 0109 are now
> 0110 to 0112, and 0111 to 0123 are now 0113 to 0125. The renewal in 0110 (MYAI-005) was left out: `0109_renewals.sql` does that job.

25 December 2026. All three apps ran together against one local database: Admin on port 3101 (production build), Customer on 8181, Cook on 8182. A real Chromium browser clicked through them; each result was compared with the API reply and the database rows.

**People used (all invented):** 1 admin; customer 1 (vegetarian, peanut allergy); customer 2 (non-vegetarian, "prawns, kaju"); cook 1 "Ravi Cook"; cook 2 "Meena Cook"; two homes. Sign-in codes were fixed test codes.

**Preconditions for every case:** migrations 0001 to 0105 on an empty local Supabase, and the state left by the cases before it. **Evidence:** script output, screenshots and database rows from the run. They were kept in a temporary folder and are not part of the project.

## First run, before any fix

31 pass, 4 partial, 5 fail, 3 blocked, 1 not tested.

| ID | Scenario and steps | Role | App | Expected | Actual (screen) | API | Database | Status | Defect |
|---|---|---|---|---|---|---|---|---|---|
| E2E-001 | Sign up with a wrong mobile and a wrong code | Customer | Customer | Both refused | Both refused with a message | Auth refused | No session | PASS |  |
| E2E-002 | Onboarding, 4 steps, vegetarian, peanut allergy | Customer 1 | Customer | Answers checked and saved | Every empty step gave a message; saved | OK | Profile, consent, allergy saved | PASS |  |
| E2E-003 | First plan made and confirmed; still there after a new sign-in | Customer 1 | Customer | A safe week | "No peanut in any dish" | 200 in 626 ms | Plan confirmed | PASS |  |
| E2E-004 | Typed allergies "prawns, kaju" | Customer 2 | Customer, Admin | Both understood, or a clear reason | Blocked safely, but the message was wrong; worked after staff matched kaju | rejected | allergy typed, unconfirmed | PARTIAL | MYAI-016 |
| E2E-005 | Cook application with documents | Cooks 1 and 2 | Cook | Required files enforced | Missing and wrong file types refused | OK | 2 applications, images only | PASS |  |
| E2E-006 | Unapproved cook opens work screens | Cook | Cook | Refused | Not allowed | 403 | - | PASS |  |
| E2E-007 | Admin sign-in: signed out, wrong password, no second factor | Admin | Admin | No access until both steps | As expected | Redirects | - | PASS |  |
| E2E-008 | Review six checks and approve cook 1 | Admin | Admin | Approved | Approved; document opened | OK | approved, audit row | PASS |  |
| E2E-009 | Reject cook 2 with a reason, reopen, approve | Admin | Admin, Cook | Reason shown; can be reopened | As expected | OK | rejected, submitted, approved | PASS |  |
| E2E-010 | Assign cook 1 to home 1; cook accepts | Admin, Cook 1 | All | Customer sees the cook | Shown in all three apps | OK | 3 accepted | PASS |  |
| E2E-011 | Assign cook 2 to home 2; double tap on Accept | Admin, Cook 2 | Admin, Cook | One acceptance per tap target | 1 accepted, 2 still waiting, then all 3 | OK | 3 accepted | PASS |  |
| E2E-012 | Assign when the home has no address | Admin | Admin, Cook | A warning | None; the cook finds out on the day | - | No address row | FAIL | MYAI-019 |
| E2E-013 | Grocery list ticked and sent | Customer 1, Cook 1 | Customer, Cook | Cook sees the 4 items | 4 items | OK | 4 rows | PASS |  |
| E2E-014 | Start cooking before the checks | Cook | Cook | Locked | Locked until allergy note and hygiene done | - | scheduled | PASS |  |
| E2E-015 | Start cooking; seen by customer and admin | All | All | Progress shown | Not shown | - | preparing | FAIL | MYAI-018 |
| E2E-016 | Log an unsafe typed dish for an allergic home | Cook 1 | Cook | Refused | Saved as not checked | 200 | visit_logs row | FAIL | MYAI-001 |
| E2E-017 | Log the planned dish | Cook 2 | Cook | Saved and checked | Saved | 200 | unchecked empty | PASS |  |
| E2E-018 | Submit a log offline, then reconnect | Cook 2 | Cook | Kept on the phone, uploaded once | Uploaded on the next screen | - | 0 rows, then 1 | PASS |  |
| E2E-019 | Close the browser while cooking and come back | Cook 2 | Cook | Resumes | Resumed with "Log this meal" | - | preparing | PASS |  |
| E2E-020 | Serve the meal with a double tap | Cooks 1 and 2 | Cook, Customer | Served once; customer told | As expected | OK | served | PASS |  |
| E2E-021 | Session ended while the cook works | Cook 1 | Cook | Asked to sign in | Wrong reason shown | 401 | log waiting | FAIL | MYAI-017 |
| E2E-022 | Customer marks the meal eaten and rates it | Customer 1 | Customer | Calories counted, rating sent | 479 kcal counted; Rated | OK | saved | PASS |  |
| E2E-023 | Skip a meal and put it back | Customer 1 | Customer | Both saved; cook told | As expected | OK | skipped, scheduled | PASS |  |
| E2E-024 | Ask for other dishes | Customer 1 | Customer | Safe options | 3 vegetarian, peanut-free options | OK | offers saved | PASS |  |
| E2E-025 | Next week's plan | Customer 2 | Customer | A draft for the free week | 1 to 7 January, draft | 200 | validated | PASS |  |
| E2E-026 | Five plan requests at once | Customer 2 | API | One runs | 4 told already_running, 1 exists | 200 | no extra plan | PASS |  |
| E2E-027 | Other people's data, 29 home tables and all person tables | Customer 2, Cooks | Data API | Nothing | Nothing returned | empty or 403 | - | PASS |  |
| E2E-028 | Signed-out visitor reads all 77 tables | None | Data API | Nothing | Nothing returned | 401 or empty | - | PASS |  |
| E2E-029 | Raise own role, approve oneself, fake payment, other home's meal (24 attempts) | Customers, Cooks | Data API | All refused | All refused | 400 or 403 | unchanged | PASS |  |
| E2E-030 | Web API without or with a false token, wrong person, bad data (8 calls) | All | API | Refused | Refused; plan request ignores another home's id | 401, 403, 400, 503 | - | PASS |  |
| E2E-031 | All 73 screens open without errors | All | All | No error | Only the missing-photo request | 200 | - | PARTIAL | MYAI-033 |
| E2E-032 | Layout at 360, 768 and 1366 px | All | All | No sideways scroll | Customer and cook fine; admin overflows at 360 | - | - | PARTIAL | MYAI-023 |
| E2E-033 | Accessibility scan | All | All | No critical problems | Critical problems found | - | - | FAIL | MYAI-024 |
| AI-01 | Normal, vegetarian, vegan, Jain weeks | - | Planner | Full safe weeks | 28 meals each, 0 unsuitable ingredients | - | - | PASS |  |
| AI-02 | Four allergies together | - | Planner | Safe week | 28 meals, 0 unsafe | - | - | PASS |  |
| AI-03 | Vegan with disliked staples | - | Planner | Dislikes respected | Safe, but dislikes ignored | - | - | PARTIAL | MYAI-022 |
| AI-04 | All ten allergens and vegan | - | Planner | Safe or refused | 28 meals, 0 allergens | - | - | PASS |  |
| AI-05 | AI down or not answering | - | Planner | Clear failure, nothing saved | engine_unavailable | - | nothing saved | PASS |  |
| AI-06 | Broken output, unknown ingredient, peanut slipped in | - | Planner | Refused | Refused all three | - | nothing saved | PASS |  |
| AI-07 | Instructions hidden in a dislike | - | Planner | Ignored | Ignored by the standard planner | - | - | PASS |  |
| AI-08 | Insufficient or expired ingredients | - | - | - | The product has no quantities or expiry dates | - | - | NOT TESTED |  |
| AI-09 | The real AI model | - | API | - | Needs the owner's key and permission | - | - | BLOCKED |  |
| EXT-01 | Live SMS, Google sign-in, payments, email sending | - | - | - | Need live accounts | - | - | BLOCKED |  |
| EXT-02 | Real phone builds (Android, iOS) | - | - | - | Tested in the browser build only | - | - | BLOCKED |  |

## After the fixes

| ID | Scenario and steps | Role | App | Expected | Actual (screen) | API | Database | Status | Defect |
|---|---|---|---|---|---|---|---|---|---|
| R-01 | New customer: wrong code, empty steps, full onboarding | Customer 3 | Customer | Refused, explained, saved | Refused; messages; saved | OK | Profile and allergies saved | PASS |  |
| R-02 | Plan made and confirmed; dislikes paneer | Customer 3 | Customer | Safe; no paneer | No peanut or tree nut; no paneer on the two days checked | 771 ms | confirmed | PASS | MYAI-022 |
| R-03 | New cook applies, waits, is approved, gets an account | Cook 3, Admin | Cook, Admin | Refused until approved | Not allowed while waiting; works after | 403, then OK | approved | PASS |  |
| R-04 | Assign to a home with no address, then with one | Admin | Admin | Warning, then none | As expected | OK | assigned | PASS | MYAI-019 |
| R-05 | Cook accepts three meals | Cook 3 | Cook, Customer | One message | One message | OK | accepted | PASS | MYAI-030 |
| R-06 | Start cooking | Cook 3 | All three | Locked until checks are done; then shown everywhere | Being cooked in Customer and Admin | OK | preparing | PASS | MYAI-018 |
| R-07 | Type an unsafe dish, signed in and signed out | Cook 3 | Cook | Blocked | Blocked both times, with the reason | OK / 401 | Nothing saved | PASS | MYAI-001, 017 |
| R-08 | Log, mark stock, serve with a double tap | Cook 3 | Cook | Saved once, stock saved | Saved once; Rice was not saved | OK | served once; tomato low | PARTIAL | MYAI-036, fixed after; SQL test passes |
| R-09 | Pantry shows the cook's stock | Customer 3 | Customer | Tomato low | Tomato low, can be added to groceries | OK | - | PASS |  |
| R-10 | Confirm the meal was eaten | Customer 3 | Customer | Counts update | 479 kcal confirmed | OK | - | PASS |  |
| R-11 | Swap tomorrow's lunch | Customer 3, Cook 3 | Customer, Cook | The cook sees the new dish | "The family changed this meal", new dish | OK | Recipe and portion changed | PASS |  |
| R-12 | Make a week again and confirm with a double tap | Customer 2 | Customer | One confirmed week | One | OK | 1 confirmed row | PASS |  |
| R-13 | Stop a cook, turn them off, assign another | Admin, Cook 1, Cook 3, Customer 3 | All three | Home flagged and told; new cook accepted | As expected; turned-off cook gets Not allowed | 403 | needs_replacement, then accepted | PASS | MYAI-008 |
| R-14 | Meal left open from tomorrow | Admin | Admin | Listed and can be assigned | First run: hidden. After the fix: listed from 26 Dec and assigned | OK | requested | PASS | MYAI-037 |
| R-15 | Reject an approved cook | Admin, Cook 2 | Admin, Cook | Loses access at once | Not allowed on 3 screens | 403 | rejected | PASS | MYAI-002 |
| R-16 | Unknown allergy word during a confirmed week | Customer 3, Admin, Cook 1 | All three | Meals held; clear message; staff match; customer told | All of that; the next plan names sesame as avoided | 403 for the cook while held | Flagged, then cleared | PASS | MYAI-016 |
| R-17 | Pause and resume | Customer 1 | Customer | Paused, then active | As expected | OK | paused_from set, then empty | PASS | MYAI-006 |
| R-18 | Renew | Customer 1 | Customer | Payment opens | "Payments are not set up yet" | 503 | - | BLOCKED | No payment account |
| R-19 | Two sign-ups at the same moment | - | Database | One home | - | - | 1 home | PASS | MYAI-015 |
| R-20 | 34 access attempts | All roles | API | Refused | - | 31 refused; 3 were allowed because cook 1 now serves that home or the plan went to the caller's own home. Repeated with a home cook 1 does not serve: refused | No plan added to home 1 | PASS |  |
| R-21 | 73 screens at 360, 768 and 1366 px, plus axe | All | All three | No sideways scroll, no faults | 0 and 0 | - | - | PASS | MYAI-023, 024 |

## Not possible here

- Customers cannot enter stock, amounts or expiry dates: the product does not offer it. The pantry shows the cook's stock check.
- Live SMS, Google sign-in, payments, email, the live AI model and phone builds need accounts or devices this test did not have.
