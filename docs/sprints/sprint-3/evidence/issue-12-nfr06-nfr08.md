# Issue #97 evidence — NFR-06 at 320 px and NFR-08 accessibility

**Date:** 2026-12-03 (Asia/Bangkok)  
**Branch:** `SP3-12-hardening`  
**Source requirements:** `docs/final-delivery.md` §12; `UI-specs.md` responsive layout and Accessibility sections.

## Method and limits

Ran the local Vite client in Microsoft Edge at a 320 × 960 CSS-pixel viewport. The browser used an in-page mock for API responses and seeded display data; no live database, deployment, or production credentials were used. Screen widths were measured from `document.documentElement.scrollWidth` and `document.body.scrollWidth` against the 320 px viewport. Wide-table wrappers were also checked for internal horizontal scrolling. Form labels, `role="alert"`, native Tab traversal, Record tab keyboard behavior, touch-target dimensions, and computed light/dark theme tokens were inspected in the browser.

## NFR-06 — 320 px screen evidence

All listed screens had document and body widths of 320 px at a 320 px viewport. Wide tables remained scrollable within their `.table-responsive` wrappers; setting the wrappers' horizontal scroll position to 100 px succeeded for Accounts, History, and Administrator.

| Screen/state | Document width | Result |
|---|---:|---|
| Sign in | 320 px | Pass |
| Sign-in error | 320 px | Pass |
| Registration | 320 px | Pass |
| Overview | 320 px | Pass |
| Accounts | 320 px | Pass; table scrolls inside card |
| Record: Payment | 320 px | Pass |
| Record: Receive | 320 px | Pass |
| Record: Transfer | 320 px | Pass |
| Record: Repay | 320 px | Pass |
| Loans | 320 px | Pass |
| History | 320 px | Pass; table scrolls inside card |
| Reports | 320 px | Pass |
| Administrator | 320 px | Pass; table scrolls inside card |

Screenshots (each captured at a 320 px viewport width):

- Sign in: [01-sign-in.png](issue-12-320px/01-sign-in.png)
- Sign-in error: [02-sign-in-error.png](issue-12-320px/02-sign-in-error.png)
- Registration: [register.png](issue-12-320px/register.png)
- Overview: [user-overview.png](issue-12-320px/user-overview.png)
- Accounts: [user-accounts.png](issue-12-320px/user-accounts.png)
- Record — Payment: [user-record.png](issue-12-320px/user-record.png)
- Record — Receive: [record-receive.png](issue-12-320px/record-receive.png)
- Record — Transfer: [record-transfer.png](issue-12-320px/record-transfer.png)
- Record — Repay: [record-repay.png](issue-12-320px/record-repay.png)
- Loans: [user-loans.png](issue-12-320px/user-loans.png)
- History: [user-history.png](issue-12-320px/user-history.png)
- Reports: [user-reports.png](issue-12-320px/user-reports.png)
- Administrator: [admin.png](issue-12-320px/admin.png)

## NFR-08 — accessibility evidence

- **Visible labels:** all 48 distinct visible form controls (inputs, selects, and textareas) checked across Sign in, Register, Accounts, the four Record forms, History, and Reports had associated visible `<label>` elements. No visible buttons lacked text or an accessible name.
- **Announced error:** invalid sign-in data displayed “Invalid email or password.” in a visible element with `role="alert"` (see `02-sign-in-error.png`).
- **Keyboard order:** native Tab traversal matched the visible form-control order on all 11 forms checked: Sign in, Register, both Accounts forms, all four Record forms, History, and both Reports forms. The Record tablist changed selection and focus from Payment to Receive on ArrowRight.
- **Touch targets:** all audited interactive controls met the UI spec's 44 × 44 px mobile target by their own size or their associated clickable label. The archived-account switch's visible input is 32 × 16 px, and its associated clickable label region is 89 × 51 px. The other previously undersized fields, Record tabs, brand link, theme toggle, and icon buttons now meet the minimum dimensions.
- **Theme tokens:** computed light and dark values matched `client/src/theme.css` and the corresponding `UI-specs.md` v2.2 tokens. The spec lists text contrast of at least 4.5:1 and UI indicators of at least 3:1 for these tokens. This check compared computed token values with the documented values; it did not independently measure every rendered component/state.

### Computed theme token sample

| Token | Light | Dark |
|---|---|---|
| Background | `#f6f7f9` | `#202124` |
| Surface | `#ffffff` | `#2a2b2e` |
| Raised surface | `#eef0f3` | `#323336` |
| Text | `#1f2328` | `#f0f0f0` |
| Muted text | `#5a6270` | `#9aa0a6` |
| Primary text | `#00785b` | `#2bc79c` |
| Indicator | `#00785b` | `#00a67e` |

## Verification

- `cd client; npm.cmd test` — PASS: 4 test files, 27 tests.
- `cd client; npm.cmd run build` — PASS: TypeScript and Vite production build.
- `git diff --check` — PASS.
- No backend tests were run; this change only adjusts client styling.

Both requested checks passed in this local run. The browser used mocked API data, so these screenshots and checks do not verify live server or deployment behavior.
