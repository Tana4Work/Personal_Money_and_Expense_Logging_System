# Personal Money and Expense Logging System

## Stack

React 18, TypeScript, Vite 6, Bootstrap 5.3, and CSS; Node.js with Express 4 and TypeScript; PostgreSQL with Prisma 5. Authentication uses bearer session tokens and salted scrypt hashes. Tests use Vitest, React Testing Library, Supertest, and Playwright.

## Local setup

1. Install Node.js, npm, and Docker Desktop.
2. Start the PostgreSQL service used by the app and API tests:

   ```powershell
   docker compose up -d db
   ```

   Compose starts PostgreSQL 16 on `localhost:5432`; its default local database/user/password are `pmels`.
3. Copy `server/.env.example` to `server/.env`. Set `DATABASE_URL` to `postgresql://pmels:pmels@localhost:5432/pmels?schema=public`, and set `SEED_USER_PASSWORD` and `SEED_ADMIN_PASSWORD` to synthetic local values. Do not commit `.env` files or real passwords.
4. Install dependencies, apply migrations, and seed:

   ```powershell
   npm --prefix server ci
   npm --prefix client ci
   npm --prefix server run prisma:deploy
   npm --prefix server run prisma:seed
   ```

5. Run `npm --prefix server run dev` and `npm --prefix client run dev` in separate terminals, then open `http://localhost:5173`.

### Environment variables

The server and client variables read by the application are listed below. Use synthetic local values only. `server/.env.example` shows the database, port, CORS origin and optional seed-password settings; set `VITE_API_URL` only when the client needs a separately hosted API.

| Variable | Used by | Purpose |
|---|---|---|
| `DATABASE_URL` | Server/Prisma | PostgreSQL connection string. |
| `PORT` | Server | HTTP port; defaults to `3000` locally. |
| `CLIENT_ORIGIN` | Server | Browser origin allowed by CORS; defaults to `http://localhost:5173`. |
| `STATIC_DIR` | Server | Optional directory for serving the built client in the container. |
| `SEED_USER_PASSWORD` | Seed | Password for seeded synthetic user accounts; required by the seed. |
| `SEED_ADMIN_PASSWORD` | Seed | Password for the seeded Administrator; required by the seed. |
| `VITE_API_URL` | Client | Optional API base URL; leave unset for the local `/api` proxy. |
| `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB` | Docker Compose | Optional local PostgreSQL credentials/database; defaults are `pmels`. |
| `NODE_ENV` | Docker Compose | Runtime mode for the migration service; Compose defaults to `production`. |
| `SEED_DEMO_DATA` | Docker Compose, `deploy/deploy.sh` | Forwarded to the migration job; the current Prisma seed does not read this variable. |
| `SMOKE_EMAIL`, `SMOKE_PASSWORD` | GitHub `demo` environment | Set `SMOKE_EMAIL` to `smoke.user@money.local`; set the `SMOKE_PASSWORD` secret to the same private value used for `SEED_USER_PASSWORD`. |
| `GCP_PROJECT_ID`, `GCP_REGION`, `WIF_PROVIDER`, `WIF_SERVICE_ACCOUNT` | GitHub `demo` environment | Cloud deployment project, region, and keyless authentication configuration. |
| `PROJECT_ID`, `REGION`, `DRY_RUN` | `deploy/deploy.sh`, `deploy/teardown.sh` | Optional project/region values; `DRY_RUN=1` prints setup or teardown commands without running them. |
| `PROJECT_ID`, `REGION`, `IMAGE_TAG`, `SERVICE_NAME`, `MIGRATE_JOB_NAME`, `ROLLBACK` | `deploy/release.sh` | Release inputs; `PROJECT_ID`, `REGION`, and `IMAGE_TAG` are required, while the service/job names and rollback mode have defaults. |

The one-time `deploy/deploy.sh` script accepts `PROJECT_ID`, `REGION`, and `DRY_RUN`; pass `--demo` to enable its demo seed setup. `deploy/release.sh` accepts the release variables listed above.

### Docker app

To build and start PostgreSQL, migrate/seed, server, and client together:

```powershell
docker compose up --build -d
```

Open `http://localhost:5173`. Stop the stack with `docker compose down`.

### Seeded identities

The seed creates `anan.chai@money.local`, `boonmee.srisuk@money.local`, `narin.wong@money.local`, `pimchanok.dee@money.local`, and `somsak.arun@money.local` as Users, plus `system.admin@money.local` as Administrator. User accounts use `SEED_USER_PASSWORD`; the Administrator uses `SEED_ADMIN_PASSWORD` from `server/.env`. It also creates `smoke.user@money.local` as an enabled User with the standard accounts and `SEED_USER_PASSWORD`; configure the GitHub `demo` environment's `SMOKE_EMAIL` to this address and its `SMOKE_PASSWORD` secret to the same password value.

## Verify

```powershell
npm run build
npm --prefix server test
npm --prefix client test
```

The server test runner loads `server/.env.test` when present and otherwise uses `server/.env`; Prisma migrations read `server/.env`. Point both files at the same disposable local test database. Start PostgreSQL with `docker compose up -d db`, then run `npm --prefix server run prisma:deploy` and `npm --prefix server test`. Client tests do not require PostgreSQL.

## Deploy

The one-time cloud resource setup script is `bash deploy/deploy.sh --demo`. Configure the GitHub `demo` environment variables and secrets before running the deployment workflow. Routine pushes to `main` run `.github/workflows/deploy.yml`, which builds, migrates, deploys, and runs the smoke test. The release workflow requires the configured GitHub environment values and a previously provisioned cloud project.
