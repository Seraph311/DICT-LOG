#!/usr/bin/env bash
# Seed synthetic development data. Refuses to run when NODE_ENV=production.
set -euo pipefail
cd "$(dirname "$0")/.."
npm run seed
