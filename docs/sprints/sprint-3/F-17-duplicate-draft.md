# F-17 Duplicate a Transaction as an Editable Draft

**Contract version:** 1.1 (Sprint 3, Issue 08; AC-119-UI added after final UAT finding FUF-01). Implementation: Issue 10, branch `SP3-10-F17-duplicate-draft`.
**Shared rules:** [Sprint 3 README](README.md) and [Sprint 2 README](../sprint-2/README.md) §2 (allocation matrix), §4 (BR-12), §5.
**Depends on:** F-13 (forms reused for editing), F-16 (Duplicate from Favorites).

## Requirements

| ID | Link |
|---|---|
| FR-20 | A user can select Duplicate to create a new editable transaction with the same details. |
| BR-01, BR-07 to BR-10, BR-12 | Every rule for a new transaction applies to the duplicate when it is saved. |
| BR-04 | Only the user's own transactions can be duplicated. |

## Purpose and scope

A user records a repeated payment quickly by copying an earlier one, changing what differs (usually the date or amount), and saving it as a new transaction.

Out of scope: recurring schedules, saving several copies at once, duplicating across users.

## Workflow

1. In History, transaction details or the Favorites list, the user selects **Duplicate**.
2. The client reads the transaction (`GET /api/transactions/:transactionId`) and opens the Record screen on the matching tab with a draft:
   - copied: form type, source and receiving accounts, total, allocation lines (type, account, amount), note;
   - date: today (the user's device date), editable;
   - an archived or missing account is left empty with the hint "Choose an account (the original is archived).";
   - a banner: "Duplicating a transaction from <date>. Nothing is saved until you select Save."
3. The user edits the draft and selects **Save**. The client sends one create request to the existing endpoint for that form.
4. **Cancel** (or leaving the screen) discards the draft. Nothing is written.

Tab mapping: a payment-form transaction with a `TRANSFER` line opens **Transfer**; a payment-form transaction with only a `REPAYMENT` line to a loan-taken account opens **Repay**; other payment-form transactions open **Payment**; receive-form transactions open **Receive**.

## API

No new endpoint. The draft is built from `GET /api/transactions/:transactionId` and saved through `POST /api/transactions/payment`, `/receive`, `/transfer` or `/repayment`. Server validation, BR-12 and BR-14 apply exactly as for a new transaction. The new transaction gets a new ID and `createdAt`; the original is not changed. A duplicate is never a favourite until the user marks it.

## Data

No schema change.

## Business rules

- Nothing is stored before Save.
- The duplicate is an independent transaction: later corrections to either one do not affect the other.
- If the user lacks the money now, BR-12 rejects the duplicate with the usual message.

## UI

- **Duplicate** button (copy icon, label "Duplicate <date> <amount>") on History rows, in transaction details and in the Favorites list.
- The draft banner uses the `info` notice style and has a **Cancel duplicate** button.
- All fields stay editable; validation and server errors behave as for a new transaction.
- After a successful save the banner closes, the form is empty, and the same green success message as a new transaction is shown (for example "Payment recorded successfully."). The message clears on the next submit or when the user leaves the Record screen.

## Acceptance criteria

| AC | Observable outcome |
|---|---|
| AC-105-UI | Duplicate opens the matching Record tab with the copied accounts, lines, total and note, today's date and the banner. |
| AC-106-UI | No create request is sent until Save; Cancel sends nothing and clears the draft. |
| AC-107-UI | An archived account in the original is left empty with the hint, and Save is blocked until an account is chosen. |
| AC-108 | Saving a duplicate creates a second transaction with a new ID; the original row and its lines are unchanged, and balances change by the new amount only. |
| AC-109 | A duplicate that would make a Cash balance negative is rejected (BR-12) and nothing is written. |
| AC-110 | Duplicating another user's transaction is impossible: reading it returns 403, and saving with their account IDs returns 403. |
| AC-119-UI | After a duplicate is saved, the banner closes, the form is empty and the matching success message is shown; it is gone after leaving and reopening Record. |

## Test specification

Client tests in `client/tests/sprint3-ui.test.tsx`; API/DB tests in `server/tests/f17-duplicate.api.test.ts`.

| Test | Level | AC | Input | Expected result |
|---|---|---|---|---|
| TEST-108 | Client (RTL) | AC-105-UI | Duplicate a two-line card payment and a transfer | Payment tab with both lines, total and note; Transfer tab for the transfer; date is today; banner shown. |
| TEST-109 | Client (RTL) | AC-106-UI | Open the draft, then Cancel; open again and Save | No POST after Cancel; exactly one POST with the edited body after Save. |
| TEST-110 | Client (RTL) | AC-107-UI | Original uses an archived wallet | Wallet field empty with the hint; Save blocked until chosen. |
| TEST-111 | API/DB | AC-108 | Read a payment, POST the same body with a new date | 201 with a new ID; original row and lines byte-for-byte unchanged; balance lowered once by the amount. |
| TEST-112 | API/DB | AC-109 | Duplicate a 500 bank payment when the bank holds 400 | 400 `"Insufficient balance in the source cash account."`; counts unchanged. |
| TEST-113 | API/DB | AC-110 | User B reads A's transaction; B posts with A's account IDs | 403; 403 and nothing written. |
| TEST-122 | Client (RTL) | AC-119-UI | Duplicate a payment and save; duplicate a transfer and save; leave Record and return | "Payment recorded successfully." then "Transfer recorded successfully." with no banner and an empty form; no message after returning. |

## Definition of Done

[Sprint 3 Definition of Done](README.md#6-sprint-3-definition-of-done). TEST-108 to TEST-113 and TEST-122 pass.

## Version history

| Version | Date | Change | Issue |
|---|---|---|---|
| 1.0 | 2026-11-29 | First contract. | 08 |
| 1.1 | 2026-12-05 | AC-119-UI and TEST-122: show the success message after saving a duplicate (final UAT finding FUF-01, disclosed as K-01). | 14 |
