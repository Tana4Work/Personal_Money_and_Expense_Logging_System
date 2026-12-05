# Final UAT Handoff — Personal Money and Expense Logging System (v3.0.0-rc)

2026-12-05 · Product Team EN-008 Jommy · Issue #99 (plan Issue 14)

## 1. Release under test

Please test release **v3.0.0-rc** at the URL below. This is the complete product (Sprints 1 to 3). Product Team: Thanaphon Ratchatakulpong (67070503417) and Tana Udompornkul (67070503418), Theme 7.

| Item | Value |
| --- | --- |
| Application URL | https://pmels-203670311966.asia-southeast1.run.app |
| Release tag | `v3.0.0-rc` |
| Commit on `main` | `0c9a333b9187641545ecfadb749bfc6f62662f3a` (PR #109, 4 Dec 2026) |
| Cloud Run revision | `pmels-00016-8h4` (Deploy demo run #13, serving 100% of traffic) |
| Repository | https://github.com/Tana4Work/Personal_Money_and_Expense_Logging_System |
| Contracts | `docs/sprints/sprint-2/` (F-08 to F-14) and `docs/sprints/sprint-3/` (F-15 to F-18); Sprint 1 in the Deliverable 1 report, Part E |

**Version check before you start:** on the login page press **Ctrl+U** (view source). The page must load the script `/assets/index-ECJUMvBh.js`. If it shows a different file name, the release has changed: stop and message us.

**What changed since Lab 6 (v1.0.0-uat):**

- The app now has a top navigation bar: **Overview, Accounts, Record, Loans, History, Reports**. Each Sprint 1 form now lives on one of these screens.
- Money is shown with two decimals and thousands separators (`39,000.00`), and negative values use a minus sign (`−500.00`).
- The Overview cards are now **Cash total, Owed to you, You owe, Income, Expenses** (Lab 6 had "Bank balance" and "Credit-card debt").
- The card payment is now the general **Payment** form: you choose the source account and add one allocation line per category.
- A light/dark theme switch is in the top bar and on the login page.

**In scope:** everything in the product. UAT-01 to UAT-05 are the Lab 6 cases, revised only for the new screens and money format. UAT-06 to UAT-11 are new and cover the Sprint 2 and Sprint 3 features.

| Feature | Covered by |
| --- | --- |
| F-01 sign in, sign out, roles; F-07 registration; Administrator enable/disable | UAT-01, UAT-03, UAT-04, UAT-05 |
| F-02 to F-06 Sprint 1 journey (opening balance, receive, card payment, repayment, overview) | UAT-01, UAT-02, UAT-04 |
| F-08 account management; F-09 opening balances | UAT-06 |
| F-10 loans given; F-11 loans taken and borrowing | UAT-07 |
| F-12 transfers and BR-12 no overdraft | UAT-08 |
| F-13 corrections; F-14 search and filters | UAT-09 |
| F-15 category summaries; F-18 monthly reports | UAT-10 |
| F-16 favourites; F-17 duplicate as a draft | UAT-11 |

**Out of scope:** exports (PDF/CSV), budgets, recurring schedules, interest and credit limits, mobile apps. Please do not report their absence.

**Freeze rule:** we will not deploy to this URL during the agreed test window. If we must deploy a fix, we message you first with the new commit, revision, script file name and the cases to re-run.

## 2. Test accounts, setup and reset

You create your own normal users through **Create a new account** on the login page. We send you only the Administrator password, privately (not in this document or in Git).

| Label | Email | Role | Used in |
| --- | --- | --- | --- |
| ADMIN-01 | `system.admin@money.local` | ADMINISTRATOR (password sent privately) | UAT-03, UAT-05 |
| USER-1 | `uatf-<yourname>-1@test.local` | USER | UAT-01, UAT-04 |
| USER-2 | `uatf-<yourname>-2@test.local` | USER | UAT-02 |
| USER-3A, USER-3B | `uatf-<yourname>-3a@test.local`, `…-3b@…` | USER | UAT-03, UAT-11 step 10 |
| USER-5 | `uatf-<yourname>-5@test.local` | USER | UAT-05 |
| USER-6 to USER-11 | `uatf-<yourname>-6@test.local` … `-11@…` | USER | UAT-06 to UAT-11 (one user per case) |

Replace `<yourname>` with the tester's first name. The prefix `uatf-` keeps these users apart from your Lab 6 users. Choose any synthetic password with at least 8 characters, one capital letter and one special character. Do not use a password you use elsewhere.

**What a new user starts with:** five accounts, all at 0 — Bank Account (Cash/Bank), Credit Card (Loan taken/Credit card), Salary (Income), Dining (Expense) and Groceries (Expense). Every Overview card shows `0.00`.

**Order:** every case starts with its own freshly registered user, except **UAT-04 (continues from UAT-01)** and **UAT-11 step 10 (uses USER-3A from UAT-03)**. Otherwise any order.

**Reset:** to repeat a case, register a new user with a new suffix (for example `uatf-mint-6b@test.local`). Old test users can stay; all data is synthetic.

**Dates:** the cases use dates in October to December 2026, so they appear in the Reports screen's default ranges. The Record forms need a date in each step; type it as shown.

**Safety rules for ADMIN-01**

- Only disable or enable **users you registered yourself** (USER-5).
- **Never disable `system.admin@money.local`.** The API still does not stop an administrator disabling their own login, and nobody could re-enable it from the UI. If this happens, message us.
- Do not disable the seeded demo users (`anan.chai`, `boonmee.srisuk`, `narin.wong`, `pimchanok.dee`, `somsak.arun` @money.local).

**Browser:** desktop Chrome or Edge. Each browser tab keeps its own sign-in, so two tabs can be two different users.

## 3. Running API checks from the browser console

Same helper as Lab 6. Some steps send a request straight to the API because the UI never offers another user's data.

1. Sign in as the user the step names, in its own tab.
2. Press **F12** → **Console**. If Chrome asks, type `allow pasting` and press Enter.
3. Paste the helper once per tab:

```javascript
// Helper: call the API as the user signed in to THIS tab
const api = async (method, path, body) => {
  const t = sessionStorage.getItem("pmels-session-token");
  const r = await fetch(path, { method, headers: { "Content-Type": "application/json", ...(t ? { Authorization: `Bearer ${t}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const text = await r.text();
  console.log(r.status, text || "(empty body)");
  return { status: r.status, body: text };
};
```

Useful commands:

```javascript
await api("GET", "/api/auth/me")            // who is this tab signed in as
await api("GET", "/api/accounts")           // own accounts with their id
await api("GET", "/api/transactions")       // own transactions with their id
```

Screenshot the console output together with the address bar.

## 4. Agreed behaviour and known issues

These are deliberate decisions in our contracts. Please do not report them as defects; you may log them as enhancement suggestions.

| ID | Behaviour | Contract reference |
| --- | --- | --- |
| DEC-1 | Future dates are accepted for opening balances and transactions. | D1 report A.8, F-03 |
| DEC-2 | Login with a wrong password, an unknown email or a disabled user all give "Invalid email or password." | AC-02 |
| DEC-3 | Reloading keeps you signed in in that tab; closing the tab or **Log out** ends it. | F-01, Lab 5 PR #40 |
| DEC-4 | The no-overdraft rule (BR-12) applies to **Cash** accounts (bank and wallet) only. A credit card or other loan taken has no credit limit. | Sprint 2 README §4, F-11 |
| DEC-5 | Repaying a loan taken (for example the credit card) by more than you owe is accepted; the account then shows a credit (Loans screen: "Credit …"). Repaying a **loan given** by more than is owed is refused. | F-11 AC-64, F-10 BR-14 |
| DEC-6 | An account with transactions cannot be deleted, only archived; an account can be archived only when its balance is 0. | F-08 |
| DEC-7 | A transaction belongs to the month of its date. Opening balances, transfers, borrowing and loan repayments are never income or expense. | BR-03, F-15, F-18 |
| DEC-8 | A duplicated transaction gets today's date, and is not a favourite until you star it. Starring does not change the transaction's "updated" time. | F-16 D-15, F-17 |
| DEC-9 | The Reports screen loads its data only when you open it. | D-13 |

**Known issue disclosed before testing**

| ID | Behaviour | Affected case | What to do |
| --- | --- | --- | --- |
| K-01 | After **Save** on a duplicated transaction, the Record screen returns to an empty form **without** the green "… recorded successfully." message. The transaction is saved correctly (it appears in History). | UAT-11 step 6 | Record what you see. Report it as a finding so it goes through our triage and fix process. |

## 5. UAT cases

Eleven cases. Amounts are THB as typed; the expected values are shown as the screen displays them.

| ID | Category | Main requirements and AC | Users |
| --- | --- | --- | --- |
| UAT-01 | Normal journey (revised) | FR-07 to FR-10, FR-14 to FR-16; BR-02, BR-03; AC-12 to AC-34; F07-AC-01, F07-AC-05 | USER-1 |
| UAT-02 | Business rule and boundary (revised) | BR-01, BR-09; AC-25, AC-26 | USER-2 |
| UAT-03 | Ownership and role (revised, extended) | BR-04, BR-05; AC-09, AC-11, AC-22, AC-36, AC-82, AC-89, AC-96, AC-104, AC-110, AC-116 | USER-3A, USER-3B, ADMIN-01 |
| UAT-04 | State and persistence (revised) | AC-05, AC-13, AC-14, AC-35; NFR-03, NFR-04; AC-118-UI | USER-1 |
| UAT-05 | Administrator state transition (unchanged steps) | AC-02, AC-06, AC-07; BR-06 | USER-5, ADMIN-01 |
| UAT-06 | Accounts and opening balances (new) | FR-05 to FR-07; BR-11 to BR-13; AC-41 to AC-53 | USER-6 |
| UAT-07 | Loans given and taken (new) | FR-09, FR-11, FR-12, FR-14; BR-14; AC-54 to AC-66 | USER-7 |
| UAT-08 | Transfers and no overdraft (new) | FR-13; BR-03, BR-12; AC-67 to AC-74 | USER-8 |
| UAT-09 | Corrections and search (new) | FR-17, FR-18; BR-01, BR-12; AC-75 to AC-89 | USER-9 |
| UAT-10 | Category summaries and reports (new) | FR-15, FR-19, FR-21; BR-03; AC-90 to AC-97, AC-111 to AC-117 | USER-10 |
| UAT-11 | Favourites and duplicate (new) | FR-20, FR-22; BR-12; AC-98 to AC-110 | USER-11, USER-3A |

### UAT-01 — Complete money journey with explicit balances (revised from Lab 6)

**Purpose:** a new user records an opening balance, a salary, a split card purchase and a partial card repayment; every balance and total matches. **Changes from Lab 6:** forms are on the Accounts and Record screens; dates moved to December 2026; money format.

| After step | Action | Cash total | You owe | Income | Expenses |
| --- | --- | --- | --- | --- | --- |
| 3 | Opening balance 10,000 | 10,000.00 | 0.00 | 0.00 (not income) | 0.00 |
| 4 | Salary received 30,000 | 40,000.00 | 0.00 | 30,000.00 | 0.00 |
| 5 | Card purchase 1,500 = Dining 600 + Groceries 900 | 40,000.00 | 1,500.00 | 30,000.00 | 1,500.00 |
| 6 | Repay 1,000 from Bank Account to Credit Card | 39,000.00 | 500.00 | 30,000.00 | 1,500.00 (repayment is not expense) |

| # | Action | Expected result |
| --- | --- | --- |
| 1 | Login page → **Create a new account**. Name `UAT One`, email USER-1, your password → **Create account**. | "Account created successfully. Please sign in." and the Sign in form. |
| 2 | Sign in as USER-1. | Top bar: `UAT One` `USER`. Overview cards Cash total, Owed to you, You owe, Income, Expenses all `0.00`. |
| 3 | **Accounts** → card **Opening balance**: Opening balance account `Bank Account`, amount `10000`, date `2026-12-01` → **Save balance**. | "Opening balance saved." Bank Account row: Opening balance `10,000.00`, **Current balance `10,000.00`**, As of date `2026-12-01`. |
| 4 | **Record** → tab **Receive**: Amount `30000`, Date `2026-12-02`, Receiving account `Bank Account`, Line 1 type `Income`, Line 1 account `Salary`, Line 1 amount empty → **Record received money**. | "Money received successfully." |
| 5 | Tab **Payment**: Payment total amount `1500`, Payment date `2026-12-03`, Source account `Credit Card`; Line 1 `Expense` / `Dining` / `600`; **Add line**; Line 2 `Expense` / `Groceries` / `900`. Check the line under the lines, then **Record payment**. | Before saving: "Allocated 1,500.00 of 1,500.00". After: "Payment recorded successfully." |
| 6 | Tab **Repay**: Repayment amount `1000`, Repayment date `2026-12-04`, Source cash account `Bank Account`, Loan-taken destination `Credit Card` → **Record repayment**. | "Repayment recorded successfully." |
| 7 | **Overview**. | Cash total **39,000.00**, Owed to you 0.00, You owe **500.00**, Income **30,000.00**, Expenses **1,500.00**. |
| 8 | **Accounts**, then **History**. | Current balance: Bank Account `39,000.00`, Credit Card `−500.00`. History "3 transactions", newest first: 2026-12-04 Payment/charge · Repayment · Bank Account → Credit Card · 1,000.00; 2026-12-03 Payment/charge · Expense · Credit Card → Dining → Groceries · 1,500.00; 2026-12-02 Received money · Income · Salary → Bank Account · 30,000.00. |

Do not log out; continue with UAT-04.

### UAT-02 — Allocation lines must equal the total (revised from Lab 6)

**Purpose:** a purchase whose lines do not add up to the total is rejected by the server and nothing is stored. **Preconditions:** USER-2 registered and signed in. All steps on **Record → Payment** with Source account `Credit Card`, date `2026-12-03`.

| # | Action | Expected result |
| --- | --- | --- |
| 1 | Total `1500`; Line 1 Expense/Dining/`600`; Add line; Line 2 Expense/Groceries/`800` (lines = 1,400) → **Record payment**. | The form shows "Allocated 1,400.00 of 1,500.00". After submit: red alert "Allocation total must equal the transaction total." |
| 2 | Boundary: change Line 2 to `899.99` (lines = 1,499.99) → **Record payment**. | Same red alert. |
| 3 | Console helper, then `await api("GET", "/api/transactions")`. | `200 []` — nothing stored. |
| 4 | Reload, open **Overview**. | Still signed in; You owe 0.00, Expenses 0.00. |
| 5 | Control: total `1500`, Dining `600`, Groceries `900` → **Record payment**. | "Payment recorded successfully." Overview: You owe 1,500.00, Expenses 1,500.00; History "1 transaction". |

### UAT-03 — Another user's data and Administrator access are refused (revised and extended)

**Purpose:** a user cannot read, change, star or use another user's accounts or transactions, and an Administrator cannot read any financial data, including the new search, favourites, category and report endpoints. Refusals return no private data and change nothing. **Preconditions:** two tabs.

| # | Tab and user | Action | Expected result |
| --- | --- | --- | --- |
| 1 | Tab 1, USER-3B | Register, sign in. Record → Payment: Credit Card, total `1500`, date `2026-12-03`, Dining `600` + Groceries `900`. | You owe 1,500.00, 1 history row. |
| 2 | Tab 1, USER-3B | Console helper; `await api("GET", "/api/accounts")` and `await api("GET", "/api/transactions")`. Write down **B_BANK**, **B_CARD** and the transaction id **B_TX**. | 200, 5 accounts and 1 transaction. |
| 3 | Tab 2, USER-3A | Register, sign in, console helper, `await api("GET", "/api/accounts")`. Write down **A_BANK** and **A_SALARY**. | 200 with A's own 5 accounts; none of B's ids. |
| 4 | Tab 2, USER-3A | `await api("GET", "/api/accounts/B_BANK")` | `403 {"error":"Account access is not allowed."}` |
| 5 | Tab 2, USER-3A | `await api("GET", "/api/transactions/B_TX")` | `403 {"error":"Transaction access is not allowed."}` |
| 6 | Tab 2, USER-3A | `await api("POST", "/api/transactions/repayment", { totalAmount: "100", date: "2026-12-05", sourceAccountId: A_BANK, receivingAccountId: B_CARD })` | `403 {"error":"Loan-taken account access is not allowed."}` (Lab 6 text was "Credit-card account…"; renamed in Sprint 2 when repayments were extended to every loan taken.) |
| 7 | Tab 2, USER-3A | `await api("POST", "/api/transactions/receive", { totalAmount: "100", date: "2026-12-05", receivingAccountId: B_BANK, allocations: [{ accountId: A_SALARY, allocationType: "INCOME", amount: "100" }] })` | `403 {"error":"Receiving account access is not allowed."}` |
| 8 | Tab 2, USER-3A | Change, delete and star B's transaction: `await api("PATCH", "/api/transactions/B_TX", { totalAmount: "1", date: "2026-12-03", sourceAccountId: B_CARD, allocations: [] })`, then `await api("DELETE", "/api/transactions/B_TX")`, then `await api("PUT", "/api/transactions/B_TX/favorite")`. | Each `403 {"error":"Transaction access is not allowed."}` |
| 9 | Tab 2, USER-3A | `await api("GET", "/api/transactions/search")` | `200` with `"items":[]` and `"total":0` — B's transaction is not found. |
| 10 | Tab 2, USER-3A | Reload; Overview, History and **Reports**. | All 0.00; "No transactions yet."; Reports shows the empty states. Nothing recorded for A. |
| 11 | Tab 1, USER-3B | Reload; History, then **Favorites** tab. | Still exactly 1 transaction (1,500.00, Dining 600 + Groceries 900); Favorites empty. B's data unchanged. |
| 12 | Tab 2 | Log out. Sign in as ADMIN-01. | **User administration** screen (Name, Email, Role, Status). No navigation bar, cards, accounts or history. |
| 13 | Tab 2, ADMIN-01 | Console helper; `"GET"` each of: `/api/accounts`, `/api/transactions`, `/api/summaries`, `/api/summaries/balances`, `/api/transactions/B_TX`, `/api/transactions/search`, `/api/transactions/favorites`, `/api/summaries/categories?from=2026-12-01&to=2026-12-31`, `/api/summaries/report?from=2026-07&to=2026-12`. | Each `403 {"error":"User access is required."}` and no financial data. |
| 14 | Tab 2, ADMIN-01 | Control: `await api("GET", "/api/admin/users")`. | 200 with users (id, name, email, role, enabled). No `passwordHash` anywhere. |

Keep USER-3A for UAT-11 step 10.

### UAT-04 — Saved data survives reload, logout and sign-in (revised)

**Preconditions:** UAT-01 done with USER-1, still signed in.

| # | Action | Expected result |
| --- | --- | --- |
| 1 | Reload (F5). | Still signed in as UAT One. Cash total 39,000.00, You owe 500.00, Income 30,000.00, Expenses 1,500.00. History 3 rows as in UAT-01 step 8. |
| 2 | Console: `const oldToken = sessionStorage.getItem("pmels-session-token")` | No error. |
| 3 | **Log out**. | Login page. |
| 4 | Console: `await fetch("/api/accounts", { headers: { Authorization: "Bearer " + oldToken } }).then(async r => console.log(r.status, await r.text()))` | `401 {"error":"Authentication is required."}` |
| 5 | Sign in again as USER-1. | Same values as step 1. Accounts: Bank Account opening balance 10,000.00 as of 2026-12-01. History → open **Details** of the 2026-12-03 row: lines Expense · Dining · 600.00 and Expense · Groceries · 900.00. |
| 6 | Click the theme button in the top bar (moon or sun icon), then reload. | The theme switches (light ↔ dark) and stays the same after reload. Text and money stay readable in both themes. |

### UAT-05 — Disabling a user ends their access until re-enabled (steps unchanged from Lab 6)

| # | Tab and user | Action | Expected result |
| --- | --- | --- | --- |
| 1 | Tab 1, USER-5 | Register, sign in. Record → Receive `5000`, date `2026-12-02`, Bank Account, Income/Salary. Paste the helper. | Cash total 5,000.00, Income 5,000.00. |
| 2 | Tab 1, USER-5 | `await api("GET", "/api/admin/users")` | `403 {"error":"Administrator access is required."}` |
| 3 | Tab 2, ADMIN-01 | Sign in; find USER-5. | Status `Enabled`, button `Disable`. |
| 4 | Tab 2, ADMIN-01 | **Disable** on the USER-5 row only. | Status `Disabled`, button `Enable`. |
| 5 | Tab 1, USER-5 | Without reloading: `await api("GET", "/api/accounts")` | `401 {"error":"Authentication is required."}` |
| 6 | Tab 1 | Reload. | Login page. |
| 7 | Tab 1 | Sign in as USER-5, **correct** password. | "Invalid email or password." |
| 8 | Tab 1 | Wrong password; then unknown email `nobody-<yourname>@test.local`. | Both exactly "Invalid email or password." |
| 9 | Tab 2, ADMIN-01 | **Enable** USER-5. | Status `Enabled`. |
| 10 | Tab 1 | Sign in as USER-5. | Cash total 5,000.00, Income 5,000.00, 1 history row: data unchanged. |

### UAT-06 — Managing accounts and opening balances (new)

**Purpose:** a user adds, renames, archives, restores and deletes accounts under the rules, and an opening balance cannot push a cash account below zero. **Preconditions:** USER-6 signed in. Screen: **Accounts**.

| # | Action | Expected result |
| --- | --- | --- |
| 1 | **Add an account**: name `Pocket Wallet`, type `Cash`, subtype `Wallet` → **Add account**. | "Account added." New row Pocket Wallet · Cash · Wallet · Active. |
| 2 | Add `Transport`, type `Expense`, subtype `Other`. | "Account added." |
| 3 | Add `Dining`, type `Expense`, subtype `Other` (name already used). | Red alert "An account with this name already exists." No second Dining row. |
| 4 | Pencil (**Rename Transport**) → `Travel` → **Save name**. | "Account renamed." Row now `Travel`. |
| 5 | **Opening balance**: account `Pocket Wallet`, amount `500`, date `2026-12-01` → **Save balance**. | "Opening balance saved." Pocket Wallet current balance `500.00`. |
| 6 | **Record → Payment**: total `300`, date `2026-12-02`, source `Pocket Wallet`, Line 1 Expense/`Travel` → **Record payment**. Back to **Accounts**. | Pocket Wallet current balance `200.00`. |
| 7 | Opening balance for Pocket Wallet: change amount to `200` (date `2026-12-01`) → **Save balance**. | Red alert "This change would make a cash account balance negative." Pocket Wallet still opening 500.00, current 200.00. |
| 8 | Archive icon on **Pocket Wallet**. | Red alert "Only an account with a zero balance can be archived." Still Active. |
| 9 | Delete icon on **Travel** → confirm **Delete account**. | Red alert "This account has transactions. Archive it instead." Travel still listed. |
| 10 | Opening balance for Pocket Wallet: `300` → **Save balance**. | "Opening balance saved." Current balance `0.00`. |
| 11 | Archive Pocket Wallet. | "Account archived." Row disappears. Turn on **Show archived**: it reappears with an `Archived` badge. On Record → Payment, Source account does not offer Pocket Wallet. |
| 12 | (Console) `await api("POST", "/api/transactions/payment", { totalAmount: "1", date: "2026-12-03", sourceAccountId: WALLET_ID, allocations: [{ accountId: TRAVEL_ID, allocationType: "EXPENSE", amount: "1" }] })` using ids from `/api/accounts?includeArchived=true`. | `400 {"error":"This account is archived."}` |
| 13 | Accounts, Show archived on → **Restore Pocket Wallet**. | "Account restored." Status Active. |
| 14 | Add `Spare` (Expense/Other), then delete it → **Delete account**. | "Account deleted." Row gone. |

### UAT-07 — Loans given and taken (new)

**Purpose:** lending and borrowing change what is owed and the cash balance, but never income or expenses; a loan given cannot be over-repaid. **Preconditions:** USER-7 signed in.

| # | Action | Expected result |
| --- | --- | --- |
| 1 | **Accounts**: add `Loan to Niran` (Loan given/Other) and `Loan from Aunt` (Loan taken/Other). Opening balance Bank Account `5000`, `2026-12-01`. | Both added; Bank Account current 5,000.00. |
| 2 | **Record → Payment**: total `2000`, date `2026-12-02`, source `Bank Account`, Line 1 type `Loan given`, account `Loan to Niran` → **Record payment**. | Overview: Cash total **3,000.00**, Owed to you **2,000.00**, Expenses **0.00**. |
| 3 | **Loans** → Loans given → **Record repayment** for Loan to Niran. It opens Record → Receive with Line 1 = Repayment of a loan given / Loan to Niran. Amount `500`, date `2026-12-03`, Receiving account `Bank Account` → **Record received money**. | "Money received successfully." Loans: Owed to you `1,500.00`. Overview: Cash total 3,500.00, Income **0.00**. |
| 4 | Same again with amount `1500.01`. | Red alert "The repayment is more than the amount owed on this loan." Owed to you still 1,500.00. |
| 5 | **Record → Receive**: amount `3000`, date `2026-12-04`, Receiving account `Bank Account`, Line 1 type `Borrowing`, account `Loan from Aunt`. | Overview: Cash total **6,500.00**, You owe **3,000.00**, Income **0.00**. Loans taken: Loan from Aunt `3,000.00`. |
| 6 | **Loans** → **Repay** on Loan from Aunt (opens Record → Repay with the destination chosen). Amount `1000`, date `2026-12-05`, source `Bank Account` → **Record repayment**. | "Repayment recorded successfully." Loan from Aunt `2,000.00`. Cash total 5,500.00, Expenses **0.00**. |
| 7 | History. | 4 transactions; Income and Expenses on Overview are still 0.00. |

### UAT-08 — Transfers and the no-overdraft rule (new)

**Purpose:** transfers move money between own cash accounts without counting as income or expense, and no Cash outflow may take an account below zero (exactly zero is allowed). **Preconditions:** USER-8 signed in; Accounts: add `Pocket Wallet` (Cash/Wallet); Bank Account opening balance `1000` on `2026-12-01`.

| # | Action | Expected result |
| --- | --- | --- |
| 1 | **Record → Transfer**: From `Bank Account`, To `Pocket Wallet`, amount `400`, date `2026-12-02` → **Record transfer**. | "Transfer recorded successfully." Accounts: Bank 600.00, Wallet 400.00. Overview: Cash total 1,000.00, Income 0.00, Expenses 0.00. |
| 2 | Transfer, From Bank Account: open the **To account** list. | Bank Account is not offered as a destination. |
| 3 | Transfer Bank Account → Pocket Wallet `600.01`. | Red alert "Insufficient balance in the source cash account." Balances unchanged. |
| 4 | **Payment** from `Pocket Wallet`, total `400.01`, Line 1 Expense/Dining. | Same red alert. Wallet still 400.00. |
| 5 | **Payment** from `Credit Card`, total `2000`, Expense/Groceries. | "Payment recorded successfully." You owe 2,000.00 (no limit on a loan taken, DEC-4). |
| 6 | **Repay**: `600.01` from Bank Account to Credit Card. | Red alert "Insufficient bank balance for this repayment." |
| 7 | Transfer exactly `600` Bank Account → Pocket Wallet, date `2026-12-04`. | Accepted. Bank Account **0.00**, Pocket Wallet **1,000.00**, Credit Card −2,000.00. |
| 8 | History. | Exactly 3 transactions: the rejected steps stored nothing. |

### UAT-09 — Correcting and finding transactions (new)

**Purpose:** a user can edit and delete their transactions, balances follow, an edit that would overdraw cash is refused, and filters find the right rows. **Preconditions:** USER-9 signed in; Bank Account opening `2000` on `2026-12-01`. Record three payments from **Bank Account** (one line each):

| Payment | Total | Date | Line 1 | Note |
| --- | --- | --- | --- | --- |
| P1 | 250 | 2026-12-02 | Expense / Dining | `Lunch with team` |
| P2 | 800 | 2026-12-03 | Expense / Groceries | `Weekly market` |
| P3 | 450 | 2026-12-04 | Expense / Dining | `Dinner` |

| # | Action | Expected result |
| --- | --- | --- |
| 1 | Overview. | Cash total 500.00, Expenses 1,500.00. |
| 2 | **History** → pencil (**Edit transaction**) on P2 → total and Line 1 amount `900` → **Save changes**. | "Transaction updated." P2 shows 900.00. Cash total **400.00**, Expenses **1,600.00**. |
| 3 | Edit P2 again: total and line `1300.01` → **Save changes**. | Red alert "This change would make a cash account balance negative." P2 still 900.00, Cash total 400.00. |
| 4 | Trash icon on P3 → **Delete transaction**. | Confirmation "Delete this transaction? Balances will be recalculated." then "Transaction deleted." 2 transactions; Cash total **850.00**, Expenses **1,150.00**. |
| 5 | Filters: Note contains `market` → **Apply filters**. | "1 transaction": P2. |
| 6 | **Clear**; Min amount `300` → Apply. | 1 transaction: P2 (900.00). |
| 7 | Clear; From `2026-12-02`, To `2026-12-02` → Apply. | 1 transaction: P1. |
| 8 | Clear; Account `Dining` → Apply. | 1 transaction: P1. |
| 9 | Clear; Note contains `zzz` → Apply. | "No transactions match these filters." |
| 10 | Clear; Min amount `500`, Max amount `100` → Apply. | Red alert "The minimum amount must not be above the maximum amount." |

### UAT-10 — Category summaries and monthly reports (new)

**Purpose:** Reports show correct totals per category and per month; transfers and opening balances are excluded; a date correction moves an amount between months. **Preconditions:** USER-10 signed in; Accounts: add `Pocket Wallet` (Cash/Wallet); Bank Account opening `1000` on `2026-10-01`. Record, all with Bank Account:

| # | Form | Amount | Date | Line 1 |
| --- | --- | --- | --- | --- |
| R1 | Receive | 20000 | 2026-10-25 | Income / Salary |
| R2 | Payment | 1200 | 2026-10-28 | Expense / Groceries |
| R3 | Payment | 300 | 2026-10-31 | Expense / Dining |
| R4 | Payment | 500 | 2026-11-10 | Expense / Dining |
| R5 | Receive | 20000 | 2026-12-01 | Income / Salary |
| R6 | Payment | 1500 | 2026-12-02 | Expense / Groceries |
| R7 | Payment | 800 | 2026-12-03 | Expense / Dining |
| R8 | Transfer to Pocket Wallet | 1000 | 2026-12-04 | — |

| # | Action | Expected result |
| --- | --- | --- |
| 1 | **Reports**. Category card (Report period) defaults to the current month; if not, set From `2026-12-01`, To `2026-12-31` → **Apply**. | **Spending by category**: Groceries 1,500.00 (65.2%), Dining 800.00 (34.8%), Total spending **2,300.00**. **Income by category**: Salary 20,000.00, Total income 20,000.00. The 1,000.00 transfer appears nowhere. |
| 2 | **Monthly report**: From month `2026-09`, To month `2026-12` → **Apply**. | Rows: 2026-09 0.00 / 0.00 / 0.00; 2026-10 20,000.00 / 1,500.00 / 18,500.00; 2026-11 0.00 / 500.00 / **−500.00** (negative, red); 2026-12 20,000.00 / 2,300.00 / 17,700.00. **Total** 40,000.00 / 4,300.00 / 35,700.00. Category breakdown: Groceries 2,700.00, Dining 1,600.00, Salary 40,000.00. |
| 3 | **History** → edit R3, change the date `2026-10-31` → `2026-11-01` → Save changes. Back to Reports, same range → Apply. | October expenses **1,200.00** (net 18,800.00); November expenses **800.00** (net **−800.00**). Total unchanged. |
| 4 | Monthly report From `2025-01`, To `2025-03` → Apply. | "No income or spending in these months." |
| 5 | From `2024-12`, To `2026-12` (25 months) → Apply. | Red alert "A report can cover at most 24 months." From `2025-01` to `2026-12` (24 months) is accepted. |
| 6 | From `2026-12`, To `2026-09` → Apply. | Red alert "The start month must not be after the end month." |
| 7 | Category card: From `2026-12-31`, To `2026-12-01` → Apply. | Red alert "The start date must not be after the end date." |

### UAT-11 — Favourites and duplicating a transaction (new)

**Purpose:** a user stars transactions, finds them in Favorites after reload, and duplicates one as an editable draft that is only saved on Save, under the normal rules. **Preconditions:** USER-11 signed in; Accounts: add `Pocket Wallet` (Cash/Wallet); opening balances Bank Account `1000`, Pocket Wallet `100`, both `2026-12-01`. Record from Bank Account: C1 = total `120`, `2026-12-02`, Expense/Dining, note `Morning coffee`; C2 = total `650`, `2026-12-03`, Dining `250` + Groceries `400`, note `Market run`. Record from Pocket Wallet: C3 = total `100`, `2026-12-03`, Expense/Dining, note `Snack`.

| # | Action | Expected result |
| --- | --- | --- |
| 1 | **History** → star on C1 (label "Add 2026-12-02 120.00 to favorites"). | Star fills; its label becomes "Remove … from favorites". |
| 2 | Tab **Favorites**; then reload, History → Favorites again. | Exactly C1 in both cases (the star is saved on the server). |
| 3 | On C2 select **Duplicate** (copy icon). | Record screen, tab **Payment**, banner "Duplicating a transaction from 2026-12-03. Nothing is saved until you select Save." Copied: total 650, source Bank Account, Dining 250 + Groceries 400, note Market run. Date = today. |
| 4 | **Cancel duplicate**. | Banner gone. History still 3 transactions: nothing was saved. |
| 5 | Duplicate C1. Change total and Line 1 amount to `130`. | Draft shows the changes; nothing saved yet. |
| 6 | **Record payment**. | (See K-01.) History: 4 transactions; the new one is 130.00 with today's date and is **not** starred; C1 still 120.00 and starred. Cash total: 1,000 + 100 − 120 − 650 − 100 − 130 = **100.00**. |
| 7 | Duplicate C2 and **Record payment** without changes (needs 650.00; Bank Account holds 100.00). | Red alert "Insufficient balance in the source cash account." Still 4 transactions. |
| 8 | **Accounts**: archive Pocket Wallet (balance 0.00). History → Duplicate C3. | Source account is empty with "Choose an account (the original is archived)."; the form cannot be saved until you choose an account. Cancel duplicate. |
| 9 | Favorites tab → un-star C1. | "No favorites yet. Select the star on a transaction to add it." |
| 10 | Console in this tab: `await api("GET", "/api/transactions")`, write down C1's id. In the USER-3A tab: `await api("PUT", "/api/transactions/C1_ID/favorite")` and `await api("GET", "/api/transactions/C1_ID")`. | Both `403 {"error":"Transaction access is not allowed."}`. |

## 6. Recording results and reporting findings

Record one result row per case and one finding row per failure, on the day you test. We turn each finding into a GitHub Issue labelled `uat` and tell you its number.

**Result row per case:** case ID · tester name and team · date and time (UTC+7) · tested version (tag, commit, revision, script file name) · inputs used · actual result in your own words · PASS / FAIL / BLOCKED · evidence IDs · finding ID if FAIL. Write what you saw, not a copy of the expected result. BLOCKED needs a reason and is not a pass.

**Finding row:** finding ID (FUF-01, FUF-02 …) · reporter · tested version · case and step · preconditions and data (user label, ids) · steps to reproduce · expected · actual · proposed severity · evidence IDs. We reply with our triage (accepted defect, duplicate, not a defect or enhancement), the reason and the Issue number.

**Severity scale (agreed before testing)**

| Severity | Meaning for this product | Blocks acceptance? |
| --- | --- | --- |
| Critical | Wrong money movement, balance or report total; any financial data shown to another user or the Administrator; a refused operation that still changes data; sign-in bypass. | Yes — must be fixed and re-tested by you |
| Major | A journey in scope cannot be completed and there is no workaround. | Yes — must be fixed and re-tested by you |
| Minor | Wrong or missing message, stale display, layout problem; a workaround exists and stored data is correct. | No, if fixed or accepted by you as a known limitation |
| Enhancement | Behaviour outside the contracts, including section 4. | No |

**Evidence:** name files `EV-<case>-<step>_<short commit>_<HHMM>.png`, for example `EV-UAT08-03_0c9a333_1415.png`. Keep the address bar and values readable. For every refused operation, capture both the refusal and the follow-up check that nothing changed.

**Re-test after a fix:** we send you the new commit, revision and script file name, the findings fixed and the cases to re-run. Re-run those cases fully on the new version and add new result rows; do not edit the original rows.

### Results table (filled in by the UAT Team)

| Case | Tester | Date/time | Version (tag · commit · revision) | Actual result | Result | Evidence | Finding |
| --- | --- | --- | --- | --- | --- | --- | --- |
| UAT-01 | | | | | | | |
| UAT-02 | | | | | | | |
| UAT-03 | | | | | | | |
| UAT-04 | | | | | | | |
| UAT-05 | | | | | | | |
| UAT-06 | | | | | | | |
| UAT-07 | | | | | | | |
| UAT-08 | | | | | | | |
| UAT-09 | | | | | | | |
| UAT-10 | | | | | | | |
| UAT-11 | | | | | | | |

## 7. Final acceptance decision (completed by the UAT Team)

Only the UAT Team fills in this record, after the final re-test. It cannot be Accepted while a critical or major finding is open or any case is BLOCKED.

| Field | Entry |
| --- | --- |
| UAT Team | Phacharawat Eakgawatphokhin · 67070503426 · KanPhacharawat<br>Chaiyaphoom Chenchirotphiphat · 67070503410 · maneejames<br>Theme 6, Course Project Management System (CPMS) |
| Release accepted or rejected | `v3.0.0-rc` or the corrected tag; commit; Cloud Run revision |
| Cases run on this release | UAT-01 to UAT-11: PASS / FAIL / BLOCKED for each |
| Findings re-tested | Finding IDs and the version each was re-tested on |
| Decision | Accepted / Accepted with documented minor limitations / Not Accepted |
| Accepted minor limitations | Finding IDs and one-line description, or "none" |
| Signed | Name, date |

**Contact:** we message you in the agreed team chat before any deployment. Message us immediately if the URL is down or an account does not work.

## Version history

| Version | Date | Change |
| --- | --- | --- |
| 1.0 | 2026-12-05 | First final handoff: Lab 6 UAT-01 to UAT-05 revised for the Sprint 2 UI; new UAT-06 to UAT-11 for Sprints 2 and 3; known issue K-01. |
