# Synthetic legacy export fixtures

Every name, phone number, timestamp, and email address in these CSV fixtures is
fabricated for testing. They are not real records and must not be replaced with
production exports.

- `google-sheet-export-sample.csv` and `google-form-export-sample.csv` each contain
  25 rows: 20 valid examples and 5 deliberately invalid rows. The visitor export
  includes leading-zero-less mobile numbers, an unknown purpose, and an empty extra
  column. The form export includes an example email that must never be persisted.
- `renamed-visitor-export-sample.csv` uses a recognized `Visit Date`/`Mobile No.`
  alias plus unfamiliar name, gender, and purpose headers to exercise manual mapping.
