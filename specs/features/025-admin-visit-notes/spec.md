# 025 Admin visit notes

A cook's log records dishes that were not safety-checked and food left over. Both were stored and nobody in admin could see them.

**Approved:** the user asked for this screen. The design has no board for it, so it uses the existing admin page parts.

## Acceptance criteria

| Id | Criterion |
| --- | --- |
| AC-VN-01 | Super admin and operations can open `/admin/visit-notes`. No other role sees the menu entry, the page or the data; the database refuses them. |
| AC-VN-02 | Each visit with an unchecked dish or a leftover is listed with the home, cook, date and meal, newest first. |
| AC-VN-03 | Unchecked dishes are listed by name. Leftovers show the dish, the portion and the person's name, or "Not sure". |
| AC-VN-04 | The list covers the last 7 days, or 30. A visit with neither is not listed. |
| AC-VN-05 | No health detail (allergy, condition, reason for a check) is returned. The cook's free-text note is not returned. |
| AC-VN-06 | The page is read-only and says so when there is nothing to show. |
