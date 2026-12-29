import { randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import os from 'node:os';

const repoRoot = fileURLToPath(new URL('..', import.meta.url));
const backendDir = path.join(repoRoot, 'backend');
const database = `dict_logsheet_test_${randomUUID().replaceAll('-', '').slice(0, 16)}`;
const baseConfig = {
  host: process.env.DATABASE_SOCKET || '/run/postgresql',
  user: process.env.DATABASE_USER || os.userInfo().username,
  database: 'postgres',
};
const env = {
  ...process.env,
  NODE_ENV: 'test',
  DATABASE_URL: '',
  DATABASE_NAME: database,
};

function resolveVitest() {
  const candidates = [
    path.join(backendDir, 'node_modules', 'vitest', 'vitest.mjs'),
    path.join(repoRoot, 'node_modules', 'vitest', 'vitest.mjs'),
  ];
  const found = candidates.find((candidate) => existsSync(candidate));
  if (!found) throw new Error('vitest executable was not found; run npm install first');
  return found;
}

async function main() {
  const admin = new pg.Client(baseConfig);
  await admin.connect();
  await admin.query(`CREATE DATABASE "${database}" TEMPLATE template0`);
  await admin.end();

  try {
    const scripts = [
      path.join(backendDir, 'scripts', 'migrate.js'),
      path.join(repoRoot, 'database', 'seeds', 'seed.js'),
    ];
    for (const script of scripts) {
      const result = spawnSync(process.execPath, [script], {
        cwd: backendDir,
        env,
        stdio: 'inherit',
      });
      if (result.status !== 0) process.exit(result.status || 1);
    }

    const result = spawnSync(
      process.execPath,
      [resolveVitest(), 'run', '--config', path.join(backendDir, 'vitest.config.js')],
      {
        cwd: repoRoot,
        env,
        stdio: 'inherit',
      },
    );
    process.exit(result.status ?? 1);
  } finally {
    const cleanup = new pg.Client(baseConfig);
    await cleanup.connect();
    await cleanup.query(`DROP DATABASE IF EXISTS "${database}" WITH (FORCE)`);
    await cleanup.end();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
