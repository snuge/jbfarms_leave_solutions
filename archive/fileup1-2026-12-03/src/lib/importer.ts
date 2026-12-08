// Port of js/import.js — bulk employee import (validation + apply).
// Spreadsheet parsing uses the xlsx npm package in the React component;
// this module holds the header map, row mapping, validation, templates data
// and the apply step. Nothing here touches the DOM.
import { hashPw } from './store';
import { iso, todayISO } from './dates';
import type { DB, User } from './types';
import { normalizeReg, isValidReg } from './v13';
import { userById } from './utils';

const HEADERS: Array<[string, string]> = [
  ['fullname', 'name'],
  ['email', 'email'],
  ['registrationnumber', 'reg'],
  ['regnumber', 'reg'],
  ['regno', 'reg'],
  ['reg', 'reg'],
  ['staffnumber', 'reg'],
  ['jobtitle', 'title'],
  ['designation', 'title'],
  ['title', 'title'],
  ['department', 'dept'],
  ['dept', 'dept'],
  ['role', 'role'],
  ['staffid', 'staffId'],
  ['staff', 'staffId'],
  ['supervisoremail', 'supEmail'],
  ['supervisor', 'supEmail'],
  ['supervisorreg', 'supReg'],
  ['supervisorregistrationnumber', 'supReg'],
  ['gender', 'gender'],
  ['sex', 'gender'],
  ['employmentstatus', 'status'],
  ['status', 'status'],
  ['datejoined', 'joined'],
  ['joined', 'joined'],
  ['startdate', 'joined'],
  ['annualleavedays', 'tier'],
  ['annual', 'tier'],
  ['tier', 'tier'],
];

export function normHead(h: unknown): string | null {
  const k = String(h == null ? '' : h)
    .toLowerCase()
    .replace(/[^a-z]/g, '');
  for (const [head, key] of HEADERS) if (head === k) return key;
  return null;
}

export function roleKey(v: unknown): string | null {
  const k = String(v == null ? '' : v)
    .toLowerCase()
    .replace(/[^a-z]/g, '');
  if (k === 'employee') return 'EMPLOYEE';
  if (k === 'supervisor') return 'SUPERVISOR';
  if (k === 'manager') return 'MANAGER';
  if (k === 'hrofficer') return 'HR_OFFICER';
  if (k === 'hrmanager') return 'HR_MANAGER';
  return null;
}

export function parseDate(v: unknown): string | null {
  if (v == null || v === '') return null;
  if (typeof v === 'number' && isFinite(v)) {
    const ms = Math.round((v - 25569) * 86400 * 1000);
    const d = new Date(ms);
    if (isNaN(+d)) return null;
    return iso(d);
  }
  const s = String(v).trim();
  let m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (m) {
    const dd = new Date(+m[3], +m[2] - 1, +m[1]);
    return isNaN(+dd) ? null : iso(dd);
  }
  m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return s.slice(0, 10);
  const t = new Date(s);
  return isNaN(+t) ? null : iso(t);
}

export interface ImportRow {
  line: number;
  raw: unknown[];
  name?: unknown;
  email?: string;
  reg?: string;
  title?: unknown;
  dept?: string;
  role?: string;
  staffId?: string;
  supEmail?: string;
  supReg?: string;
  gender?: string;
  status?: string;
  joined?: string;
  tier?: number;
  errors: string[];
  warnings: string[];
  action: 'create' | 'update' | 'skip';
  matchId: number | null;
  supId?: number | null;
  _rawTier?: unknown;
  _rawStatus?: unknown;
  joinedRaw?: unknown;
}

export function mapRows(matrix: unknown[][]): ImportRow[] {
  if (!matrix.length) return [];
  const head = matrix[0].map(normHead);
  const out: ImportRow[] = [];
  for (let r = 1; r < matrix.length; r++) {
    const line = matrix[r];
    if (!line.some((c) => c !== null && c !== undefined && String(c).trim() !== '')) continue;
    const o: ImportRow = { line: r + 1, raw: line, errors: [], warnings: [], action: 'create', matchId: null };
    for (let c = 0; c < head.length; c++) if (head[c]) (o as unknown as Record<string, unknown>)[head[c]!] = line[c];
    out.push(o);
  }
  return out;
}

function deptSupervisor(db: DB, dept: string) {
  return (
    db.users.find((u) => u.active && u.role === 'SUPERVISOR' && u.dept === dept) ||
    db.users.find((u) => u.active && u.role === 'MANAGER' && !u.isGM && u.dept === dept) ||
    null
  );
}

export interface ValidateOpts {
  update: boolean;
  createDept: boolean;
}

export function validateRows(db: DB, rows: ImportRow[], opts: ValidateOpts): void {
  const seen: Record<string, boolean> = {};
  const existingReg: Record<string, boolean> = {};
  const existingMail: Record<string, boolean> = {};
  let maxNum = 1000;
  db.users.forEach((u) => {
    if (u.reg_number) existingReg[normalizeReg(u.reg_number)] = true;
    if (u.email) existingMail[String(u.email).toLowerCase()] = true;
    const m = /^JB(\d+)$/.exec(normalizeReg(u.reg_number || ''));
    if (m) maxNum = Math.max(maxNum, +m[1]);
  });
  let nextNum = maxNum + 1;
  rows.forEach((r) => {
    r.errors = [];
    r.warnings = [];
    r.action = 'create';
    r.matchId = null;
    let reg = normalizeReg(r.reg);
    if (!reg) {
      reg = 'JB' + nextNum++;
      r.warnings.push('Registration number missing; auto-assigned ' + reg + '.');
    } else if (!isValidReg(reg)) r.errors.push('Registration number must look like JB1001.');
    else if (seen[reg]) r.errors.push('Duplicate registration number inside this file.');
    if (reg) seen[reg] = true;
    r.reg = reg;
    const email = String(r.email == null ? '' : r.email).trim().toLowerCase();
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) r.errors.push('Email format looks wrong.');
    r.email = email;
    if (!String(r.title == null ? '' : r.title).trim()) r.errors.push('Job Title is required.');
    if (!String(r.dept == null ? '' : r.dept).trim()) r.errors.push('Department is required.');
    const rk = roleKey(r.role);
    if (!rk) r.errors.push('Role must be Employee, Supervisor, Manager, HR Officer or HR Manager.');
    else r.role = rk;
    const hit =
      (r.reg && db.users.find((u) => normalizeReg(u.reg_number) === r.reg)) ||
      (r.email && db.users.find((u) => String(u.email || '').toLowerCase() === r.email)) ||
      null;
    if (hit) {
      if (opts.update) {
        r.action = 'update';
        r.matchId = hit.id;
      } else {
        r.action = 'skip';
        r.warnings.push('Exists already; skipped (turn on Update to overwrite).');
      }
    }
    if (r.dept && db.departments.indexOf(r.dept) < 0) {
      if (opts.createDept) r.warnings.push('New department "' + r.dept + '" will be created.');
      else r.errors.push('Unknown department "' + r.dept + '".');
    }
    const g = String(r.gender == null ? '' : r.gender).trim().toLowerCase();
    if (g === 'm' || g === 'male') r.gender = 'Male';
    else if (g === 'f' || g === 'female') r.gender = 'Female';
    else {
      r.gender = '';
      if (String(r.gender || '').trim()) r.warnings.push('Gender not recognised; left unset.');
    }
    const st = String(r.status == null ? '' : r.status).trim().toLowerCase();
    if (st === 'confirmed') r.status = 'Confirmed';
    else if (st === 'probation') r.status = 'Probation';
    else if (st === 'contract') r.status = 'Contract';
    else {
      r.status = 'Confirmed';
      if (String(r._rawStatus || '').trim() !== '') r.warnings.push('Employment status not recognised; set to Confirmed.');
    }
    const jd = parseDate(r.joined);
    if (jd) r.joined = jd;
    else {
      r.joined = todayISO();
      if (r.joinedRaw) r.warnings.push('Date Joined not recognised; set to today.');
    }
    const tier = parseInt(String(r.tier), 10);
    if ([10, 15, 20].indexOf(tier) < 0) {
      r.tier = 10;
      if (String(r._rawTier || '').trim() !== '') r.warnings.push('Annual Leave Days must be 10, 15 or 20; set to 10.');
    } else r.tier = tier;
    const sid = String(r.staffId == null ? '' : r.staffId).trim();
    if (sid && db.users.some((u) => u.staffId === sid && u.id !== r.matchId)) r.errors.push('Staff ID ' + sid + ' already exists.');
    r.staffId = sid;
    const supReg = normalizeReg(r.supReg);
    const supEmail = String(r.supEmail == null ? '' : r.supEmail).trim().toLowerCase();
    let sup = supReg ? db.users.find((u) => u.active && normalizeReg(u.reg_number) === supReg) : null;
    if (!sup) sup = supEmail ? db.users.find((u) => u.active && String(u.email || '').toLowerCase() === supEmail) : null;
    if (supEmail && !sup) {
      const fb = r.dept ? deptSupervisor(db, r.dept) : null;
      if (fb) {
        r.warnings.push('Supervisor not found; falls back to ' + fb.name + '.');
        r.supId = fb.id;
      } else {
        r.errors.push('Supervisor not found and no fallback in ' + (r.dept || 'this department') + '.');
      }
    } else if (sup && r.dept && sup.dept !== r.dept) {
      const fb2 = deptSupervisor(db, r.dept);
      if (fb2) {
        r.warnings.push('Supervisor is in ' + sup.dept + ', not ' + r.dept + '; falls back to ' + fb2.name + '.');
        r.supId = fb2.id;
      } else r.errors.push('Supervisor must be in the same department.');
    } else if (sup) r.supId = sup.id;
    else r.supId = null;
  });
}

export interface ImportCounts {
  ok: number;
  warn: number;
  err: number;
}

export function importCounts(rows: ImportRow[]): ImportCounts {
  const c = { ok: 0, warn: 0, err: 0 };
  rows.forEach((r) => {
    if (r.action === 'skip') {
      c.warn++;
      return;
    }
    if (r.errors.length) c.err++;
    else if (r.warnings.length) c.warn++;
    else c.ok++;
  });
  return c;
}

export interface ApplyResult {
  created: number;
  updated: number;
  skipped: number;
  newDepts: string[];
}

/** Apply validated rows to db. Returns a summary for the toast + audit record. */
export function applyImport(db: DB, rows: ImportRow[], opts: ValidateOpts): ApplyResult {
  let created = 0;
  let updated = 0;
  let skipped = 0;
  const newDepts: Record<string, boolean> = {};
  rows.forEach((r) => {
    if (r.action === 'skip') {
      skipped++;
      return;
    }
    if (r.errors.length) return;
    if (r.dept && db.departments.indexOf(r.dept) < 0 && opts.createDept) {
      db.departments.push(r.dept);
      newDepts[r.dept] = true;
    }
    if (r.action === 'update' && r.matchId) {
      const u = userById(db, r.matchId);
      if (!u) return;
      u.name = String(r.name).trim();
      if (r.reg && !db.users.some((x) => x.id !== u.id && normalizeReg(x.reg_number) === r.reg)) u.reg_number = r.reg;
      if (r.email) u.email = r.email;
      u.title = String(r.title).trim();
      u.dept = r.dept!;
      u.role = r.role as User['role'];
      if (r.supId) u.supervisorId = r.supId;
      u.gender = r.gender || '';
      u.employmentStatus = r.status!;
      u.dateJoined = r.joined!;
      u.annualTier = r.tier!;
      updated++;
    } else {
      const id = Math.max(0, ...db.users.map((x) => x.id)) + 1;
      db.users.push({
        id,
        staffId: r.staffId || 'EMP-' + String(id).padStart(4, '0'),
        reg_number: r.reg || 'JB' + (1000 + id),
        name: String(r.name).trim(),
        email: r.email || '',
        title: String(r.title).trim(),
        dept: r.dept!,
        role: r.role as User['role'],
        supervisorId: r.supId ?? null,
        gender: r.gender || '',
        employmentStatus: r.status!,
        dateJoined: r.joined!,
        annualTier: r.tier!,
        photo: null,
        prefs: { sound: true },
        active: true,
        passwordHash: hashPw('password'),
        must_change_password: true,
      });
      db.types.forEach((t) => {
        db.entitlements.push({ userId: id, type: t.name, year: new Date().getFullYear(), days: t.entitlement });
      });
      created++;
    }
  });
  return { created, updated, skipped, newDepts: Object.keys(newDepts) };
}

export const TEMPLATE_HEAD = [
  'Full Name',
  'Reg Number',
  'Email',
  'Job Title',
  'Department',
  'Role',
  'Staff ID',
  'Supervisor Reg',
  'Gender',
  'Employment Status',
  'Date Joined',
  'Annual Leave Days',
];
