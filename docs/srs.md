# Software Requirements Specification — Lab 7, Sprint 2 and Sprint 3 Amendments

This file records the Lab 7 requirement amendment and the Sprint 2 business-rule changes. The full SRS is consolidated for Deliverable 2 Part D (see [delivery2.md](delivery2.md)). The existing product scope, account definitions, transaction behavior, and role/ownership rules remain in [PROJECT_PLAN.md](../PROJECT_PLAN.md) and the sprint feature contracts.

## Business rule

| ID | Requirement | Scope | Verification |
|---|---|---|---|
| BR-12 | An outflow from a Cash account must not make its balance negative. Lab 7 specifies implementation and verification of this rule for credit-card repayment only. | Repayment from the authenticated user's own bank account to their own credit-card account. A balance of exactly 0.00 is allowed. | AC-37–AC-39; TEST-28–TEST-30 in [F-06](sprints/sprint-1/F-06-repayment-overview.md). |

The balance is the current all-time balance: opening balance plus incoming amounts minus outgoing amounts, consistent with `GET /api/summaries/balances`. Repaying more than the card debt remains allowed. The change does not alter existing authentication, Administrator-denial, or ownership behavior.

## Sprint 2 amendments (contracts v1.0, Issue #73)

| ID | Requirement | Scope | Verification |
|---|---|---|---|
| BR-12 (scope extended) | Unchanged wording: an outflow from a Cash account must not make its balance negative. Sprint 2 applies it to **every** Cash outflow, which completes the rule as written; Lab 7 implemented repayment only. | Payment-form transactions with a Cash source, transfers, receive-form `TRANSFER` lines from a Cash account, loans given, lowered opening balances, and transaction edits and deletes. Card overpayment stays allowed. | AC-51, AC-57, AC-64, AC-68–AC-72, AC-78, AC-80. See [Sprint 2 contracts](sprints/sprint-2/README.md) §4. |
| BR-13 (proposed) | A Cash, Loan Given or Loan Taken account can be archived only when its balance is exactly 0.00. | F-08 account management | AC-45, AC-46 |
| BR-14 (proposed) | A repayment received for a loan given must not exceed that loan's outstanding balance. | F-10, re-checked by F-13 | AC-56 |

The balance used by BR-12, BR-13 and BR-14 is the Sprint 2 calculation D-10 ([Sprint 2 contracts](sprints/sprint-2/README.md) §3). It counts allocation lines that move money into or out of Cash and loan accounts, and gives the same results as Sprint 1 for Sprint 1 data.

BR-13 and BR-14 are new product rules defined while writing the Sprint 2 contracts.

## Sprint 3 amendments (contracts v1.0, Issue 08)

| ID | Requirement | Feature | Verification |
|---|---|---|---|
| FR-21 (category part) | A user can view, for a chosen date range, the total of each Income and Expense account, the income and expense totals, and each expense category's share. Closes Lab 6 UF-03. | F-15 | AC-90–AC-97 ([F-15](sprints/sprint-3/F-15-category-summaries.md)) |
| FR-19 | A user can mark or unmark their own transaction as a favourite and view a favourites list. | F-16 | AC-98–AC-104 |
| FR-20 | A user can duplicate their own transaction into an editable draft; nothing is saved until they save, and every rule is re-checked. | F-17 | AC-105–AC-110 |
| FR-21 (report part), FR-15 | A user can view income, expenses and net per month over up to 24 months, with totals and a category breakdown. | F-18 | AC-111–AC-117 |
| BR-03 (applied) | Category totals and reports count only `INCOME` and `EXPENSE` lines. | F-15, F-18 | AC-92, AC-113 |
| BR-15 (renumbered) | The Deliverable 1 self-registration rule (USER role only, password strength, unique case-insensitive email), formerly BR-12 in Deliverable 1. | F-07 | F-07 tests |

BR-13 and BR-14 were checked against BR-01 to BR-11 for Deliverable 2 and kept as new rules.

## Change log

| Date | Change | Reason | Approval evidence |
|---|---|---|---|
| 2026-11-24 | Added BR-12 for repayment and linked AC-37–AC-40 and TEST-28–TEST-32. | The approved Lab 7 change request rejects repayments that would overdraw the source bank account. | TA Supachok Deetaweesukh; approval evidence attached to Issue [#62](https://github.com/Tana4Work/Personal_Money_and_Expense_Logging_System/issues/62). |
| 2026-11-25 | BR-12 applied to every Cash outflow. BR-13 (archive only at zero balance) and BR-14 (no over-repayment of a loan given) proposed. | Sprint 2 contracts (F-08–F-14) need one consistent overdraft rule, and the new account and loan workflows need these rules. | Team decision in [delivery2.md](delivery2.md) D-3; recorded in Issue #73. |
| 2026-11-29 | Sprint 3 requirements FR-19 to FR-21 detailed for F-15 to F-18; D1 registration rule renumbered BR-15. | Sprint 3 contracts; BR-12 already names the approved no-overdraft rule. | Issue 08 contracts PR; Deliverable 2 report REV-03, REV-04. |
