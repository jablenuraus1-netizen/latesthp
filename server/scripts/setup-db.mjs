import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '../..');
const schemaPath = path.join(rootDir, 'prisma', 'schema.prisma');
const generatedIndexPath = path.join(rootDir, 'server', 'generated', 'prisma', 'index.js');

const SEED_SCRIPTS = [
  'seed.ts',
  'seed-phase2.ts',
  'seed-phase3.ts',
  'seed-phase4.ts',
  'seed-phase5.ts',
  'seed-missing.ts',
];

function resolveDbFilePath(rawUrl) {
  if (!rawUrl) {
    return path.join(rootDir, 'prisma', 'dev.db');
  }
  if (!rawUrl.startsWith('file:')) {
    return null;
  }
  const target = rawUrl.slice('file:'.length);
  return path.isAbsolute(target)
    ? target
    : path.resolve(path.dirname(schemaPath), target);
}

const rawDbUrl = process.env.DATABASE_URL || 'file:./dev.db';
const dbFilePath = resolveDbFilePath(rawDbUrl);
const env = {
  ...process.env,
  DATABASE_URL: rawDbUrl,
};

if (!fs.existsSync(generatedIndexPath)) {
  console.log('[setup-db] Generating Prisma Client into server/generated/prisma...');
  execSync(`npx prisma generate --schema="${schemaPath}"`, {
    cwd: rootDir,
    env,
    stdio: 'inherit',
  });
}

if (dbFilePath) {
  const isFreshDb = !fs.existsSync(dbFilePath) || fs.statSync(dbFilePath).size < 4096;
  if (isFreshDb) {
    fs.mkdirSync(path.dirname(dbFilePath), { recursive: true });
    console.log(`[setup-db] Initializing SQLite database at ${dbFilePath}...`);
    execSync(`npx prisma db push --schema="${schemaPath}" --skip-generate`, {
      cwd: rootDir,
      env,
      stdio: 'inherit',
    });

    for (const script of SEED_SCRIPTS) {
      const scriptPath = path.join(rootDir, 'prisma', script);
      if (fs.existsSync(scriptPath)) {
        console.log(`[setup-db] Seeding ${script}...`);
        execSync(`npx tsx "${scriptPath}"`, {
          cwd: rootDir,
          env,
          stdio: 'inherit',
        });
      }
    }
  }
}
