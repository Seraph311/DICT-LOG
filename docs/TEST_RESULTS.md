# Test Results

> Historical record from 2026-11-25, kept for traceability. Later verification
> results are recorded in `se_doc/07_testing/test_results.md`.

Date: 2026-11-25

## Automated and verification checks

| Test or script | Result | Evidence |
| --- | --- | --- |
| `npm test` | PASS | Isolated PostgreSQL database; 41 Vitest/Supertest tests passed |
| Validation cases | PASS | Bad phone, invalid purpose, office/service mismatch, future date, and honeypot returned 400 |
| Role matrix | PASS | Anonymous/front_desk/administrator statuses verified for dashboard, forecast, CSM summary/comments, exports, visitors, admin, and import |
| Audit privacy | PASS | Create, edit, void, import, and export rows written; no contact numbers or passwords in details |
| Dashboard independent SQL check | PASS | Month-end included; independent comparison passed for October 2026 |
| Import duplicate protection | PASS | Existing and same-file duplicates skipped and reported as `duplicate` |
| Deactivated cookie rejection | PASS | Deactivated user's old cookie returned 401 |
| Export privacy | PASS | CSV positive control passed; names, phone numbers, and formula prefixes were absent or neutralized |
| `verify-forecast.js` | PASS | Hand-computed model and zero-actual MAPE checks passed |
| `verify-dashboard.js` | PASS | November: 40/13/25; October: 46/24/22; September: 40/15/24 |
| `verify-export.js` | PASS | Administrator 200, front desk 403, anonymous 401, PDF extraction and privacy checks passed |
| Public checkout flow | PASS | Cookie-free public Time In 201, token start 200, completion 201, repeat 409 |
| Checkout failure handling | PASS | Wrong name, wrong phone, and closed visit return identical generic 404; invalid survey returns 400 and leaves visit open |
| Checkout data integrity | PASS | Visitor records time out as `visitor` with `survey_completed = true`; exactly one CSM row is added; no CSM visit-reference column |
| Checkout token handling | PASS | Missing/bad/expired tokens return 401; token holds only visit ID and purpose claims (plus JWT timing claims) |
| Staff close and time correction | PASS | Staff close requires a reason and is audited; front desk cannot correct times; administrator corrections are audited |
| Checkout rate limit | PASS | 10 attempts per IP per 15 minutes; the next attempt returns 429 |
| `npm audit --omit=dev` | PASS | 0 production vulnerabilities |
| Full `npm audit` | FAIL/known limitation | 6 high-severity development-toolchain findings through `picomatch`; automatic fix requires a breaking Vite downgrade |
| Headless Chrome runtime checks | PASS | `/`, `/checkout/survey`, and `/visitors` loaded in headless Chrome at 360px |
| 360px responsive checks | PASS | `documentElement.scrollWidth` and `body.scrollWidth` were 360px on all three checked pages; staff visitor table present |
| Client build | PASS | `npm run build`; existing Vite chunk-size warning only |

## Forecast metrics

Metrics were collected from the seeded development data using the existing
holdout model:

| Granularity | Model MAE | Model MAPE | Naive MAE | Naive MAPE |
| --- | ---: | ---: | ---: | ---: |
| Week | 2.8936 | 21.4486% | 2.7500 | 24.8529% |
| Month | 10.8333 | 33.7302% | 14.0000 | 42.8571% |

## Dashboard accuracy

The dashboard summary API matched an independent SQL aggregation for three
months, including the final day of each month. The automated boundary test also
inserted a visitor on 2026-10-31 and confirmed it was included.

## Known limitations

- The full dependency audit remains blocked by development-only `picomatch`
  advisories in the current Vite/Vitest toolchain; resolving them requires a
  breaking dependency change.
- Browser checks use seeded synthetic data and validate rendered content,
  runtime alert absence, and viewport overflow rather than visual pixel diffs.
- Forecast accuracy depends on available history and the seeded dataset.
