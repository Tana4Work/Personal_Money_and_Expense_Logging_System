# Light theme screens (UI-specs.md v2.2)

Captured on 29 Nov 2026 from GREEN commit `4aa4d1e`: the built client served by the API (`STATIC_DIR`) against a sandbox PostgreSQL 16 database, Chrome headless at 1366x900 (mobile 390x844). Synthetic user "Mali Demo" (`mali.theme@test.local`), seeded through the API as in the F-15 screens.

| File | What it shows |
|---|---|
| sign-in-light.png | Sign in after selecting "Switch to light theme" (switch in the card's top-right corner) |
| overview-light.png | Overview in light |
| accounts-light.png | Accounts in light |
| record-light.png | Record → Payment in light |
| history-light.png | History in light |
| reports-light.png | Reports (F-15) in light |
| overview-dark.png | After a reload the stored light choice was kept; then "Switch to dark theme" returns to dark |
| sign-in-mobile-light.png | New browser with the device set to light and no stored choice: the app opens in light |

Checked in the same run: after a page reload `data-bs-theme` stayed `light`; with a light device preference and no stored choice the first load was `light`.
