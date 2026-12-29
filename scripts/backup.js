#!/usr/bin/env node
// Back up the configured PostgreSQL database with pg_dump (custom format).
// Usage: npm run backup [-- path/to/file.dump]
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { config } from '../backend/src/config.js';

const repoRoot = fileURLToPath(new URL('..', import.meta.url));
const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\..+/, '');
const output = path.resolve(
  process.argv[2] || path.join(repoRoot, 'backups', `dict_logsheet-${stamp}.dump`),
);

mkdirSync(path.dirname(output), { recursive: true });

// Pass connection details through libpq environment variables so a database
// URL containing a password is not exposed on the pg_dump command line.
const env = { ...process.env };
if (config.database.url) {
  env.PGDATABASE = config.database.url;
} else {
  env.PGHOST = config.database.socket || '/run/postgresql';
  env.PGDATABASE = config.database.name;
  if (config.database.user) env.PGUSER = config.database.user;
}

const result = spawnSync('pg_dump', ['--format=custom', '--file', output], {
  env,
  stdio: 'inherit',
});

if (result.error) {
  console.error(`Backup failed: ${result.error.message}`);
  process.exit(1);
}
if (result.status !== 0) {
  process.exit(result.status ?? 1);
}
console.log(`Backup written to ${output}`);
