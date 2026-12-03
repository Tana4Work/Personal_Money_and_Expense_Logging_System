# Final Delivery Plan: Sprint 3 and Final Release

**Group:** EN-008 Jommy (Section 31), Theme 7 PMELS · Tana Udompornkul (67070503418) · Thanaphon Ratchatakulpong (67070503417)
**Due:** 13 December 2026, 23:59 (LEB2 PDF + YouTube link) · 100 points
**Base:** `sprint3-staging` from `main` at `92b5782` (`v2.0.0`, revision `pmels-00013-pgw`)

## 1. Workflow (same as Sprint 2)

1. Each Issue gets its own branch from `sprint3-staging`, named `SP3-<nn>-<short-name>`.
2. Contract first (Issue 08 merges all Sprint 3 contracts before any Sprint 3 code).
3. Commits in this order: `test(#n): … (RED)` → `docs(#n): save RED test evidence` → `feat(#n): … (GREEN)` → `docs(#n): save GREEN verification evidence`.
4. Evidence files go in `docs/sprints/sprint-3/evidence/issue-<nn>-*.txt`.
5. PR into `sprint3-staging`, reviewed and approved by the other student with a specific comment (what was checked, what was run, the result). No template placeholders left in the review.
6. CI ("CI & Docker Build") must pass before merge.
7. Releases go to `main` only through a release PR from `sprint3-staging`, then a tag.

Numbering continues from Sprint 2: acceptance criteria from **AC-90**, tests from **TEST-93**. The ranges below are planned; the contracts in Issue 08 fix the final numbers.

## 2. Issue list

| Plan # | Issue title | Branch | Owner → reviewer | Target |
|---|---|---|---|---|
| 08 | SP3: Sprint 3 contracts (F-15–F-18) + F-15 Category spending summaries + light theme (UI-specs v2.2) | `SP3-08-F15-contracts-category-summaries` | Tana → Thanaphon | 29 Nov |
| 09 | SP3: F-16 Favorite transactions and favorites list | `SP3-09-F16-favorites` | Thanaphon → Tana (proposed) | 30 Nov |
| 10 | SP3: F-17 Duplicate a transaction as an editable draft | `SP3-10-F17-duplicate-draft` | Thanaphon → Tana (proposed) | 30 Nov |
| 11 | SP3: F-18 Income and expense reports | `SP3-11-F18-reports` | Tana → Thanaphon | 2 Dec |
| 12 | SP3: Hardening (TD-03, TD-04, NFR-06, NFR-08, README) | `SP3-12-hardening` | Both (split below) | 3 Dec |
| 13 | SP3: Release candidate v3.0.0-rc and post-deployment checks | release PR `sprint3-staging` → `main` | Thanaphon → Tana | 4 Dec |
| 14 | FINAL: Independent acceptance test and fixes | handoff doc on `SP3-14-docs/uat-handoff`; fixes on `SP3-14-fix/<finding-id>` | Both, with independent tester | 5–8 Dec |
| 15 | FINAL: Final release v3.0.0 | release PR `sprint3-staging` → `main` | Tana → Thanaphon | 9 Dec |
| 16 | FINAL: Final report (PDF Parts A–E) | `FINAL-16-docs/final-report` (from `main` after `v3.0.0`) | Both | 10–12 Dec |
| – | Demonstration video | – | Both | 11–12 Dec |
| – | Submission on LEB2 | – | Both | 13 Dec 23:59 |

Owner note: Final Part B checks meaningful participation by both students. In Sprint 2 the plan gave all of Sprint 3 to Tana; F-16 and F-17 are proposed for Thanaphon to balance the work. Confirm before opening the Issues.

---

## Issue 08: Sprint 3 contracts + F-15 Category spending summaries

**Branch:** `SP3-08-F15-contracts-category-summaries` · **Owner:** Tana · **Reviewer:** Thanaphon · **Target:** 29 Nov (also needed for D2 Part C)

### Goal
Write and merge the contracts for every remaining baseline feature (F-15 to F-18) before any Sprint 3 code, then implement F-15 test-first. F-15 closes Lab 6 finding UF-03 (Issue #56: category accounts show a current balance of 0).

### Part 1: contracts (`docs/sprints/sprint-3/`)
- `README.md`: Sprint 3 feature index, shared rules carried from Sprint 2 (D-10 balance rule, BR-03, BR-04, BR-12), requirement links filled in (FR/BR/NFR, no "fill from D1 SRS" left), UI test table.
- `F-15-category-summaries.md`, `F-16-favorites.md`, `F-17-duplicate-draft.md`, `F-18-reports.md`, each with: linked FR/BR/NFR; workflow and feature SDS; UI, API and data definitions (say "no change" where a layer does not change); validation, errors, boundaries, permissions; numbered AC; STS (test ID, level, input, expected); Definition of Done; version history.
- Also fill the requirement column in `docs/sprints/sprint-2/README.md` and update `docs/srs.md`, `docs/system-sds.md`, `GLOSSARY.md` and `UI-specs.md` for Sprint 3.
- Commit contracts first; they are reviewed in the same PR before the RED commit.

### Part 2: F-15 behaviour
- **Requirements:** FR-21 (category summaries), FR-14, BR-03, BR-04, BR-05.
- **API:** `GET /api/summaries/categories?from=YYYY-MM-DD&to=YYYY-MM-DD`
  - Returns, for each of the user's INCOME and EXPENSE accounts (archived ones included if they have lines in the period): `accountId`, `name`, `type`, `total` (decimal string), plus `incomeTotal`, `expenseTotal`, `from`, `to`.
  - Totals add only INCOME and EXPENSE allocation lines whose transaction date is inside the range (inclusive). Transfers, borrowing, loans and repayments are never counted (BR-03).
  - Default range when omitted: the current calendar month.
  - Errors: 400 `"Invalid search parameter: <name>."` for a bad date, 400 `"The start date must not be after the end date."`, 401 without a session, 403 for an Administrator. Only the caller's own data (BR-04).
- **UI:**
  - Accounts screen: Income and Expense accounts show "This month: 2,000.00" instead of a 0 balance (fixes UF-03).
  - Overview: a "Spending by category" card with a date range (this month by default) listing expense categories, largest first, and their share of total spending.
- **Data:** no schema change.

### Planned AC and tests (≈ AC-90 to AC-96, TEST-93 to TEST-99)
- Split purchase Dining 800 + Groceries 1,200 → Dining 800, Groceries 1,200, expenses 2,000 (API/DB).
- Lines outside the date range are excluded; range ends are inclusive (boundary).
- Transfers, borrowing, loan given/repaid and card repayment change no category total (BR-03).
- A correction (F-13) or delete changes the totals on the next request.
- Another user's lines never appear; Administrator 403; no session 401.
- Invalid date and from > to → 400 with the exact messages.
- UI: Accounts shows the period total for categories; Overview card lists categories (client test).

### Definition of Done
Contracts merged in the PR; RED commit and evidence; GREEN commit and evidence; full server and client suites pass; CI green; reviewed and merged; Issue #56 (UF-03) linked and closed by this PR.

---

## Issue 09: F-16 Favorite transactions and favorites list

**Branch:** `SP3-09-F16-favorites` · **Owner:** Thanaphon (proposed) · **Reviewer:** Tana · **Target:** 30 Nov

### Goal
A user can mark any of their own transactions as a favourite, unmark it, and see a list of favourites, so they can reuse regular payments (together with F-17).

### Behaviour
- **Requirements:** FR-19, BR-04, BR-05, NFR-02.
- **Data:** new nullable column `Transaction.favoritedAt DateTime?` (additive migration `sprint3_transaction_favorite`). `null` means not a favourite.
- **API:**
  - `PUT /api/transactions/:id/favorite` → 200 with the transaction (`isFavorite: true`). Idempotent: marking twice keeps one favourite.
  - `DELETE /api/transactions/:id/favorite` → 204. Idempotent.
  - `GET /api/transactions/favorites?page&pageSize` → `{ items, page, pageSize, total }`, newest favourite first; same paging limits as F-14.
  - `isFavorite` added to transaction responses (history, search, detail).
  - Optional filter `favorite=true` on `GET /api/transactions/search`.
  - Errors: 404 unknown ID, 403 another user's transaction (`"Transaction access is not allowed."`), 403 Administrator, 401 no session.
- **Rules:** deleting a transaction (F-13) removes it from favourites; editing keeps the favourite. Favouriting changes no balance or summary.
- **UI:** star toggle on each History row and in the transaction details; a "Favorites" filter/tab in History; empty state "No favorites yet."

### Planned tests
Mark and re-fetch persists; unmark; idempotent mark; list order and paging; deleted transaction disappears from the list; balances and summaries unchanged; 401/403/404 and cross-user; client test for the star toggle and Favorites list.

### Definition of Done
As Issue 08 (RED → GREEN with evidence, suites pass, CI green, reviewed). Migration is additive and runs through `prisma migrate deploy`.

---

## Issue 10: F-17 Duplicate a transaction as an editable draft

**Branch:** `SP3-10-F17-duplicate-draft` · **Owner:** Thanaphon (proposed) · **Reviewer:** Tana · **Target:** 30 Nov · **Depends on:** F-13 form reuse; works best after Issue 09

### Goal
"Duplicate" opens a new transaction form pre-filled from an existing one. Nothing is saved until the user submits, and every rule is checked again on save.

### Behaviour
- **Requirements:** FR-20, BR-01, BR-07 to BR-10, BR-12.
- **API and data:** no new endpoint and no schema change. The client reads `GET /api/transactions/:id` and saves through the existing `POST /api/transactions/payment`, `/receive`, `/transfer` or `/repayment`.
- **Draft rules:**
  - Copies form type, source/receiving account, total, allocation lines and note.
  - Date defaults to today (editable).
  - An archived account in the original is left empty and shown as "Choose an account (the original is archived)."
  - Cancel leaves no record. Saving creates a new transaction with a new ID; the original is unchanged.
  - Server rules apply as for a new transaction, e.g. BR-12 rejects the duplicate if the bank no longer has enough money.
- **UI:** "Duplicate" action in History rows, transaction details and the Favorites list; the Record screen opens in the matching form with a banner "Duplicating a transaction from <date>. Nothing is saved until you select Save."

### Planned tests
Client: the draft has the same lines, today's date, and sends one create request only on Save; Cancel sends nothing; archived account cleared. API/DB: a duplicate creates a second transaction and the original row is unchanged; a duplicate that would overdraw Cash is rejected (BR-12).

### Definition of Done
As Issue 08.

---

## Issue 11: F-18 Income and expense reports

**Branch:** `SP3-11-F18-reports` · **Owner:** Tana · **Reviewer:** Thanaphon · **Target:** 2 Dec · **Depends on:** Issue 08 (shares the category totals logic)

### Goal
A user sees income, expenses and net per month over a chosen period, with a breakdown by category.

### Behaviour
- **Requirements:** FR-21, FR-15, BR-03, BR-04, BR-05.
- **API:** `GET /api/summaries/report?from=YYYY-MM&to=YYYY-MM`
  - Returns `months: [{ month: "2026-11", income, expenses, net }]` for every month in the range (months with no activity show 0), `totals: { income, expenses, net }`, and `categories: [{ accountId, name, type, archived, total }]` for the whole range.
  - Default: the last 6 months including the current one. Maximum range 24 months including both endpoints.
  - Same exclusions as F-15 (BR-03). Same 400/401/403 rules; exact messages fixed in the contract.
- **UI:** new "Reports" screen in the main navigation: month range picker, a table of months (income, expenses, net with the minus sign for negative), totals row, category breakdown, empty state.
- **Data:** no schema change.

### Planned tests
Months with no activity appear as zero; totals equal the sum of months; BR-03 exclusions; a correction moves an amount between months; range validation and 24-month limit; owner-only, Administrator 403, no session 401; client test for the Reports screen.

### Definition of Done
As Issue 08.

---

## Issue 12: Hardening

**Branch:** `SP3-12-hardening` · **Owners:** Tana (TD-03, NFR-06, NFR-08) · Thanaphon (TD-04, README, review clean-up) · **Target:** 3 Dec

### Work items
1. **TD-03 shared validation:** move opening-balance amount and date validation into the same shared validators as payment and receive (`validateAmount`, `validateDate`). Existing tests must pass unchanged; add one regression test that the messages are the same across forms.
2. **TD-04 authenticated smoke test:** create a synthetic smoke user in the seed, set the `SMOKE_EMAIL` and `SMOKE_PASSWORD` secrets in the `demo` GitHub environment, and make the deploy smoke test sign in and read `/api/summaries`. The deploy summary must show "PASS login", not "SKIP".
3. **NFR-06 at 320 px:** check every screen at 320 CSS px wide in developer tools; fix any overflow; record a screenshot per screen.
4. **NFR-08 accessibility:** every field has a visible label, errors use `role="alert"`, keyboard order works on each form, text contrast meets the UI-specs v2.1 tokens. Record the check.
5. **README and setup:** replace the old `demo.user` emails with the seed accounts; list all environment variables; the Docker, migrate, seed, test and deploy commands; and how to run the test database.
6. **Clean-up:** edit the PR #73 and #88 reviews to remove the unfilled placeholders; complete the Issue #91 checklist with the real values (PR #90, `0c8e4a2`, CI run 46152857256, server 90/90, client 19/19, revision `pmels-00013-pgw`).

### Definition of Done
All suites pass; deploy smoke test shows the login check passing; the 320 px and accessibility checks are recorded in `docs/sprints/sprint-3/evidence/`.

---

## Issue 13: Release candidate v3.0.0-rc

**Type:** release PR `sprint3-staging` → `main` · **Owner:** Thanaphon · **Reviewer:** Tana · **Target:** 4 Dec

### Before the PR
- Issues 08 to 12 merged into `sprint3-staging`; nothing else pending.
- CI green on the `sprint3-staging` tip; record the commit and run ID.
- Locally on that tip: `npm --prefix server test`, `npm --prefix client test`, both builds. Record passed/failed/skipped counts.
- Migrations reviewed (additive only).

### Release
- Release PR reviewed with a specific comment (scope, test counts, migrations, risks), then merged.
- Tag `v3.0.0-rc` on the merge commit and push the tag.
- Record the Deploy demo run ID, the Cloud Run revision serving 100%, and the smoke test output (including the login check from Issue 12).

### Post-deployment checks (fresh synthetic user, deployed URL)
1. Sprint 1 journey; sign out and in; values persist.
2. Transfer above the bank balance → 400, nothing changes.
3. Lend 1,000, receive 1,000 back → owed returns to 0.
4. Correct a transaction in History, re-fetch → new values and updated summary.
5. Category summary and report show the journey totals (F-15, F-18).
6. Favourite a transaction, duplicate it, save → new transaction, original unchanged (F-16, F-17).
7. Other user's transaction, Administrator on a financial route, no session → 403, 403, 401.
8. Redeploy (or restart the revision) and confirm the data from check 1 is still there (NFR-04).

Record time, revision and result for each.

---

## Issue 14: Independent acceptance test and fixes

**Branches:** `SP3-14-docs/uat-handoff` for the handoff; one `SP3-14-fix/<finding-id>` per accepted defect · **Owners:** Both · **Target:** 5–8 Dec

### Why
Final Part D requires independent acceptance: the Lab 6 UAT cases reused where relevant, re-tests after fixes, and the tester, expected/actual result and version recorded. A developer's own check does not count.

### Steps
1. **Choose the tester:** CPMS (has our Lab 6 cases and history) or another person outside the team. Record name, student ID and team.
2. **Handoff document** (`docs/final/uat-handoff.md`): release `v3.0.0-rc`, commit, revision, URL; safe test accounts through the private channel (no passwords in Git); cases:
   - UAT-01 to UAT-05 from Lab 6 (Sprint 1 journeys), unchanged where still valid.
   - New: UAT-06 accounts and opening balances (F-08, F-09); UAT-07 loans (F-10, F-11); UAT-08 transfers and BR-12 (F-12); UAT-09 corrections and search (F-13, F-14); UAT-10 category summaries and reports (F-15, F-18); UAT-11 favourites and duplicate (F-16, F-17).
   - Severity scale and the decision record (Accepted / Accepted with limitations / Not accepted).
3. **Run:** the tester records pass/fail with expected and actual results and the version.
4. **Triage** each finding: accepted defect (with severity), not a defect, or enhancement; open a GitHub Issue for each accepted defect.
5. **Fix** each accepted defect test-first on its own branch (RED test reproducing it → GREEN fix), PR into `sprint3-staging`, reviewed.
6. **Re-test:** the tester re-runs the failed cases and the affected journeys on the fixed version and signs the final decision.

### Definition of Done
Every case has a recorded result on a named version; every finding has a final status; the signed decision is saved in `docs/final/`.

---

## Issue 15: Final release v3.0.0

**Type:** release PR `sprint3-staging` → `main` · **Owner:** Tana · **Reviewer:** Thanaphon · **Target:** 9 Dec

- Same checklist as Issue 13, on the commit that includes all UAT fixes.
- Tag `v3.0.0`. This is the immutable submitted version: no later commit may replace it on the deployed URL before grading.
- Run the full server and client suites and both builds on exactly this commit; save the output in `docs/final/evidence/`.
- Record CI run, Deploy demo run, revision, smoke test; repeat post-deployment checks 1 to 8.
- Tell the tester which version is now live.

---

## Issue 16: Final report

**Branch:** `FINAL-16-docs/final-report` (from `main` after `v3.0.0`) · **Owners:** Both · **Target:** 10–12 Dec

Written after the release because every result must come from the final version. Same layout as the D2 report (cover, Submission Information, Navigation Table, Part 0, Parts A to E, appendices); Google Doc, Times New Roman, 1.5 spacing, justified; exported to PDF.

| Part | Content | Evidence source |
|---|---|---|
| Front | Both students and IDs, theme, repository URL, tag `v3.0.0` and commit, deployed URL and revision, navigation table with page numbers | Issue 15 |
| 0 | Contribution table (all three sprints), AI-use declaration, version table, evidence index | git, GitHub |
| A (35) | Feature completion table F-01 to F-18; demonstrations of major journeys across the three sprints, persistence, a rule rejection, API evidence for forbidden and cross-user requests including post-Sprint 1 endpoints | Issues 13 and 15 checks, tests |
| B (15) | Release and history table across all sprints; two Issue/PR chains from different sprints (e.g. F-13 Sprint 2, F-15 Sprint 3); TDD red/green; contract revisions | GitHub |
| C (20) | Final SRS, feature inventory, System-Level SDS, all contracts F-01 to F-18 in appendices; final traceability matrix with PASS/FAIL/SKIPPED/INCOMPLETE on `v3.0.0`; NFR results against targets | Repository docs, final test run |
| D (20) | Final build/test/CI output with counts; two test excerpts (one rule, one access); UAT and re-test records; defect register; debt list with impact and next action; Definition of Done review; deployment evidence; restart/redeploy persistence check; setup summary | Issues 12 to 15 |
| E (10) | Video title, YouTube link (anyone with the link can view), version shown, timestamp index | Video |
| Appendices | Contracts, SRS/SDS, evidence logs, UAT records | Repository |

Also: update `README.md` to match the final setup, and record known limitations once.

---

## Demonstration video

- Both students present together on the deployed `v3.0.0`. The brief says at most 10 minutes in one place and 4 minutes in Part E; keep it under **4 minutes**.
- Suggested order: introduction (team, theme, version on screen) → Sprint 1 journey → loans and transfers with a BR-12 rejection → correction and search → category summary and report → favourite and duplicate → a forbidden request (e.g. Administrator or other user) → closing with known limitations.
- Upload to YouTube as "Unlisted" or "Public" so anyone with the link can view; put the link and timestamps in Part E.

## Schedule

| Date | Work |
|---|---|
| Sun 29 Nov | Issue 08 (contracts + F-15); D2 submitted 23:59 |
| Mon 30 Nov | Issues 09 and 10 |
| 1–2 Dec | Issue 11 |
| 3 Dec | Issue 12 |
| 4 Dec | Issue 13: `v3.0.0-rc` deployed; handoff sent to the tester |
| 5–8 Dec | Issue 14: UAT, fixes, re-tests |
| 9 Dec | Issue 15: `v3.0.0` |
| 10–12 Dec | Issue 16 report; video |
| 13 Dec | Submit by 23:59 |

The examination period is 1–11 December. If time runs short, protect in this order: F-15 to F-18 working and tested → `v3.0.0` deployed with post-deployment checks → independent acceptance → report → hardening extras.
