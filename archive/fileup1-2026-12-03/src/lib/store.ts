// Port of js/store.js — load, migrations, single balance source, hash-chained record.
// Persistence + migrations only; UI save warnings are returned, not DOM-written.
import { LEGACY_STORE_KEYS, STORE_KEY, DEFAULT_PASSWORD } from './config';
import { DEFAULT_ANNUAL_TIER } from './policy';
import { todayISO } from './dates';
import { audit } from './notifications';
import { typeByName, userById, workingDays, workDept } from './utils';
import { computeBalance, ledgerHash, normalizeReg, regForId, shaHex } from './v13';
import type { Balance, DB, LeaveStatus, User } from './types';

export function normReg(s: unknown): string {
  try {
    return normalizeReg(s);
  } catch {
    return String(s || '').trim().toUpperCase();
  }
}

export function regFor(id: number): string {
  try {
    return regForId(id);
  } catch {
    return 'JB' + String(1000 + (+id || 0));
  }
}

export function hashPw(pw: string): string {
  try {
    return shaHex('v13$' + String(pw));
  } catch {
    return 'h' + String(pw).length;
  }
}

function loadLegacy(): DB | null {
  for (const k of LEGACY_STORE_KEYS) {
    try {
      const raw = localStorage.getItem(k);
      if (!raw) continue;
      const d = JSON.parse(raw) as DB;
      if (d && d.users) return d;
    } catch {
      /* ignore */
    }
  }
  return null;
}

/** Persist db. Returns false when storage failed (legacy showed #saveWarn). */
export function saveDB(db: DB): boolean {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(db));
    return true;
  } catch {
    return false;
  }
}

function chainPayload(e: { at: string; actor: string; action: string; ref?: string }): string {
  return [e.at, e.actor, e.action, e.ref || ''].join('|');
}

/** Load DB from storage, running every migration the legacy store ran. */
export function loadDB(seed: () => DB): { db: DB; saveFailed: boolean } {
  let db: DB | null = null;
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (raw) db = JSON.parse(raw) as DB;
  } catch {
    db = null;
  }
  if (!db || !db.users) {
    const leg = loadLegacy();
    if (leg) db = leg;
  }
  let saveFailed = false;
  const persist = () => {
    if (!saveDB(db!)) saveFailed = true;
  };
  if (!db || !db.users) {
    db = seed();
    persist();
  }
  if (db && db.seedVersion !== 2) {
    db = seed();
    persist();
  }
  migrateIdentity(db!);
  migratePolicy(db!);
  migrateChain(db!);
  migrateLedger(db!);
  persist();
  return { db: db!, saveFailed };
}

function migrateIdentity(db: DB): boolean {
  if (!db || !db.users) return false;
  let changed = false;
  db.users.forEach((u) => {
    if (!u.reg_number) {
      u.reg_number = regFor(u.id);
      changed = true;
    }
    u.reg_number = normReg(u.reg_number);
    if (!u.passwordHash) {
      u.passwordHash = hashPw(DEFAULT_PASSWORD);
      changed = true;
    }
    if (u.must_change_password === undefined) {
      u.must_change_password = true;
      changed = true;
    }
  });
  if (changed) audit(db, { name: 'System' }, 'Migrated accounts to V13 registration numbers');
  return changed;
}

function migratePolicy(db: DB): boolean {
  if (!db || !db.users) return false;
  const y = new Date().getFullYear();
  let changed = false;
  ['Store', 'Kernel Recovery', 'Facility', 'Workshop'].forEach((d) => {
    if (!db.departments.includes(d)) {
      db.departments.push(d);
      changed = true;
    }
  });
  const dropExcuse = () => {
    db.types = db.types.filter((t) => t.name !== 'Excuse Duty' && t.name !== 'Other Leave');
    db.leaves.forEach((l) => {
      if (l.type === 'Excuse Duty' || l.type === 'Other Leave') {
        l.type = 'Casual Leave';
        changed = true;
      }
    });
    const before = db.entitlements.length;
    db.entitlements = db.entitlements.filter((e) => e.type !== 'Excuse Duty' && e.type !== 'Other Leave');
    if (db.entitlements.length !== before) changed = true;
  };
  dropExcuse();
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
      u.annualTier = DEFAULT_ANNUAL_TIER;
      changed = true;
    }
    if (u.gender === undefined) {
      u.gender = '';
      changed = true;
    }
  });
  const want: Record<string, number> = {
    'Annual Leave': 20,
    'Sick Leave': 15,
    'Casual Leave': 5,
    'Exam Leave': 10,
    'Maternity Leave': 60,
  };
  Object.entries(want).forEach(([name, ent]) => {
    const t = db.types.find((t) => t.name === name);
    if (!t) {
      db.types.push({
        id: db.types.reduce((m, t) => Math.max(m, t.id), 0) + 1,
        name,
        color: '#0b4d36',
        entitlement: ent,
        docRequired: name !== 'Annual Leave' && name !== 'Casual Leave',
        active: true,
      });
      changed = true;
    } else if (t.entitlement !== ent) {
      t.entitlement = ent;
      changed = true;
    }
  });
  const policy = Object.keys(want);
  db.users.forEach((u) => {
    db.types
      .filter((t) => t.active)
      .forEach((t) => {
        const e = db.entitlements.find((x) => x.userId === u.id && x.type === t.name && x.year === y);
        if (!e) {
          db.entitlements.push({ userId: u.id, type: t.name, year: y, days: t.entitlement });
          changed = true;
        } else if (policy.includes(t.name) && e.days !== t.entitlement) {
          e.days = t.entitlement;
          changed = true;
        }
      });
  });
  return changed;
}

function migrateChain(db: DB): boolean {
  if (!db || !db.users) return false;
  let changed = false;
  if (!db.pushSubs) {
    db.pushSubs = [];
    changed = true;
  }
  db.users.forEach((u) => {
    if (u.staffId === undefined) {
      u.staffId = 'EMP-' + String(u.id).padStart(4, '0');
      changed = true;
    }
    if (u.photo === undefined) {
      u.photo = null;
      changed = true;
    }
    if (!u.prefs) {
      u.prefs = { sound: true };
      changed = true;
    }
  });
  return changed;
}

function migrateLedger(db: DB): boolean {
  if (!db || !db.audit) return false;
  let prev = 'GENESIS';
  let changed = false;
  db.audit
    .slice()
    .reverse()
    .forEach((e) => {
      const h = ledgerHash(prev, chainPayload(e));
      if (e.prev !== prev || e.hash !== h) {
        e.prev = prev;
        e.hash = h;
        changed = true;
      }
      prev = e.hash;
    });
  db._ledgerHead = prev;
  return changed;
}

export function entitlementFor(db: DB, uid: number, type: string): number {
  const y = new Date().getFullYear();
  const e = db.entitlements.find((x) => x.userId === +uid && x.type === type && x.year === y);
  return e ? e.days : typeByName(db, type)?.entitlement || 0;
}

export function usedDays(db: DB, uid: number, type: string, status: LeaveStatus): number {
  return db.leaves
    .filter((l) => l.userId === +uid && l.type === type && l.status === status)
    .reduce((a, l) => a + workingDays(db, l.start, l.end, workDept(db, l.userId)), 0);
}

/**
 * Single source: remaining = entitlement - approved_used - pending, never negative.
 * Pending days deduct from the balance at submit time and are restored on
 * reject/cancel because those leaves leave the Pending set.
 */
export function balance(db: DB, uid: number, type: string): Balance {
  const ent = entitlementFor(db, uid, type);
  const used = usedDays(db, uid, type, 'Approved');
  const pend = usedDays(db, uid, type, 'Pending');
  try {
    const r = computeBalance(ent, used, pend);
    return { ent: r.entitlement, used: r.approvedUsed, pend: r.pending, remaining: r.remaining, available: r.remaining };
  } catch {
    const rem = Math.max(0, ent - used - pend);
    return { ent, used, pend, remaining: rem, available: rem };
  }
}

export function setAnnualTier(db: DB, uid: number, days: number): void {
  const y = new Date().getFullYear();
  const e = db.entitlements.find((x) => x.userId === +uid && x.type === 'Annual Leave' && x.year === y);
  if (!e) {
    db.entitlements.push({ userId: +uid, type: 'Annual Leave', year: y, days: +days });
  } else {
    e.days = +days;
  }
}

export function overlaps(
  db: DB,
  uid: number,
  start: string,
  end: string,
  excludeId?: number | null,
): boolean {
  return db.leaves.some(
    (l) =>
      l.userId === +uid &&
      l.id !== excludeId &&
      ['Pending', 'Approved'].includes(l.status) &&
      !(end < l.start || start > l.end),
  );
}

export function cancelLeaveRecord(db: DB, actorName: string, id: number): string | null {
  const l = db.leaves.find((x) => x.id === id);
  if (!l) return null;
  if (!['Pending', 'Approved'].includes(l.status)) return null;
  const was = l.status;
  l.status = 'Cancelled';
  audit(db, actorName, `Cancelled leave #${id} (${was} → Cancelled)`);
  return `Leave cancelled. Balance derived from records, so it is restored automatically.`;
}

export { todayISO };
export type { User };
export { userById };
