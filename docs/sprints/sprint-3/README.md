# Sprint 3 Contracts: Index and Shared Rules

**Contract version:** 1.0 (Sprint 3, Issue 08). Written before any Sprint 3 implementation.
**Plan:** [docs/final-delivery.md](../../final-delivery.md)

Sprint 3 completes the baseline: category summaries, favourites, Duplicate and reports. Every rule from the [Sprint 2 README](../sprint-2/README.md) still applies (allocation matrix §2, balance rule D-10 §3, BR-12 §4, validation and access §5). This file lists only what Sprint 3 adds. Changes after this PR merges must update the version history here and in the affected contract.

## 1. Feature index

| Feature | Contract | Issue / branch | Owner → Reviewer | AC | Tests |
|---|---|---|---|---|---|
| F-15 Category spending summaries | [F-15](F-15-category-summaries.md) | 08 `SP3-08-F15-contracts-category-summaries` | Tana → Thanaphon | AC-90–AC-97 | TEST-93–TEST-100 |
| F-16 Favorite transactions and favorites list | [F-16](F-16-favorites.md) | 09 `SP3-09-F16-favorites` | Thanaphon → Tana (proposed) | AC-98–AC-104 | TEST-101–TEST-107 |
| F-17 Duplicate a transaction as an editable draft | [F-17](F-17-duplicate-draft.md) | 10 `SP3-10-F17-duplicate-draft` | Thanaphon → Tana (proposed) | AC-105–AC-110, AC-119-UI | TEST-108–TEST-113, TEST-122 |
| F-18 Income and expense reports | [F-18](F-18-reports.md) | 11 `SP3-11-F18-reports` | Tana → Thanaphon | AC-111–AC-117 | TEST-114–TEST-120 |

Unlike Sprint 2, each feature delivers its own UI in the same branch (the PMELS Charcoal design system is already in place). UI criteria end in `-UI` and are tested in `client/tests/sprint3-ui.test.tsx`.

Hardening (Issue 12) has no new FR. It closes debt TD-03 and TD-04 and records the NFR-06 and NFR-08 checks.

## 2. Requirement links

Deliverable 1 SRS IDs, with the renumbering recorded in the Deliverable 2 report (REV-03, REV-04).

| Requirement | Feature | Sprint 3 contract section |
|---|---|---|
| FR-14 View balances, outstanding loans and card debt (category part) | F-15 | F-15 Requirements |
| FR-15 Income and expense summary | F-18 | F-18 Requirements |
| FR-19 Mark/unmark favourites and view the list | F-16 | F-16 |
| FR-20 Duplicate as a new editable transaction | F-17 | F-17 |
| FR-21 Category spending summaries and income/expense reports | F-15, F-18 | F-15, F-18 |
| BR-01, BR-07 to BR-10, BR-12 | F-17 (re-checked on save) | F-17 Business rules |
| BR-03 Transfers, borrowing, repayments and opening balances are not income or expense | F-15, F-18 | F-15 Business rules |
| BR-04 Owner-only records, BR-05 no Administrator access | F-15 to F-18 | Each contract's API section |
| NFR-02 401 without a session | F-15 to F-18 | Each contract's API section |
| NFR-06 Usable at 320 px, NFR-08 labels and announced errors | Issue 12 | Final delivery plan, Issue 12 |

## 3. Decisions

| ID | Decision | Reason |
|---|---|---|
| D-13 | Category totals and reports live on a new **Reports** screen that loads its data only when opened. The sign-in request order (accounts, balances, summary, history) does not change. | Keeps the Sprint 1 client tests and behaviour unchanged; category accounts have no balance, so a period total belongs on a report rather than in the Accounts balance column. |
| D-14 | Summary and report endpoints take explicit `from`/`to` parameters; the client computes the defaults from the device date. | Results never depend on the server clock or time zone (Cloud Run runs in UTC, users in UTC+7). |
| D-15 | A favourite is a nullable `favoritedAt` timestamp on `Transaction`, not a separate table. | One favourite per transaction and owner; ownership is already on the transaction; additive migration. |
| D-16 | Duplicate is client-side: the draft is built from the existing transaction and saved through the existing create endpoints. | Every server rule applies unchanged; no new write path to secure. |

## 4. Shared validation and errors (additions)

- Date-range parameters use `YYYY-MM-DD` calendar dates (`YYYY-MM` months for F-18). A missing, repeated or invalid value returns 400 `"Invalid summary parameter: <name>."` (F-15) or `"Invalid report parameter: <name>."` (F-18).
- A start after the end returns 400 with the message in each contract.
- Paging parameters follow F-14 (`page` ≥ 1, `pageSize` 1–100).
- Access is unchanged: 401 without a session, 403 for an Administrator on any financial endpoint, 403 for another user's record, 404 for a missing record.

## 5. Data changes

| Change | Migration | Introduced by |
|---|---|---|
| `Transaction.favoritedAt DateTime?` and index `(ownerUserId, favoritedAt)` | `sprint3_transaction_favorite` | Issue 09 (F-16) |

F-15, F-17 and F-18 change no schema.

## 6. Sprint 3 Definition of Done

- The contract was merged (in Issue 08) before implementation; later changes are recorded in its version history.
- Every API AC is covered by a passing API/DB test against PostgreSQL and every UI AC by a passing client test, including negative and boundary cases.
- TDD: a RED commit precedes a GREEN commit, and both outputs are saved in `docs/sprints/sprint-3/evidence/`.
- The Sprint 1, Lab 7 and Sprint 2 suites still pass unchanged.
- The PR into `sprint3-staging` passed CI and has a specific teammate review (no template placeholders).
- The feature is in the release candidate `v3.0.0-rc` and the final release `v3.0.0` on `main`, deployed, and passes the post-deployment checks.
- `UI-specs.md`, the README and setup instructions are current; incomplete work is disclosed.

## Version history

| Version | Date | Change | Issue |
|---|---|---|---|
| 1.0 | 2026-11-29 | First Sprint 3 contract set: F-15 to F-18, decisions D-13 to D-16. | 08 |
