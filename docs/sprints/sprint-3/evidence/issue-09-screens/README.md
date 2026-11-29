# Issue 09 F-16 screens (History favourites)

Captured on 29 Nov 2026 from GREEN commit `77014e0`: the built client served by the API (`STATIC_DIR`) against a sandbox PostgreSQL 16 database (all migrations applied), Chrome headless at 1366x1200. Synthetic user "Mali Demo" (`mali.theme@test.local`), seeded through the API.

| File | What it shows |
|---|---|
| history-stars.png | All tab after starring the 12 Nov Utilities payment and the 4 Nov salary (filled stars, `aria-pressed="true"`) |
| history-favorites.png | Favorites tab: the two favourites, newest favourite first, without the search filters |

Checked in the same run: after a page reload the Favorites tab still lists both (stored in the database).
