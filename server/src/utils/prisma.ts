import fs from 'fs';
import os from 'os';
import path from 'path';
import { PrismaClient } from '../../generated/prisma';

function shouldUseDefaultDb(rawUrl: string | undefined): boolean {
  if (!rawUrl) return true;
  if (!rawUrl.startsWith('file:')) return false;
  const target = rawUrl.slice('file:'.length);
  if (!path.isAbsolute(target)) return true;
  try {
    return !fs.existsSync(target) || fs.statSync(target).size < 4096;
  } catch {
    return true;
  }
}

function resolveDefaultDbUrl(): string {
  const repoDb = path.resolve(__dirname, '../../../prisma/dev.db');
  const runtimeDir = path.join(os.tmpdir(), 'evercare-hms');
  const runtimeDb = path.join(runtimeDir, 'dev.db');
  try {
    if (fs.existsSync(repoDb)) {
      if (!fs.existsSync(runtimeDir)) fs.mkdirSync(runtimeDir, { recursive: true });
      if (!fs.existsSync(runtimeDb) || fs.statSync(runtimeDb).size < 4096) {
        fs.copyFileSync(repoDb, runtimeDb);
      }
      return `file:${runtimeDb}`;
    }
  } catch {
    // Fall back to repoDb path
  }
  return `file:${repoDb}`;
}

if (shouldUseDefaultDb(process.env.DATABASE_URL)) {
  process.env.DATABASE_URL = resolveDefaultDbUrl();
}

let prisma: PrismaClient;
try {
  prisma = new PrismaClient({
    datasources: { db: { url: process.env.DATABASE_URL } },
  });
} catch {
  console.warn('[AI Studio] Database not connected — using mock');
  const noOp = {
    findMany: async () => [],
    findFirst: async () => null,
    findUnique: async () => null,
    count: async () => 0,
    aggregate: async () => ({ _sum: {}, _count: 0 }),
    create: async (d: { data?: Record<string, unknown> }) => d?.data ?? {},
    update: async (d: { data?: Record<string, unknown> }) => d?.data ?? {},
    upsert: async (d: { create?: Record<string, unknown> }) => d?.create ?? {},
    delete: async () => ({}),
  };
  prisma = new Proxy({} as PrismaClient, { get: () => noOp });
}

export { prisma };
