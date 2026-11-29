# F-16 Favorite Transactions and Favorites List

**Contract version:** 1.1 (Sprint 3, Issue 08; revised in Issue 09). Implementation: Issue 09, branch `SP3-09-F16-favorites`.
**Shared rules:** [Sprint 3 README](README.md) and [Sprint 2 README](../sprint-2/README.md) §5.

## Requirements

| ID | Link |
|---|---|
| FR-19 | A user can mark or unmark a transaction as a favourite and view a favourites list. |
| BR-04, BR-05 | Owner-only; Administrators have no access. |
| NFR-02 | 401 without a session. |

## Purpose and scope

A user marks regular transactions (rent, a monthly bill) as favourites so they can find them quickly and duplicate them (F-17). A favourite is a flag on the user's own transaction; it never changes a balance or summary.

Out of scope: favourite templates that are not real transactions, shared favourites, ordering favourites by hand.

## Workflow

1. In History, the user selects the star on a transaction row. It becomes a favourite.
2. Selecting the star again removes it.
3. The **Favorites** view in History lists favourites, newest favourite first, with paging.
4. Deleting a transaction (F-13) also removes it from favourites. Editing it keeps the favourite.

## API

| Method and path | Result |
|---|---|
| `PUT /api/transactions/:transactionId/favorite` | 200 with the transaction (`isFavorite: true`, `favoritedAt` set). Marking an existing favourite again returns 200 and keeps the original `favoritedAt`. |
| `DELETE /api/transactions/:transactionId/favorite` | 204. Removing a transaction that is not a favourite also returns 204. |
| `GET /api/transactions/favorites?page&pageSize` | 200 `{ items, page, pageSize, total }` of the user's favourites, ordered by `favoritedAt` descending, then `id` descending. `page` ≥ 1 (default 1), `pageSize` 1–100 (default 20). |

- Every transaction response (history, search, details, corrections) gains `isFavorite` (boolean) and `favoritedAt` (ISO time or `null`).
- `GET /api/transactions/search` accepts `favorite=true` to return only favourites (other values: 400 `"Invalid search parameter: favorite."`).
- `/api/transactions/favorites` is registered before `/api/transactions/:transactionId`.

Errors: invalid ID → 400 `"A valid transaction ID is required."`; unknown ID → 404 `"Transaction not found."`; another user's transaction → 403 `"Transaction access is not allowed."`; invalid `page`/`pageSize` → 400 `"Invalid search parameter: <name>."`; Administrator → 403; no session → 401.

## Business rules

- A favourite is owner-only (BR-04): another user cannot mark, unmark or list it.
- Marking and unmarking are idempotent.
- Favouriting changes no balance, summary, category total or report.
- Marking or unmarking does not change the transaction's `updatedAt`, because the financial record is unchanged.

## Data

`Transaction.favoritedAt DateTime?` (new, nullable). Additive migration `sprint3_transaction_favorite`; `null` for every existing row. Index `Transaction(ownerUserId, favoritedAt)` for the list.

## UI

- Each History row shows a star toggle button labelled "Add <date> <amount> to favorites" or "Remove <date> <amount> from favorites" (for example "Add 2026-11-20 200.00 to favorites"), with `aria-pressed`.
- History gets two tabs (`role="tab"`), **All** and **Favorites**. Favorites uses the list endpoint with the same paging controls; the search filters apply to **All** only.
- Empty Favorites: "No favorites yet. Select the star on a transaction to add it."
- A failed toggle shows the server message and the star returns to its previous state.

## Acceptance criteria

| AC | Observable outcome |
|---|---|
| AC-98 | Marking a transaction stores the favourite; re-reading the transaction and the list shows `isFavorite: true`. |
| AC-99 | Unmarking removes it from the list; marking or unmarking twice gives the same result as once. |
| AC-100 | The favourites list is ordered newest favourite first, paginated, with the correct `total`; `search?favorite=true` returns only favourites. |
| AC-101 | Deleting a favourite transaction removes it from the list; editing keeps it. |
| AC-102 | Favouriting changes no balance, summary or category total. |
| AC-103 | Another user's transaction gives 403 for mark and unmark and never appears in the list; Administrator 403; no session 401; unknown ID 404. |
| AC-104-UI | The star toggles with the right label and `aria-pressed`; the Favorites tab lists favourites with paging and the empty state; a server error is shown and the star reverts. |

## Test specification

File `server/tests/f16-favorites.api.test.ts` (API/DB) and `client/tests/sprint3-ui.test.tsx` (client).

| Test | Level | AC | Input | Expected result |
|---|---|---|---|---|
| TEST-101 | API/DB | AC-98 | PUT favorite, then GET the transaction and the list | 200; `isFavorite: true`; the list contains it; the row has `favoritedAt` set. |
| TEST-102 | API/DB | AC-99 | PUT twice, DELETE twice | Same `favoritedAt` after the second PUT; 204 both times; list empty. |
| TEST-103 | API/DB | AC-100 | Mark 25 transactions in a known order; pages of 10; `search?favorite=true`; `favorite=yes` | Pages of 10, 10, 5 in order; `total` 25; search returns only favourites; 400 for `favorite=yes`. |
| TEST-104 | API/DB | AC-101 | Delete one favourite; PATCH another | Deleted one gone from the list; edited one still listed. |
| TEST-105 | API/DB | AC-102 | Compare balances, summaries and category totals before and after marking | Identical. |
| TEST-106 | API/DB | AC-103 | User B marks A's transaction; B lists; admin; no token; ID 999999 | 403, B's list empty, 403, 401, 404. |
| TEST-107 | Client (RTL) | AC-104-UI | Toggle star; open Favorites; a 403 reply | Requests sent; list shown; alert and star reverted. |

## Definition of Done

[Sprint 3 Definition of Done](README.md#6-sprint-3-definition-of-done). TEST-101 to TEST-107 pass; the migration is additive and runs through `prisma migrate deploy`.

## Version history

| Version | Date | Change | Issue |
|---|---|---|---|
| 1.1 | 2026-11-29 | The star lives on History rows only (the app has no separate transaction-details view); exact label format; filters apply to the All tab. No API or rule change. | 09 |
| 1.0 | 2026-11-29 | First contract. | 08 |
