import { useSyncExternalStore } from 'react';
import type { Db, Leave, LeaveStatus, User } from '../types';
import { DEFAULT_ANNUAL_TIER, DEFAULT_PASSWORD, LEGACY_STORE_KEYS, STORE_KEY } from './config';
import { computeBalance, hashPassword, ledgerHash, normalizeReg, regForId, todayISO } from './core';
import { buildSeed } from './seed';

// --- persistence & reactivity ---

const listeners = new Set<() => void>();
function emit() {
  listeners.forEach((l) => l());
}
function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

function readLS(key: string): Db | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const d = JSON.parse(raw) as Db;
    return d && (d as Db).users ? d : null;
  } catch {
    return null;
  }
}

let db!: Db;

function loadAndMigrate(): Db {
  let d = readLS(STORE_KEY);
  if (!d || !d.users) {
    for (const k of LEGACY_STORE_KEYS) {
      const leg = readLS(k);
      if (leg) {
        d = leg;
        break;
      }
    }
  }
  if (!d || !d.users) d = buildSeed();
  if (d.seedVersion !== 2) d = buildSeed();
  // Publish before migrating: migrations record audit entries and notify
  // through the module store, which must exist before they run.
  db = d;
  migrateIdentity(db);
  migratePolicy(db);
  migrateChain(db);
  migrateLedger(db);
  persist(db);
  return db;
}

db = loadAndMigrate();

function persist(d: Db) {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(d));
  } catch {
    /* storage unavailable: state still works in memory */
  }
}

export function saveDb() {
  persist(db);
  emit();
}

export function getDb(): Db {
  return db;
}

export function useDb(): Db {
  return useSyncExternalStore(subscribe, () => db);
}

export function resetSeed() {
  db = buildSeed();
  migrateIdentity(db);
  migratePolicy(db);
  migrateChain(db);
  migrateLedger(db);
  saveDb();
}

// --- migrations (same semantics as the base version) ---

function migrateIdentity(d: Db) {
  let changed = false;
  d.users.forEach((u) => {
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
  });
  if (changed) {
    appendRecord('System', 'Migrated accounts to registration numbers');
    persist(d);
  }
}

function migratePolicy(d: Db) {
  if (!d.users) return;
  const y = new Date().getFullYear();
  let changed = false;
  ['Store', 'Kernel Recovery', 'Facility', 'Workshop'].forEach((dep) => {
    if (!d.departments.includes(dep)) {
      d.departments.push(dep);
      changed = true;
    }
  });
  const before0 = d.entitlements.length;
  d.types = d.types.filter((t) => t.name !== 'Excuse Duty' && t.name !== 'Other Leave');
  d.leaves.forEach((l) => {
    if (l.type === 'Excuse Duty' || l.type === 'Other Leave') {
      l.type = 'Casual Leave';
      changed = true;
    }
  });
  d.entitlements = d.entitlements.filter((e) => e.type !== 'Excuse Duty' && e.type !== 'Other Leave');
  if (d.entitlements.length !== before0) changed = true;
  const seedMail: Record<string, Partial<User>> = {
    'hr@jbfarms.ng': { gender: 'Female', employmentStatus: 'Confirmed', dateJoined: '2019-03-10', annualTier: 20 },
    'supervisor.ops@jbfarms.ng': { gender: 'Male', employmentStatus: 'Confirmed', dateJoined: '2020-05-01', annualTier: 20 },
    'supervisor.agr@jbfarms.ng': { gender: 'Male', employmentStatus: 'Confirmed', dateJoined: '2021-02-15', annualTier: 15 },
    'amara@jbfarms.ng': { gender: 'Female', employmentStatus: 'Confirmed', dateJoined: '2021-08-01', annualTier: 15 },
    'fatima@jbfarms.ng': { gender: 'Female', employmentStatus: 'Confirmed', dateJoined: '2020-01-15', annualTier: 20 },
    'tunde@jbfarms.ng': { gender: 'Male', employmentStatus: 'Probation', dateJoined: '2026-09-01', annualTier: 10 },
    'ngozi@jbfarms.ng': { gender: 'Female', employmentStatus: 'Confirmed', dateJoined: '2026-06-01', annualTier: 10 },
  };
  d.users.forEach((u) => {
    const s = seedMail[(u.email || '').toLowerCase()];
    if (s) {
      (['gender', 'employmentStatus', 'dateJoined', 'annualTier'] as const).forEach((k) => {
        if (u[k] === undefined && s[k] !== undefined) {
          (u[k] as unknown) = s[k];
          changed = true;
        }
      });
    }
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
  });
  const want: Record<string, number> = { 'Annual Leave': 20, 'Sick Leave': 15, 'Casual Leave': 5, 'Exam Leave': 10, 'Maternity Leave': 60 };
  Object.entries(want).forEach(([name, ent]) => {
    const t = d.types.find((x) => x.name === name);
    if (!t) {
      d.types.push({ id: d.types.reduce((m, x) => Math.max(m, x.id), 0) + 1, name, color: '#0b4d36', entitlement: ent, docRequired: name !== 'Annual Leave' && name !== 'Casual Leave', active: true });
      changed = true;
    } else {
      if (t.entitlement !== ent) {
        t.entitlement = ent;
        changed = true;
      }
      if (t.name === 'Casual Leave' && t.color.toLowerCase() === '#c9d1cb') {
        t.color = '#d97706';
        changed = true;
      }
    }
  });
  const policy = Object.keys(want);
  d.users.forEach((u) => {
    d.types.filter((t) => t.active).forEach((t) => {
      const targetDays = t.name === 'Annual Leave' ? (u.annualTier || DEFAULT_ANNUAL_TIER) : t.entitlement;
      const e = d.entitlements.find((x) => x.userId === u.id && x.type === t.name && x.year === y);
      if (!e) {
        d.entitlements.push({ userId: u.id, type: t.name, year: y, days: targetDays });
        changed = true;
      } else if (policy.includes(t.name) && e.days !== targetDays) {
        e.days = targetDays;
        changed = true;
      }
    });
  });
  if (changed) {
    appendRecord('System', 'Leave policy verified: Casual 5, Exam 10, Maternity 60');
    persist(d);
  }
}

function migrateChain(d: Db) {
  if (!d.users) return;
  let changed = false;
  if (!d.pushSubs) {
    d.pushSubs = [];
    changed = true;
  }
  d.users.forEach((u) => {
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
  d.leaves.forEach((l) => {
    if ((l.status as string) === 'SupApproved') {
      l.status = 'Pending';
      changed = true;
    }
    if (!l.chain || !l.chain.length) {
      const e = userByIdIn(d, l.userId);
      const b = buildChainFor(e || { role: 'EMPLOYEE', supervisorId: null, id: l.userId, dept: workDeptIn(d, l.userId) });
      l.chain = b.chain;
      l.stage = b.stage;
      l.trail = (l.trail || []).concat(b.trail);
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
  if (changed) persist(d);
}

function chainPayload(e: { at: string; actor: string; action: string; ref?: string }) {
  return [e.at, e.actor, e.action, e.ref || ''].join('|');
}

function migrateLedger(d: Db) {
  if (!d.audit) return;
  let prev = 'GENESIS';
  let changed = false;
  d.audit.slice().reverse().forEach((e) => {
    const h = ledgerHash(prev, chainPayload(e));
    if (e.prev !== prev || e.hash !== h) {
      e.prev = prev;
      e.hash = h;
      changed = true;
    }
    prev = e.hash as string;
  });
  d._ledgerHead = prev;
  if (changed) persist(d);
}

// --- lookups ---

export function userById(id: number | string | null | undefined): User | undefined {
  return userByIdIn(db, id);
}
function userByIdIn(d: Db, id: number | string | null | undefined): User | undefined {
  return d.users.find((u) => u.id === + (id as number));
}

export function userByReg(reg: string): User | undefined {
  const key = normalizeReg(reg);
  return db.users.find((u) => (u.reg_number || '').toUpperCase() === key && u.active);
}

export function typeByName(n: string) {
  return db.types.find((t) => t.name === n);
}

export function workDept(uid: number | string): string {
  return workDeptIn(db, uid);
}
function workDeptIn(d: Db, uid: number | string): string {
  return userByIdIn(d, uid)?.dept as string;
}

export function isHoliday(s: string): boolean {
  return db.holidays.some((h) => h.date === s);
}

export function deptSchedule(dept?: string): 'mon-fri' | 'mon-sat' {
  if (!dept) return 'mon-fri';
  const saved = db.deptSchedules?.[dept];
  if (saved) return saved;
  return dept.toLowerCase() === 'security' ? 'mon-sat' : 'mon-fri';
}

export function isWorkday(s: string, dept?: string): boolean {
  const d = new Date(s + 'T00:00');
  const day = d.getDay();
  if (day === 0) return false;
  if (deptSchedule(dept) !== 'mon-sat' && day === 6) return false;
  return !isHoliday(s);
}

export function workingDays(start: string, end: string, dept?: string): number {
  let c = 0;
  const d = new Date(start + 'T00:00');
  const e = new Date(end + 'T00:00');
  while (d <= e) {
    const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    if (isWorkday(k, dept)) c++;
    d.setDate(d.getDate() + 1);
  }
  return c;
}

export function nextWorkday(s: string, dept?: string): string {
  const d = new Date(s + 'T00:00');
  for (let i = 0; i < 366; i++) {
    d.setDate(d.getDate() + 1);
    const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    if (isWorkday(k, dept)) return k;
  }
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function leaveEnd(startISO: string, days: number, dept?: string): string {
  const d = new Date(startISO + 'T00:00');
  let n = 0;
  for (let i = 0; i < 732 && n < days; i++) {
    const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    if (isWorkday(k, dept)) {
      n++;
      if (n === days) return k;
    }
    d.setDate(d.getDate() + 1);
  }
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// --- balances ---

export function entitlementFor(uid: number | string, type: string): number {
  if (type === 'Annual Leave') {
    const u = userById(uid);
    if (u?.annualTier) return u.annualTier;
    return DEFAULT_ANNUAL_TIER;
  }
  const y = new Date().getFullYear();
  const e = db.entitlements.find((x) => x.userId === +uid && x.type === type && x.year === y);
  return e ? e.days : typeByName(type)?.entitlement || 0;
}

export function usedDays(uid: number | string, type: string, status: LeaveStatus): number {
  return db.leaves
    .filter((l) => l.userId === +uid && l.type === type && l.status === status)
    .reduce((a, l) => a + workingDays(l.start, l.end, workDept(l.userId)), 0);
}

export function balance(uid: number | string, type: string) {
  const ent = entitlementFor(uid, type);
  const used = usedDays(uid, type, 'Approved');
  const pend = usedDays(uid, type, 'Pending');
  const r = computeBalance(ent, used, pend);
  return { ent: r.entitlement, used: r.approvedUsed, pend: r.pending, remaining: r.remaining, available: r.remaining };
}

export function overlaps(uid: number | string, start: string, end: string, excludeId?: number): boolean {
  return db.leaves.some(
    (l) => l.userId === +uid && l.id !== excludeId && ['Pending', 'Approved'].includes(l.status) && !(end < l.start || start > l.end),
  );
}

// --- scopes ---

export function scopeFor(actor: User | null): number[] {
  if (!actor) return [];
  if (actor.isGM || actor.role === 'HR_MANAGER' || actor.role === 'HR_OFFICER') return db.users.map((u) => u.id);
  if (actor.role === 'MANAGER') return db.users.filter((u) => u.dept === actor.dept || u.id === actor.id).map((u) => u.id);
  if (actor.role === 'SUPERVISOR') return db.users.filter((u) => u.supervisorId === actor.id || u.id === actor.id).map((u) => u.id);
  return [actor.id];
}

export function visibleLeaves(actor: User | null): Leave[] {
  if (!actor) return [];
  if (actor.isGM || actor.role === 'HR_MANAGER' || actor.role === 'HR_OFFICER') return db.leaves;
  const ids = scopeFor(actor);
  return db.leaves.filter((l) => ids.includes(l.userId));
}

export function onLeaveToday(): Leave[] {
  const t = todayISO();
  return db.leaves.filter((l) => l.status === 'Approved' && l.start <= t && l.end >= t);
}

export function approvedOn(s: string): Leave[] {
  return db.leaves.filter((l) => l.status === 'Approved' && l.start <= s && l.end >= s);
}

// --- chain engine (needs db; kept beside lookups to avoid cycles) ---

export function chainForRole(role: User['role']): string[] {
  const map: Record<string, string[]> = {
    EMPLOYEE: ['SUPERVISOR', 'MANAGER', 'HR_MANAGER'],
    SUPERVISOR: ['MANAGER', 'HR_MANAGER'],
    MANAGER: ['HR_MANAGER'],
    HR_OFFICER: ['HR_MANAGER'],
    HR_MANAGER: ['GM'],
  };
  return [...(map[role] ?? ['SUPERVISOR', 'MANAGER', 'HR_MANAGER'])];
}

export function resolveStep(applicant: User | undefined, step: string): User | null {
  if (!applicant || !step) return null;
  if (step === 'SUPERVISOR') {
    const s = applicant.supervisorId != null ? userById(applicant.supervisorId) : undefined;
    return s && s.id !== applicant.id ? s : null;
  }
  if (step === 'MANAGER') {
    return db.users.find((x) => x.active && x.role === 'MANAGER' && !x.isGM && x.dept === applicant.dept && x.id !== applicant.id) || null;
  }
  if (step === 'HR_MANAGER') {
    return db.users.find((x) => x.active && x.role === 'HR_MANAGER') || null;
  }
  if (step === 'GM') {
    return db.users.find((x) => x.active && x.isGM) || null;
  }
  return null;
}

export function buildChainFor(applicant: { role: User['role']; supervisorId: number | null; id: number; dept?: string }) {
  const chain = chainForRole(applicant.role);
  const trail: Leave['trail'] = [];
  let stage = 0;
  while (stage < chain.length) {
    const full = userByIdIn(db, applicant.id) ?? ({ ...applicant, dept: applicant.dept ?? '' } as User);
    const u = resolveStep(full, chain[stage]);
    if (u && u.id !== applicant.id) break;
    trail.push({ step: chain[stage], userId: u ? u.id : null, name: u ? u.name : '(vacant)', title: u ? u.title : '', action: 'Skipped', at: todayISO(), comment: 'No valid approver; skipped' });
    stage++;
  }
  return { chain, stage: Math.min(stage, chain.length), trail };
}

export function ensureChain(l: Leave): Leave {
  const emp = userById(l.userId);
  if (!l.chain || !l.chain.length) {
    l.chain = chainForRole(emp ? emp.role : 'EMPLOYEE');
    l.stage = 0;
  }
  if (l.stage == null || l.stage < 0) l.stage = 0;
  if (!l.trail) l.trail = [];
  return l;
}

export function stageApprover(l: Leave): User | null {
  ensureChain(l);
  if (l.status !== 'Pending') return null;
  for (let i = l.stage; i < l.chain.length; i++) {
    const u = resolveStep(userById(l.userId), l.chain[i]);
    if (u && u.id !== l.userId) return u;
  }
  return null;
}

export function canDecide(leave: Leave, actor: User | null, isOverride = false): boolean {
  const emp = userById(leave.userId);
  if (!emp || !actor || !leave) return false;
  if (leave.status !== 'Pending') return false;
  if (emp.id === actor.id && !isOverride) return false;
  if (actor.role === 'HR_OFFICER') return false;
  if (actor.role === 'HR_MANAGER' || actor.isGM) return true;
  const ap = stageApprover(leave);
  return !!(ap && ap.id === actor.id);
}

// --- records: notifications, email outbox, hash-chained audit ---

export function notify(
  uid: number, title: string, body: string,
  link: { view: string; leaveId?: number } | null,
  actor: { id: number; name: string; title: string } | null,
) {
  db.notifications.push({ id: Date.now() + Math.random(), userId: uid, title, body, at: todayISO(), read: false, link, actor });
}

export function email(to: string, subject: string, body: string) {
  db.emails.unshift({ to, subject, body, at: todayISO() });
}

export function appendRecord(actorName: string, action: string, ref = '') {
  db.audit = db.audit || [];
  const prev = db._ledgerHead || (db.audit.length ? (db.audit[0].hash as string) || 'GENESIS' : 'GENESIS');
  const entry = { id: Date.now() + Math.random(), at: todayISO(), actor: actorName || 'System', action, ref, prev };
  try {
    (entry as { hash?: string }).hash = ledgerHash(prev, [entry.at, entry.actor, entry.action, entry.ref || ''].join('|'));
  } catch {
    (entry as { hash?: string }).hash = String(prev + action);
  }
  db.audit.unshift(entry as Db['audit'][number]);
  db._ledgerHead = (entry as { hash?: string }).hash;
  return entry;
}

export function audit(actor: User | string | null | undefined, action: string) {
  try {
    appendRecord(typeof actor === 'string' ? actor : actor?.name || 'System', action);
  } catch {
    db.audit.unshift({ id: Date.now(), at: todayISO(), actor: typeof actor === 'string' ? actor : actor?.name || 'System', action });
  }
}

export function csvAudit() {
  const rows = (db.audit || []).map((a) => [a.at, a.actor, a.action, a.ref || '', a.hash || ''] as string[]);
  const lines = [['Date', 'Actor', 'Action', 'Ref', 'Hash'].join(',')].concat(
    rows.map((r) => r.map((v) => '"' + String(v ?? '').replace(/"/g, '""') + '"').join(',')),
  );
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/csv' }));
  a.download = 'leave-activity-record.csv';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

export function verifyLedger(): { ok: boolean; at?: number | string; count?: number } {
  let prev = 'GENESIS';
  const rev = (db.audit || []).slice().reverse();
  for (const e of rev) {
    const expectPrev = e.prev || 'GENESIS';
    if (expectPrev !== prev) return { ok: false, at: e.id };
    let h = '';
    try {
      h = ledgerHash(expectPrev, [e.at, e.actor, e.action, e.ref || ''].join('|'));
    } catch {
      return { ok: false, at: e.id };
    }
    if (e.hash && h && e.hash !== h) return { ok: false, at: e.id };
    prev = e.hash || prev;
  }
  return { ok: true, count: rev.length };
}

export function visibleUserIdsFor(u: User | null): number[] {
  return scopeFor(u);
}

export function visibleLeavesFor(u: User | null): Leave[] {
  if (!u) return [];
  if (u.role === 'HR_MANAGER' || u.role === 'HR_OFFICER' || u.isGM) return db.leaves;
  const ids = new Set(scopeFor(u));
  return db.leaves.filter((l) => ids.has(l.userId));
}
