# Database

- `migrations/` — plain SQL migrations applied in filename order by
  `backend/scripts/migrate.js` (`npm run migrate`). The runner records a SHA-256
  checksum for every applied migration in `schema_migrations` and refuses to run if
  an applied migration file changes.
- `schema.sql` — a `pg_dump --schema-only` snapshot of the schema produced by
  migrations 001–012. It is a reference/manual-setup snapshot, not the migration
  source of truth.
- `seeds/seed.js` — idempotent synthetic development seed run by `npm run seed`.
  It refuses to run when `NODE_ENV=production` and uses only fabricated names,
  contact numbers, and comments.

Migrations are the supported setup path. Do not apply `schema.sql` and the
migrations to the same fresh database.

No production data, real visitor records, or real CSM responses belong in this
repository.
