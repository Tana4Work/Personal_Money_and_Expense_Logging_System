# Issue 08 F-15 screens (Reports, UI-specs.md "Reports")

Captured on 29 Nov 2026 from GREEN commit `3847b81`: the built client served by the API (`STATIC_DIR`) against a sandbox PostgreSQL 16 database, Chrome headless at 1366x900 (mobile: 390x844). The default range is the current month on the device (1–30 Nov 2026).
All data is synthetic: user "Mali Demo" (`mali.f15@test.local`), seeded through the API with an opening balance, salary 30,000, freelance 4,500, a card purchase split Dining 800 / Groceries 1,200, Utilities 1,450, Transport 640 and a card repayment 2,000. The repayment does not appear in any category (BR-03).

| File | Screen |
|---|---|
| reports.png | Reports: spending by category with share, income by category, totals (AC-97-UI) |
| reports-mobile.png | The same at 390 px wide |
