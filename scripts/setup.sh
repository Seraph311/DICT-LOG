#!/usr/bin/env bash
# Local development setup helper: install dependencies, create .env if missing,
# then apply migrations and seed synthetic development data.
set -euo pipefail
cd "$(dirname "$0")/.."

npm install

if [[ ! -f .env ]]; then
  cp .env.example .env
  echo "Created .env from .env.example."
  echo "Edit .env (JWT_SECRET and database settings), create the database, then re-run this script."
  exit 1
fi

npm run migrate
npm run seed
echo "Setup complete. Run: npm run dev"
