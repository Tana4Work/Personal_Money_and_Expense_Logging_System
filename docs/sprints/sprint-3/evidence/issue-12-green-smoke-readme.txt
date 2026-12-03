Issue 12 / GitHub Issue #97 — TD-04 and README GREEN verification
Date: 2026-12-03
Branch: SP3-12-hardening (base sprint3-staging at 7aeaf33)

Implementation
- The Prisma seed creates an enabled synthetic User at smoke.user@money.local,
  hashes the same SEED_USER_PASSWORD used by the seeded user accounts, and
  provisions the standard accounts idempotently.
- The deployment smoke test requires SMOKE_EMAIL and SMOKE_PASSWORD, logs in,
  checks /api/auth/me and /api/summaries, and logs out. Missing credentials fail
  instead of silently skipping the authenticated checks.
- The deploy workflow validates both settings before deploying and records
  PASS login in its deployment summary.
- README setup commands, seeded identities and runtime/deployment environment
  variables were refreshed.

Local verification
- `cd server; npm.cmd test`
  PASS: 22 test files, 112 tests.
- `cd client; npm.cmd test`
  PASS: 4 test files, 27 tests.
- `cd server; npm.cmd run build`
  PASS: TypeScript build.
- `cd client; npm.cmd run build`
  PASS: TypeScript and Vite production build.
- `python -m unittest discover -s deploy/tests -p test_smoke.py`
  PASS: 4 tests.
- `bash deploy/tests/test_deploy_stub.sh`
  PASS: first run, rerun, partial setup, migration failure, demo setup and dry run.
- `bash deploy/tests/test_release_stub.sh`
  PASS: normal release, rollback, image/migration failure gates and invalid tag.
  On this Windows checkout the shell tests were run against LF-normalized
  temporary copies; the checked-out scripts use CRLF, which the system Bash
  launcher could not parse. Repository files were not line-ending converted.
- `git diff --check`
  PASS.

GitHub configuration and external records
- GitHub `demo` environment variable SMOKE_EMAIL is set to
  smoke.user@money.local.
- `gh secret list --env demo` returned no secrets. SMOKE_PASSWORD is not set;
  its value must be entered privately and match the Secret Manager seed user
  password. No password value is stored in this file or the repository.
- PR #73 and PR #88 review bodies were updated to remove their template
  placeholders using the recorded CI results.
- Issue #91 was updated with verified PR/CI/release/deployment identifiers.
  The separate local-native test result, the teammate's required specific
  release review, and the nine manual post-deployment result/time entries were
  not found in the available records and remain unchecked. The old deployment
  run 46153392822 reported `SKIP login` because smoke credentials were absent.

Not verified by this change
- No deployment was run for this branch, so the new authenticated smoke path
  has not been exercised against Cloud Run.
- The screenshot-based 320 px and accessibility checks are assigned separately
  in the Issue #97 contract and are not represented as complete here.
