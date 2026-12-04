# F-18 Income and Expense Reports

**Contract version:** 1.1 (Sprint 3, Issue 11). Implementation: Issue 11, branch `SP3-11-F18-reports`.
**Shared rules:** [Sprint 3 README](README.md); category totals follow [F-15](F-15-category-summaries.md).

## Requirements

| ID | Link |
|---|---|
| FR-21 | A user can view income and expense reports. |
| FR-15 | Income and expense summary, now per month. |
| BR-03 | Transfers, borrowing, loan repayments and opening balances are never income or expense. |
| BR-04, BR-05 | Owner-only; Administrators have no access. |

## Purpose and scope

A user sees income, expenses and the net result for each month in a period, with the totals and a breakdown by category, to understand trends.

Out of scope: exports (PDF/CSV), forecasts, budgets, charts beyond a simple bar per month.

## Workflow

1. On the **Reports** screen (added by F-15), the user picks a month range (default: the last 6 months including the current one on the device).
2. The client requests `GET /api/summaries/report?from=YYYY-MM&to=YYYY-MM`.
3. The screen shows a month table, totals and the category breakdown for the whole range.

## API

`GET /api/summaries/report` (new).

| Parameter | Format | Required | Meaning |
|---|---|---|---|
| `from` | `YYYY-MM` | Yes | First month, inclusive |
| `to` | `YYYY-MM` | Yes | Last month, inclusive; the range may contain at most 24 months including both endpoints |

Response 200:

```json
{
  "from": "2026-09",
  "to": "2026-11",
  "months": [
    { "month": "2026-09", "income": "0", "expenses": "0", "net": "0" },
    { "month": "2026-10", "income": "30000", "expenses": "12500", "net": "17500" },
    { "month": "2026-11", "income": "30000", "expenses": "2000", "net": "28000" }
  ],
  "totals": { "income": "60000", "expenses": "14500", "net": "45500" },
  "categories": [ { "accountId": 6, "name": "Groceries", "type": "EXPENSE", "archived": false, "total": "8200" } ]
}
```

- `months` lists every month in the range in order, including months with no activity (zeros).
- `net` = `income` − `expenses` and may be negative (for example `"-300"`).
- `totals` equals the sum of `months`.
- `categories` follows the F-15 rules for the date range from the first day of `from` to the last day of `to`.

Errors (400): missing or invalid month → `"Invalid report parameter: <name>."`; `from` after `to` → `"The start month must not be after the end month."`; more than 24 months → `"A report can cover at most 24 months."`. Administrator → 403; no session → 401.

## Business rules

- BR-03 as in F-15: only `INCOME` and `EXPENSE` lines count.
- A transaction belongs to the month of its stored calendar `transactionDate`.
- Corrections and deletes are reflected on the next request.

## Data

No schema change. Shares the category-total query with F-15.

## UI

On the Reports screen, above the category cards:

- **Monthly report** card: month range inputs (From month, To month, labelled), **Apply**, and a table with Month, Income, Expenses and Net (money cells; negative net uses the minus sign and `negative` colour), plus a Total row. It also shows the F-15 category totals returned for the selected month range, including archived-category labels.
- A simple horizontal bar per month for expenses relative to the largest month (decorative, `aria-hidden`; the table carries the data).
- Empty state when every month is zero: "No income or spending in these months."
- Server 400 messages appear as an alert.

## Acceptance criteria

| AC | Observable outcome |
|---|---|
| AC-111 | Each month shows the sum of its income and expense lines; months with no activity show 0; `totals` equals the sum of the months. |
| AC-112 | Net is income minus expenses and can be negative. |
| AC-113 | BR-03 exclusions hold (as AC-92). |
| AC-114 | A correction that moves a transaction to another month moves its amount between months on the next request. |
| AC-115 | Invalid months, `from` after `to` and more than 24 months return 400 with the specified messages. |
| AC-116 | Owner-only; Administrator 403; no session 401. |
| AC-117-UI | The Reports screen shows the month table with totals, negative net, the empty state and server errors; Apply requests the chosen range. |

## Test specification

File `server/tests/f18-reports.api.test.ts` (API/DB) and `client/tests/sprint3-ui.test.tsx`.

| Test | Level | AC | Input | Expected result |
|---|---|---|---|---|
| TEST-114 | API/DB | AC-111 | Seed Oct and Nov 2026 income and expenses; range 2026-09 to 2026-11 | Three months, Sep zeros; per-month sums; totals match. |
| TEST-115 | API/DB | AC-112 | A month with expenses 500 and income 200 | `net` "-300". |
| TEST-116 | API/DB | AC-113 | Transfers, borrowing, loans and repayments in the range | No change to any month. |
| TEST-117 | API/DB | AC-114 | PATCH a 31 Oct expense to 1 Nov | Amount moves from October to November. |
| TEST-118 | API/DB | AC-115 | Invalid/missing/repeated month, reversed range, 24-month range, 25-month range | Exact 400 messages; 24 months accepted and 25 rejected. |
| TEST-119 | API/DB | AC-116 | Another user's data; Administrator; no token | Excluded; 403; 401. |
| TEST-120 | Client (RTL) | AC-117-UI | Mocked report with a negative month; empty reply; 400 reply | Table rows and totals; "−300.00"; empty text; alert. |

## Definition of Done

[Sprint 3 Definition of Done](README.md#6-sprint-3-definition-of-done). TEST-114 to TEST-120 pass.

## Version history

| Version | Date | Change | Issue |
|---|---|---|---|
| 1.0 | 2026-11-29 | First contract. | 08 |
| 1.1 | 2026-12-03 | Clarified the 24-month inclusive range limit; confirmed the detailed response shape (`expenses`, archived category flag) for implementation. | 11 |
