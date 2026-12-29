# Tests

- `run-tests.js` — `npm test` entry point. Creates an isolated temporary PostgreSQL
  database, applies migrations and the synthetic seed, runs Vitest, then removes
  the temporary database.
- `app.test.js` — Vitest/Supertest API, role, checkout, import, audit, dashboard, and
  export tests. Uses synthetic data and sample inputs created inside the test.
- `verification/` — manual verification scripts:
  - `verify-forecast.js` — hand-computed forecast check (no database/server needed).
  - `verify-dashboard.js` — compares dashboard API output with independent SQL.
  - `verify-export.js` — checks CSV/PDF export privacy, positive controls, access
    statuses, and audit rows.
- `fixtures/sample-data/` — synthetic CSV fixtures for legacy import tests and
  manual import checks. All names, numbers, and email addresses are fabricated.

The automated suite never modifies the development database. The verification
scripts use the configured development database and a running API.
