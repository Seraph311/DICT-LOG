# DICT Logsheet Web Application (academic prototype)

## Goal
Replace a Google Sheets visitor logsheet and a separate Google Form (Online Client
Satisfaction Measurement, CSM) for DICT Camarines Norte Provincial Office with one
web app. Keep EVERY existing field and function, then add validation, roles, audit
log, analytics, forecast, export, and import.

## Stack
- Frontend: React (Vite) + Recharts, plain CSS or Tailwind
- Backend: Node.js + Express REST API (/api/...), zod for validation
- DB: PostgreSQL with plain SQL migrations in /database/migrations (use `pg`)
- Auth: bcrypt password hashes, JWT in httpOnly cookie, role middleware
- Security: helmet, cors config, express-rate-limit, parameterized queries only
- Monorepo: /frontend, /backend, /database, /tests, .env.example, README.md

## Roles
front_desk (log/search/edit/void visitors; close open visits with a reason),
administrator (everything + dashboards, CSM aggregates/comments, forecast, export,
users, lookups, import, audit log, visit date/time corrections).

## Data entities
users, visitor_logs, csm_responses, lookup lists (purposes, offices external/internal,
regions, age_groups), audit_log, import_batches.
- visitor_logs: id, visit_date, name, gender, purpose, purpose_other, contact_number,
  created_by, created_at, updated_at, voided (boolean), time_in, time_out,
  time_out_by, survey_completed, close_reason. Void, never hard-delete. Legacy and
  imported rows may have null times.
- csm_responses: id, response_date, age_group, sex, gender, region,
  service_type, office, created_at. Never link a CSM response to a visitor log.
- audit_log: write a row for every create, edit, void, import, export.

## Existing-system fields (must be preserved exactly)
Visitor form: Date (defaults to today), Name (required), Gender (Male, Female,
optional Others), Purpose (PSA Appointment, eGovPH app Assistance, NBI Appointment,
SSS assistance, Others + short description), Contact number (PH mobile format
09XXXXXXXXX or +639XXXXXXXXX). One Save action (Enter also submits). No
"click outside the textbox" requirement.
Dashboard: month selector -> total, male, female, today's visitors.
CSM: Date, Age (18-25, 26-35, 36-45, 46-60, 60 and above (60 pataas)),
Sex (Male, Female, Prefer not to say), Gender (Masculine, Feminine, Non-Binary,
Prefer Not to Say, Other), Region (all 17 PH regions), Type of service
(External/Serbisyong Panlabas or Internal/Serbisyong Panloob), Office:
 External: Cybersecurity Bureau; Government Digital Transformation Bureau; ICT Literacy
 and Competency Development Bureau; Infostructure Management Bureau; Legal Service
 (External); Postal Regulation Division; Regional Office (External); Consumer
 Complaint Center.
 Internal: Administrative Service; Central Receiving and Releasing Unit; Finance
 Service; Legal Service (Internal); Management Information Systems Service;
 Procurement Service; Regional Offices (Internal).
Confidentiality text on the survey page: "This Client Satisfaction Measurement (CSM)
survey aims to track the client experience of government offices. Your answers will
enable this office to provide a better service. For privacy and security, rest
assured that all the information that you will share shall remain confidential."

## Rules
- Validate on client AND server. Reject out-of-list values.
- Contact numbers never appear in dashboards or exports; only roles that need
  them see them.
- Use only synthetic seed data (Filipino-style fake names, fake numbers). No real data.
- Small commits per feature. Keep files short and readable. Add comments only where
  needed. Do not add features not listed here.
- After each task: run the app/tests, report what works and what doesn't.
- Work on one task at a time. Before coding a task, give a short plan and wait for
  nothing; then implement it.

## Public visitor form and checkout
Landing page "/" offers public Time In and Time Out actions. Time In is a public,
write-only visitor form (POST /api/visitors/public, rate-limited, honeypot, server
forces today's Asia/Manila date and sets `time_in`). Clients cannot set `time_in`.
Time Out starts at POST /api/checkout/start and requires a matching open visit,
then POST /api/checkout/complete requires the signed checkout token and valid CSM
survey; save the CSM response and close the visit in one transaction. CSM responses
remain independent and have no visitor reference. The public must never close a
visit without completing the survey. Staff may close without a survey only with a
reason; only administrators may correct visit times, with an audit record.
`visitor_logs.source` is 'public', 'staff', or 'import'. Staff log in via the
top-right button. There must be no public visitor GET, PATCH, or void endpoint.
