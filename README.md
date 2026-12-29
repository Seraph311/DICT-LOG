# DICT Camarines Norte — Logsheet Web Application

An academic capstone prototype that modernizes the DICT Camarines Norte Provincial
Office visitor logsheet and its separate Online Client Satisfaction Measurement (CSM)
survey into one web application.

- The existing system is a Google Sheets visitor logsheet (Form, Data, and Dashboard
  sheets with a Save button) plus a separate Google Form named **DICT Online Client
  Satisfaction Measurement**.
- This repository contains the working prototype: a React front end, a Node.js/Express
  REST API, and a PostgreSQL database.
- The system was deployed **side by side** with DICT's existing logsheet from
  **November 26, 2026 to December 13, 2026**. It did not replace DICT's production
  system; the DICT logsheet remained the official record. See the
  [Documentation Repository](../se_doc/README.md) for the deployment record.

## Implemented features

Only features that exist in the code are listed here.

### Public / visitor-facing

- Public landing page (`/`) with **Time In** and **Time Out** actions.
- Public visitor Time In form with client and server validation: date is set to today
  in Asia/Manila, time in is recorded by the server, and client-supplied `time_in` is
  rejected. Fields: name, gender, purpose, optional purpose description for `Others`,
  and Philippine mobile contact number.
- Public Time Out checks for an open visit by matching name and contact number for
  today, then issues a 15-minute signed checkout token held in client memory. The
  visitor must complete the CSM survey to record Time Out; the CSM response and Time
  Out are saved in one database transaction.
- Standalone public CSM survey (`/survey`) with date, age group (including `Other`),
  sex, gender (including `Other`), region of residence, type of service, office,
  and optional comment. The survey displays the confidentiality notice and contact
  points. Email is not collected.
- Server-side honeypot validation for the public visitor and CSM endpoints.

### Staff and administrator

- Session login with bcrypt password hashes and an httpOnly JWT cookie; roles are
  `front_desk` and `administrator`. The legacy `reviewer` role was removed by
  migration `011_remove_reviewer_role.sql`.
- Front desk and administrators can create, search/filter/paginate, edit, and void
  visitor logs (voiding keeps the record and prevents further edits). Front desk
  entries are dated today; only administrators can backdate a visit or correct
  `time_in` / `time_out`. Staff can close an open visit without a survey only by
  entering a reason.
- Administrator dashboard: monthly visitor summary (total, male, female, today),
  range analytics by purpose, day, month, and gender, CSM summaries by service type,
  office, age group, region, sex, and gender, CSM comments list, and a weekly
  forecast view (the API also supports monthly granularity).
- CSV and PDF summary exports containing aggregate data only (no names, contact
  numbers, or CSM comment text). Spreadsheet-formula prefixes are neutralized.
- Administrator user management: list, create, update role/active status, and reset
  password (API). Lookup management for purposes, offices, and regions. Audit log
  viewer. Legacy CSV dry run and confirm import for visitors and CSM responses with
  duplicate detection, column mapping, and rejected-row CSV download.

### Not implemented

- No production deployment, no production data, and no integration with DICT's
  official systems.
- No self-service password change UI, no password-reset UI (the API endpoint exists),
  no CSM response edit/delete, and no public read/update/delete endpoints for visitor
  records.
- No Dockerfile, CI pipeline, or automated cloud deployment configuration.

## Tech stack

Versions are the ranges declared in the `package.json` files at the time of writing.

| Layer | Technology | Version |
| --- | --- | --- |
| Front end | React | `^19.3.1` |
| Front end | React DOM | `^19.3.1` |
| Front end | React Router DOM | `^7.18.5` |
| Front end | Recharts | `^3.10.1` |
| Front end build | Vite | `^8.3.8` |
| Front end build | `@vitejs/plugin-react` | `^6.3.0` |
| Back end | Node.js | v24.21.0 in the current environment (no `engines` field) |
| Back end | Express | `^5.3.0` |
| Back end | PostgreSQL client (`pg`) | `^8.23.1` |
| Back end | Zod | `^4.6.7` |
| Back end | bcrypt | `^6.0.0` |
| Back end | jsonwebtoken | `^9.0.3` |
| Back end | cookie-parser | `^1.4.7` |
| Back end | cors | `^2.8.6` |
| Back end | helmet | `^8.3.0` |
| Back end | express-rate-limit | `^8.7.4` |
| Back end | multer | `^2.5.0` |
| Back end | pdfkit | `^0.20.2` |
| Back end | dotenv | `^18.0.10` |
| Database | PostgreSQL | 16.15 in the current environment |
| Tests | Vitest | `^5.1.0` |
| Tests | Supertest | `^7.3.2` |
| Tests | pdf-parse | `^2.4.5` |
| Dev tooling | concurrently | `^10.0.7` |

## Repository structure

```text
se/
  frontend/                 React app (Vite)
    src/                    Pages, components, auth, validation helpers
    index.html
    package.json
    vite.config.js
  backend/                  Express REST API
    src/
      routes/               auth, visitors, checkout, csm, dashboard, forecast,
                            export, import, admin, lookups
      middleware/           JWT cookie authentication and role checks
      validation/           Zod request validation
      import/               CSV parsing and legacy column mapping
      lib/                  audit writer, HTTP errors, validation helper
      db/                   PostgreSQL pool
      forecast.js           Moving-average + weekday-seasonality forecast
      app.js, server.js, config.js
    scripts/migrate.js      Migration runner with checksum tracking
    package.json
    vitest.config.js
  database/
    schema.sql              Schema snapshot generated from migrations 001-012
    migrations/             Plain SQL migrations
    seeds/seed.js           Synthetic development seed (refuses production)
  tests/
    app.test.js             Vitest/Supertest API and integration tests
    run-tests.js            Creates an isolated temporary database and runs tests
    verification/           Manual verification scripts (dashboard, export, forecast)
    fixtures/sample-data/   Synthetic CSV import fixtures
  scripts/
    setup.sh                Install, check .env, migrate, seed
    seed.sh                 Seed synthetic development data
    backup.js               pg_dump backup helper
  docs/
    README.md               Pointer to the Documentation Repository
    TEST_RESULTS.md         Historical test record from 2026-11-25
  .env.example              Placeholder environment variables
  .gitignore
  package.json              npm workspaces root
  README.md
```

## Prerequisites

- Node.js 20 or newer and npm (current environment: Node v24.21.0, npm 11.19.0)
- PostgreSQL 14 or newer (current environment: PostgreSQL 16.15)
- A PostgreSQL role that can create databases for the isolated test run

## Setup

1. Clone the repository and enter it:

   ```bash
   git clone git@github.com:Seraph311/DICT-LOG.git
   cd DICT-LOG
   ```

2. Install dependencies from the repository root:

   ```bash
   npm install
   ```

3. Create the database (adjust the name if you change `DATABASE_NAME`/`DATABASE_URL`):

   ```bash
   createdb dict_logsheet
   ```

4. Configure the environment:

   ```bash
   cp .env.example .env
   ```

   Edit `.env` and set a long random `JWT_SECRET` (32+ characters). Choose one
   database connection mode: `DATABASE_URL` for TCP, or `DATABASE_SOCKET` /
   `DATABASE_NAME` / `DATABASE_USER` for local peer authentication. Set
   `CLIENT_ORIGIN` to the front-end origin and `TRUST_PROXY` to match the deployment
   topology (`false` when not behind a trusted proxy).

5. Apply migrations (recommended; the migration runner tracks checksums):

   ```bash
   npm run migrate
   ```

   `database/schema.sql` is a reference snapshot of the final schema and can be used
   for a manual database setup with `psql -d dict_logsheet -f database/schema.sql`
   instead of the migration runner. Do not apply both to the same fresh database.

6. Seed synthetic development data:

   ```bash
   npm run seed
   ```

   The seed creates lookup values, synthetic demo users, 300 synthetic visitor logs
   (including 3 open visits for today), and 150 synthetic CSM responses. It refuses
   to run when `NODE_ENV=production`.

7. Run the backend and frontend:

   ```bash
   npm run dev
   ```

   - Front end: <http://localhost:5173>
   - API: <http://localhost:4000> (health check: `GET /api/health`)

   `scripts/setup.sh` is a convenience wrapper for steps 2, 4-6.

### Environment variables

All variables read by the code are listed in `.env.example`:

| Variable | Purpose |
| --- | --- |
| `PORT` | API port (default `4000`) |
| `CLIENT_ORIGIN` | Allowed CORS origin (default `http://localhost:5173`) |
| `NODE_ENV` | `development`, `test`, or `production` |
| `TRUST_PROXY` | Express `trust proxy` setting (default `loopback`) |
| `JWT_SECRET` | Required signing secret, minimum 32 characters |
| `DATABASE_URL` | PostgreSQL TCP connection string (takes precedence) |
| `DATABASE_SOCKET` | Local PostgreSQL socket directory (default `/run/postgresql`) |
| `DATABASE_NAME` | Database name for socket mode (default `dict_logsheet`) |
| `DATABASE_USER` | Database user for socket mode (defaults to OS user) |
| `SEED_DEMO_PASSWORD` | Password for synthetic demo accounts (development only) |
| `API_ORIGIN` | Optional base URL for the verification scripts |

## Development accounts (synthetic, development only)

Created by `database/seeds/seed.js`. The seed script refuses to run with
`NODE_ENV=production`. Override the shared password with `SEED_DEMO_PASSWORD`.

| Username | Role | Default password |
| --- | --- | --- |
| `frontdesk` | `front_desk` | `Demo#2026` |
| `admin` | `administrator` | `Demo#2026` |

## Scripts

Run these from the repository root.

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start API and front end together |
| `npm run dev:backend` | API only (`node --watch`) |
| `npm run dev:frontend` | Vite front end only |
| `npm run migrate` | Apply pending SQL migrations |
| `npm run seed` | Seed lookups, synthetic users, visitors, and CSM responses |
| `npm run build` | Production build of the front end |
| `npm start` | Start the API with `node` |
| `npm run backup` | Create a `pg_dump` backup in `backups/` |
| `npm test` | Run the isolated Vitest/Supertest suite in a temporary database |
| `npm run verify:forecast` | Hand-computed forecast check (no database needed) |
| `npm run verify:dashboard` | Compare dashboard API with independent SQL (needs a running API and seeded DB) |
| `npm run verify:export` | Check CSV/PDF export privacy and access (needs a running API and seeded DB) |

Verification scripts use the configured development database and API; the automated
test suite uses a separate temporary database and never modifies development data.

## Testing

```bash
npm test
```

`tests/run-tests.js` creates an isolated temporary PostgreSQL database, runs all
migrations and the synthetic seed, executes the Vitest/Supertest suite, and drops
the temporary database. Current results are recorded in
[`../se_doc/07_testing/test_results.md`](../se_doc/07_testing/test_results.md).

## Deployment notes

- The system is an academic prototype. It was run **side by side** with DICT's
  existing Google Sheets logsheet from **November 26, 2026 to December 13, 2026**
  because it could not replace DICT's production system.
- During that period a DICT employee filled out the official logsheet. While the
  information was being entered, the team asked each visitor for consent to record
  it in the new system and entered it only when the visitor consented. The DICT
  logsheet remained the official record.
- No container, process-manager, reverse-proxy, TLS, or CI configuration is included
  in this repository. In production, serve the built front end (`frontend/dist`) and
  run the API behind a trusted reverse proxy with `NODE_ENV=production`, a strong
  `JWT_SECRET`, an explicit `CLIENT_ORIGIN`, and an appropriate `TRUST_PROXY`.
- Exact deployment visitor count and deployment evidence are tracked (with TODOs
  where still needed) in the Documentation Repository.

## Privacy note

This repository contains **synthetic data only**. Do not commit production data,
real visitor records, real CSM responses, `.env` files, passwords, tokens, or
private keys. `tests/fixtures/sample-data/` and `database/seeds/seed.js` use
fabricated names, contact numbers, and comments. Reports and exports are designed
to contain aggregates only; contact numbers remain server-side except for
authenticated staff visitor-log views.

## Documentation

The full project documentation is maintained in the sibling Documentation
Repository: [[`../se_doc/README.md`](../se_doc/README.md).](https://github.com/Seraph311/DICT-LOG-DOCUMENTS)

## Project team

- TODO: Group member names and roles (to be supplied by the team)
- TODO: Course, adviser, and institution details (to be supplied by the team)

## License

- TODO: License choice (to be supplied by the team). No `LICENSE` file is currently
  included.
