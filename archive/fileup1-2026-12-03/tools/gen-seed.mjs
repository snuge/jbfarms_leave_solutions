// Generates src/lib/seed.ts from the verbatim legacy seed reference.
import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const raw = readFileSync(join(root, 'tools', 'raw-js', 'js', 'seed.js'), 'utf8');
const lines = raw.split('\n');

// Drop the legacy-reference header line; keep the descriptive comment.
const body = lines.slice(1).join('\n');
let out = '// Seed data ported verbatim from legacy js/seed.js (59 users, handbook types).\n';
out += "import type { DB, Entitlement, Holiday, Leave, LeaveStatus, LeaveType, TrailEntry, User } from './types';\n";
out += "import { offset, todayISO } from './dates';\n";
out += body;

out = out.replace('function holidaysSeed(){', 'function holidaysSeed(): Holiday[] {');
out = out.replace('function seed(){', 'export function seed(): DB {');
out = out.replace(' const users=[', "type SeedUser = Omit<User, 'reg_number' | 'passwordHash' | 'must_change_password'> & { reg_number?: string; passwordHash?: string; must_change_password?: boolean };\n const users: SeedUser[] = [");
out = out.replace(' const types=[', ' const LeaveTypes: LeaveType[] = [');
out = out.replace(/users\.forEach\(u=>types\.forEach/, 'users.forEach((u) => LeaveTypes.forEach');
out = out.replace('return {users,types,holidays:hol,', 'return {users: users as User[],types: LeaveTypes,holidays:hol,pushSubs: [], // migrateIdentity backfills reg_number/passwordHash, exactly like legacy\n');
out = out.replace(
  'const mk=(id,userId,type,start,end,status,extra={})',
  'const mk = (\n  id: number,\n  userId: number,\n  type: string,\n  start: string,\n  end: string,\n  status: LeaveStatus,\n  extra: { reason?: string; submit?: string; comment?: string; decidedBy?: number | null; decidedAt?: string | null; doc?: string; chain?: string[] | null; stage?: number; trail?: TrailEntry[] } = {},\n)',
);
out = out.replace(
  'const TR=(step,userId,name,title,action,at,comment)=>',
  'const TR = (step: string, userId: number | null, name: string, title: string, action: string, at: string, comment?: string): TrailEntry =>',
);
out = out.replace(' const leaves=[', ' const leaves: Leave[] = [');
out = out.replace('const entitlements=[];', 'const entitlements: Entitlement[] = [];');

writeFileSync(join(root, 'src', 'lib', 'seed.ts'), out + '\n');
console.log('seed.ts bytes:', out.length);
