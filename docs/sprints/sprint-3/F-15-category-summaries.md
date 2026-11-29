# F-15 Category Spending Summaries

**Contract version:** 1.0 (Sprint 3, Issue 08). Implementation: Issue 08, branch `SP3-08-F15-contracts-category-summaries`.
**Shared rules:** [Sprint 3 README](README.md) and [Sprint 2 README](../sprint-2/README.md) §3 (balance rule D-10), §5 (validation, access, errors).
**Closes:** Lab 6 finding UF-03 (Issue #56): Income and Expense accounts showed a current balance of 0, so a user could not see how much went to each category.

## Requirements

| ID | Link |
|---|---|
| FR-21 | A user can view category spending summaries (this feature) and income and expense reports (F-18). |
| FR-14 | Balances and summaries; category accounts have no balance, so their figure is a period total. |
| BR-03 | Transfers, borrowing, loan repayments and opening balances are never income or expense. |
| BR-04, BR-05 | Owner-only data; an Administrator has no access to financial data. |
| NFR-02 | Every protected endpoint returns 401 without a valid session. |

## Purpose and scope

An authenticated `USER` sees, for a date range they choose, how much income came from each Income account and how much was spent in each Expense account, plus the totals and each expense category's share of total spending.

Out of scope: budgets, charts over time (F-18 covers months), and category hierarchies.

## Workflow

1. The user opens **Reports** in the main navigation.
2. The range defaults to the current calendar month on the user's device (first day to last day).
3. The client requests `GET /api/summaries/categories?from=…&to=…` and shows the result.
4. The user changes the range and selects **Apply**; the client requests the new range.
5. After any transaction change elsewhere, the next visit to Reports reads fresh totals (no cached figure).

## API

`GET /api/summaries/categories` (new).

| Parameter | Format | Required | Meaning |
|---|---|---|---|
| `from` | `YYYY-MM-DD` calendar date | Yes | First day of the range, inclusive |
| `to` | `YYYY-MM-DD` calendar date | Yes | Last day of the range, inclusive |

Both dates are required so the result never depends on the server's clock or time zone.

Response 200:

```json
{
  "from": "2026-11-01",
  "to": "2026-11-30",
  "income": "30000",
  "expenses": "2000",
  "categories": [
    { "accountId": 6, "name": "Groceries", "type": "EXPENSE", "archived": false, "total": "1200" },
    { "accountId": 5, "name": "Dining", "type": "EXPENSE", "archived": false, "total": "800" },
    { "accountId": 7, "name": "Salary", "type": "INCOME", "archived": false, "total": "30000" }
  ]
}
```

- `categories` holds every `EXPENSE` and `INCOME` account of the user that is active, plus any archived one whose total in the range is not zero. An active category with no lines in the range is listed with `"total": "0"`.
- Order: `EXPENSE` accounts first, then `INCOME`; inside each type by `total` descending, then `name` ascending, then `accountId` ascending.
- `total` is the sum of `EXPENSE` lines (for an Expense account) or `INCOME` lines (for an Income account) on that account whose transaction date is in the range. Money values are decimal strings, as in `GET /api/summaries`.
- `income` and `expenses` are the sums of all `INCOME` and `EXPENSE` lines in the range. They equal the sums of the listed totals.

Errors (400):

| Case | Message |
|---|---|
| `from` or `to` missing, repeated or not a real calendar date | `"Invalid summary parameter: <name>."` |
| `from` later than `to` | `"The start date must not be after the end date."` |

Access: no session → 401 `"Authentication is required."`; Administrator → 403. The query always uses the session user's ID, so another user's lines can never be counted.

## Business rules

- **BR-03:** only `INCOME` and `EXPENSE` allocation lines count. `TRANSFER`, `BORROWING`, `LOAN_GIVEN` and `REPAYMENT` lines and opening balances never change a category total.
- The range is inclusive at both ends and uses the stored calendar `transactionDate` (the same rule as F-14).
- Corrections (F-13) and deletes are reflected on the next request because totals are computed, not stored.
- The endpoint is read-only.

## Data

No schema change. The query groups `AllocationLine` by `accountId` with `allocationType IN (INCOME, EXPENSE)`, filtered by `transaction.ownerUserId` and the date range. The existing index `Transaction(ownerUserId, transactionDate)` supports the filter.

## UI

A new **Reports** screen in the main navigation (after History). F-18 adds the monthly report to the same screen.

- Page header: eyebrow "REPORTS", heading "Reports", subtitle "Where your money came from and went."
- A range form: **From** and **To** date inputs (labelled), defaulting to the current month, and an **Apply** button.
- **Spending by category** card: a table of Expense categories with columns Category, Amount (money cell) and Share (percentage of total expenses, one decimal, e.g. "40.0%"), and a total row "Total spending". Categories with a zero total are shown at the end with "—" for share.
- **Income by category** card: Income categories with Amount, and a total row "Total income".
- Empty state when the range has no income or expense lines: "No income or spending in this period."
- A server 400 appears as an alert above the cards; the previous figures are cleared.
- The screen loads only when the user opens it, so the Sprint 1 request order on sign-in (accounts, balances, summary, history) is unchanged (decision D-13).

The Accounts screen keeps "—" for category balances; the per-category figures live on Reports.

## Acceptance criteria

| AC | Observable outcome |
|---|---|
| AC-90 | For a range containing the Sprint 1 journey (salary 30,000; card purchase split Dining 800 and Groceries 1,200), the response lists Groceries 1,200, Dining 800 and Salary 30,000, with `income` 30,000 and `expenses` 2,000. |
| AC-91 | Only lines dated inside the range count; lines on the `from` and `to` dates are included, lines one day outside are not. |
| AC-92 | Transfers, borrowing, loans given, loan and card repayments and opening balances change no category total and neither `income` nor `expenses` (BR-03). |
| AC-93 | Every active Income and Expense account is listed, with 0 when it has no lines; an archived category appears only when its total is not 0; the order follows the rule above; `income` and `expenses` equal the sums of the listed totals. |
| AC-94 | After a correction (F-13) moves or changes an expense line, or a delete removes it, the next request shows the new totals. |
| AC-95 | Missing or invalid `from`/`to`, a repeated parameter, and `from` after `to` return 400 with the specified messages. |
| AC-96 | User A never sees User B's lines or categories. An Administrator gets 403 and a request without a session gets 401. |
| AC-97-UI | The Reports screen requests the current month by default, shows spending categories with amount and share, income categories, totals, the empty state, and the server's 400 message; **Apply** requests the chosen range. The sign-in request order is unchanged. |

## Test specification

File `server/tests/f15-category-summaries.api.test.ts` (API/DB against PostgreSQL). Seed for user A: bank, wallet, credit card, a loan-taken account, a loan-given account, Expense accounts Dining, Groceries and Transport (no lines), an archived Expense account Old Gym (one line on 10 Nov) and an archived Expense account Old Club (no lines), Income account Salary. Transactions in November 2026: salary 30,000 into the bank (4 Nov); card purchase Dining 800 + Groceries 1,200 (5 Nov); card repayment 2,000 from the bank (6 Nov); transfer 300 bank → wallet (7 Nov); borrowing 1,000 into the wallet (8 Nov); loan given 500 from the bank (9 Nov); Old Gym 50 from the bank (10 Nov); Dining 100 from the wallet on 1 Nov and Groceries 70 from the wallet on 30 Nov; Dining 999 on 31 Oct and 1 Dec. User B: Dining 5,000.

| Test | Level | AC | Input | Expected result |
|---|---|---|---|---|
| TEST-93 | API/DB | AC-90 | `from=2026-11-04&to=2026-11-05` | Groceries 1200, Dining 800, Salary 30000; `income` 30000, `expenses` 2000. |
| TEST-94 | API/DB | AC-91 | `from=2026-11-01&to=2026-11-30`, then `from=2026-11-02&to=2026-11-29` | First: Dining 900, Groceries 1270 (edge days included; 31 Oct and 1 Dec excluded). Second: Dining 800, Groceries 1200. |
| TEST-95 | API/DB | AC-92 | `from=2026-11-06&to=2026-11-09` (repayment, transfer, borrowing, loan given only) and an opening balance change | Every total 0; `income` 0 and `expenses` 0. |
| TEST-96 | API/DB | AC-93 | Full November range | Transport listed with 0; Old Gym listed with 50 and `archived: true`; Old Club not listed; Expense before Income; order by total then name; sums match. |
| TEST-97 | API/DB | AC-94 | PATCH the 5 Nov purchase to Dining 2,000 only; then DELETE the 1 Nov wallet payment | Dining and Groceries update after each change. |
| TEST-98 | API/DB | AC-95 | No `from`; `from=2026-02-30`; `to=abc`; `from` given twice; `from=2026-11-30&to=2026-11-01` | 400 with the exact messages. |
| TEST-99 | API/DB | AC-96 | User A request; User B's Dining; Administrator; no token | A's response excludes B's 5,000 and B's accounts; then 403; then 401. |
| TEST-100 | Client (RTL) | AC-97-UI | Open Reports with mocked responses; change the range; a 400 reply; an empty reply | First request has the current month's `from`/`to`; table shows "Groceries", "1,200.00", "60.0%"; Apply sends the new range; alert shows the server message; empty state text. |

The Sprint 1 and Sprint 2 suites (`App.test.tsx` request order included) must pass unchanged.

## Definition of Done

[Sprint 3 Definition of Done](README.md#6-sprint-3-definition-of-done). TEST-93 to TEST-100 pass; Issue #56 is closed by the PR.

## Version history

| Version | Date | Change | Issue |
|---|---|---|---|
| 1.0 | 2026-11-29 | First contract (decision D-13: Reports screen loaded on demand). | 08 |
