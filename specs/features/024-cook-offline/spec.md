# Spec 024: cook app without a network

Status: **Approved 2026-12-22.** Completes FR-COOK-23 and AC-COOK-09.

## Already built (not part of this spec)
A finished meal log submitted with no connection is kept on the phone, shows "Saved on this phone", uploads once when the
connection returns, and is kept as "not sent" if it can never succeed (spec 016 AC-CKR-09; AC-COOK-34 to 36).

## Missing today
- With no connection the Today, visit and recipe screens cannot be opened after the app is closed.
- "Start" and "Mark as served" fail without a connection.
- There is no offline notice.

## Acceptance criteria
- AC-OFF-01 After a successful load, today's visits and their recipes are kept on the phone and open with no connection,
  also after the app is closed and reopened.
- AC-OFF-02 The copy holds only what the cook already sees (spec 008: no health detail). It is kept in the phone's secure
  storage, is readable only by the signed-in cook, and is deleted on sign-out and when the day ends.
- AC-OFF-03 A saved copy is shown with the time it was read. Once the phone can reach the server, the screen reads again,
  and a visit the cook no longer holds disappears.
- AC-OFF-04 "Start" and "Mark as served" with no connection are queued with the meal log and sent in the order they were
  done. Sending one twice has one effect. A refused one is kept and shown as "not sent".
- AC-OFF-05 The server still applies every rule when a queued action arrives (cook on duty, meal not on hold, payment).
  A meal put on hold while the phone was offline is refused on arrival, and the cook is told to call the admin team.
- AC-OFF-06 The offline notice looks exactly as the design's offline board (board 71). No other screen design changes.

## Risk to accept
A cook who is offline cannot learn of a new safety hold, a changed dish or a cancelled visit until the phone reconnects.
The saved copy therefore always shows when it was read.

## Out of scope
Photos while offline, applying to join, leave, earnings and help.

## Needs from you
1. Approve, or change the risk above (the alternative: show saved recipes only for a limited number of hours).
