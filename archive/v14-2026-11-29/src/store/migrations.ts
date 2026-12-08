/** Idempotent migrations: identity, policy, chain, hash-chained ledger. */
import { hashPassword, ledgerHash } from '../lib/hash.ts';
import { normalizeReg, regForId } from '../lib/reg.ts';
import { entitlementFor, POLICY_TYPES } from '../policy/leavePolicy.ts';
import { buildChain } from '../policy/approvalChain.ts';
import type { Database } from './types.ts';
import { todayISO } from '../lib/dates.ts';
import { DEFAULT_PASSWORD } from '../data/seed.ts';

function chainPayload(e: { at: string; actor: string; action: string; ref?: string }): string {
  return [e.at, e.actor, e.action, e.ref ?? ''].join('|');
}

/** Backfill reg_number, password hash, force-change flag. */
export function migrateIdentity(db: Database): boolean {
  let changed = false;
  db.users.forEach((u) => {
    if (!u.reg_number) {
      u.reg_number = regForId(u.id);
      changed = true;
    }
    u.reg_number = normalizeReg(u.reg_number);
    if (!u.passwordHash) {
      u.passwordHash = hashPassword(DEFAULT_PASSWORD);
      changed = true;
    }
    if (u.must_change_password === undefined) {
      u.must_change_password = true;
      changed = true;
    }
    if (!u.prefs) {
      u.prefs = { sound: true };
      changed = true;
    }
    if (!u.staffId) {
      u.staffId = `EMP-${String(u.id).padStart(4, '0')}`;
      changed = true;
    }
  });
  return changed;
}

/** Enforce handbook entitlements (Annual tier 10/15/20, Sick 15, Casual 5, Exam 10, Maternity 60). */
export function migratePolicy(db: Database): boolean {
  const year = new Date().getFullYear();
  let changed = false;
  const want: Record<string, number> = {
    'Annual Leave': 20,
    'Sick Leave': 15,
    'Casual Leave': 5,
    'Exam Leave': 10,
    'Maternity Leave': 60,
  };
  db.types = db.types.filter((t) => t.name !== 'Excuse Duty' && t.name !== 'Other Leave');
  Object.entries(want).forEach(([name, days]) => {
    const t = db.types.find((x) => x.name === name);
    if (!t) {
      const key = Object.keys(POLICY_TYPES).find((k) => POLICY_TYPES[k as keyof typeof POLICY_TYPES].name === name) ?? name;
      db.types.push({
        id: db.types.reduce((m, x) => Math.max(m, x.id), 0) + 1,
        key,
        name,
        color: '#0b4d36',
        entitlement: days,
        docRequired: name !== 'Annual Leave' && name !== 'Casual Leave',
        active: true,
      });
      changed = true;
    } else if (t.entitlement !== days) {
      t.entitlement = days;
      changed = true;
    }
  });
  db.leaves.forEach((l) => {
    if (l.type === 'Excuse Duty' || l.type === 'Other Leave') {
      l.type = 'Casual Leave';
      changed = true;
    }
  });
  db.users.forEach((u) => {
    if (u.employmentStatus === undefined) {
      u.employmentStatus = 'Confirmed';
      changed = true;
    }
    if (u.dateJoined === undefined) {
      u.dateJoined = '2022-01-01';
      changed = true;
    }
    if (u.annualTier === undefined) {
      u.annualTier = 10;
      changed = true;
    }
    if (u.gender === undefined) {
      u.gender = '';
      changed = true;
    }
    db.types
      .filter((t) => t.active)
      .forEach((t) => {
        const e = db.entitlements.find((x) => x.userId === u.id && x.type === t.name && x.year === year);
        const policyDays =
          t.name === 'Annual Leave' ? entitlementFor(u, 'annual') : t.entitlement;
        if (!e) {
          db.entitlements.push({ userId: u.id, type: t.name, year, days: policyDays });
          changed = true;
        } else if (Object.keys(want).includes(t.name) && e.days !== policyDays) {
          e.days = policyDays;
          changed = true;
        }
      });
  });
  return changed;
}

/** Backfill approval chains and push-subscription store. */
export function migrateChain(db: Database): boolean {
  let changed = false;
  if (!db.pushSubs) {
    db.pushSubs = [];
    changed = true;
  }
  db.leaves.forEach((l) => {
    if (l.status === ('SupApproved' as string)) {
      l.status = 'Pending';
      changed = true;
    }
    if (!l.chain || l.chain.length === 0) {
      const emp = db.users.find((u) => u.id === l.userId);
      const built = buildChain(
        emp ?? ({ id: l.userId, role: 'EMPLOYEE' } as Database['users'][number]),
        db.users,
        todayISO(),
      );
      l.chain = built.chain;
      l.stage = built.stage;
      l.trail = [...(l.trail ?? []), ...built.trail];
      changed = true;
    }
    if (l.stage == null) {
      l.stage = 0;
      changed = true;
    }
    if (!l.trail) {
      l.trail = [];
      changed = true;
    }
    if (l.status === 'Approved' && l.stage < l.chain.length) {
      l.stage = l.chain.length;
      changed = true;
    }
  });
  return changed;
}

/** One-way ledger upgrade: stamp prev/hash oldest-first so old rows link up. */
export function migrateLedger(db: Database): boolean {
  if (!db.audit) return false;
  let prev = 'GENESIS';
  let changed = false;
  [...db.audit].reverse().forEach((e) => {
    const h = ledgerHash(prev, chainPayload(e));
    if (e.prev !== prev || e.hash !== h) {
      e.prev = prev;
      e.hash = h;
      changed = true;
    }
    prev = e.hash as string;
  });
  db._ledgerHead = prev;
  return changed;
}

/** Run every migration; returns true when the db was touched. */
export function runMigrations(db: Database): boolean {
  const touched = [migrateIdentity(db), migratePolicy(db), migrateChain(db), migrateLedger(db)];
  return touched.some(Boolean);
}
