import * as XLSX from 'xlsx';
import type { Db, User } from '../types';
import { DEFAULT_PASSWORD, FORCE_PASSWORD_CHANGE_ON_FIRST_LOGIN } from './config';
import { hashPassword, iso, normalizeReg } from './core';

export interface ImportRow {
  line: number;
  name?: string;
  email?: string;
  reg: string;
  title?: string;
  dept?: string;
  role?: string;
  staffId: string;
  supEmail?: string;
  supReg?: string;
  supId: number | null;
  gender: string;
  status: string;
  joined: string;
  joinedRaw?: unknown;
  tier: number;
  errors: string[];
  warnings: string[];
  action: 'create' | 'update' | 'skip';
  matchId: number | null;
}

const HEADERS: Array<[string, string]> = [
  ['fullname', 'name'], ['name', 'name'], ['email', 'email'],
  ['registrationnumber', 'reg'], ['regnumber', 'reg'], ['regno', 'reg'], ['reg', 'reg'], ['staffnumber', 'reg'],
  ['jobtitle', 'title'], ['designation', 'title'], ['title', 'title'],
  ['department', 'dept'], ['dept', 'dept'],
  ['role', 'role'], ['staffid', 'staffId'], ['staff', 'staffId'],
  ['supervisoremail', 'supEmail'], ['supervisor', 'supEmail'], ['supervisorreg', 'supReg'], ['supervisorregistrationnumber', 'supReg'],
  ['gender', 'gender'], ['sex', 'gender'],
  ['employmentstatus', 'status'], ['status', 'status'],
  ['datejoined', 'joined'], ['joined', 'joined'], ['startdate', 'joined'],
  ['annualleavedays', 'tier'], ['annual', 'tier'], ['tier', 'tier'],
];

function normHead(h: unknown): string | null {
  const k = String(h ?? '').toLowerCase().replace(/[^a-z]/g, '');
  for (const [raw, mapped] of HEADERS) if (raw === k) return mapped;
  return null;
}

function roleKey(v: unknown): User['role'] | null {
  const k = String(v ?? '').toLowerCase().replace(/[^a-z]/g, '');
  if (k === 'employee') return 'EMPLOYEE';
  if (k === 'supervisor') return 'SUPERVISOR';
  if (k === 'manager') return 'MANAGER';
  if (k === 'hrofficer') return 'HR_OFFICER';
  if (k === 'hrmanager') return 'HR_MANAGER';
  return null;
}

function parseDate(v: unknown): string | null {
  if (v == null || v === '') return null;
  if (typeof v === 'number' && isFinite(v)) {
    const ms = Math.round((v - 25569) * 86400 * 1000);
    const d = new Date(ms);
    return isNaN(+d) ? null : iso(d);
  }
  const s = String(v).trim();
  if (!s) return null;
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

function deptSupervisor(db: Db, dept: string | undefined): User | null {
  if (!dept) return null;
  return (
    db.users.find((u) => u.active && u.role === 'SUPERVISOR' && u.dept === dept) ||
    db.users.find((u) => u.active && u.role === 'MANAGER' && !u.isGM && u.dept === dept) ||
    null
  );
}

export async function parseImportFile(file: File): Promise<{ rows: ImportRow[]; fileName: string }> {
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: 'array' });
  const ws = wb.Sheets[wb.SheetNames[0]];
  const matrix = XLSX.utils.sheet_to_json(ws, { header: 1, defval: null, raw: true }) as unknown[][];
  if (!matrix.length) throw new Error('empty');
  if (matrix.length - 1 > 2000) throw new Error('Too many rows (max 2,000).');
  const head = matrix[0].map(normHead);
  const rows: ImportRow[] = [];
  for (let r = 1; r < matrix.length; r++) {
    const line = matrix[r];
    if (!line.some((c) => c !== null && c !== undefined && String(c).trim() !== '')) continue;
    const o: Record<string, unknown> = { line: r + 1 };
    for (let c = 0; c < head.length; c++) if (head[c]) o[head[c] as string] = line[c];
    rows.push({
      line: r + 1,
      name: o.name != null ? String(o.name).trim() : '',
      email: o.email != null ? String(o.email).trim() : '',
      reg: o.reg != null ? String(o.reg) : '',
      title: o.title != null ? String(o.title).trim() : '',
      dept: o.dept != null ? String(o.dept).trim() : '',
      role: o.role != null ? String(o.role).trim() : '',
      staffId: o.staffId != null ? String(o.staffId).trim() : '',
      supEmail: o.supEmail != null ? String(o.supEmail).trim() : '',
      supReg: o.supReg != null ? String(o.supReg).trim() : '',
      supId: null,
      gender: o.gender != null ? String(o.gender) : '',
      status: o.status != null ? String(o.status) : '',
      joined: o.joined != null ? String(o.joined) : '',
      joinedRaw: o.joined,
      tier: Number(o.tier) || 0,
      errors: [],
      warnings: [],
      action: 'create',
      matchId: null,
    });
  }
  return { rows, fileName: file.name };
}

export function validateRows(db: Db, rows: ImportRow[], opts: { update: boolean; createDept: boolean }): ImportRow[] {
  const seen: Record<string, boolean> = {};
  const existingReg: Record<string, User> = {};
  const existingMail: Record<string, User> = {};
  let maxNum = 1000;
  db.users.forEach((u) => {
    if (u.reg_number) existingReg[normalizeReg(u.reg_number)] = u;
    if (u.email) existingMail[String(u.email).toLowerCase()] = u;
    const m = /^JB(\d+)$/.exec(normalizeReg(u.reg_number || ''));
    if (m) maxNum = Math.max(maxNum, +m[1]);
  });
  let nextNum = maxNum + 1;

  return rows.map((raw) => {
    const r: ImportRow = { ...raw, errors: [], warnings: [], action: 'create', matchId: null };
    const cleanName = String(r.name ?? '').trim();
    if (!cleanName) r.errors.push('Full Name is required.');
    r.name = cleanName;

    let reg = normalizeReg(r.reg);
    if (!reg) {
      reg = 'JB' + nextNum++;
      r.warnings.push('Registration number missing; auto-assigned ' + reg + '.');
    } else if (!/^JB\d{2,6}$/.test(reg)) {
      r.errors.push('Registration number must look like JB1001.');
    } else if (seen[reg]) {
      r.errors.push('Duplicate registration number inside this file.');
    }
    if (reg) seen[reg] = true;
    r.reg = reg;

    const email = String(r.email ?? '').trim().toLowerCase();
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) r.errors.push('Email format looks wrong.');
    r.email = email;

    if (!String(r.title ?? '').trim()) r.errors.push('Job Title is required.');
    if (!String(r.dept ?? '').trim()) r.errors.push('Department is required.');
    const rk = roleKey(r.role);
    if (!rk) r.errors.push('Role must be Employee, Supervisor, Manager, HR Officer or HR Manager.');
    else r.role = rk;

    const hit = (r.reg && existingReg[r.reg]) || (r.email && existingMail[r.email]) || null;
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

    const g = String(r.gender ?? '').trim().toLowerCase();
    if (g === 'm' || g === 'male') r.gender = 'Male';
    else if (g === 'f' || g === 'female') r.gender = 'Female';
    else {
      if (String(r.gender ?? '').trim()) r.warnings.push('Gender not recognised; left unset.');
      r.gender = '';
    }

    const st = String(r.status ?? '').trim().toLowerCase();
    if (st === 'confirmed') r.status = 'Confirmed';
    else if (st === 'probation') r.status = 'Probation';
    else if (st === 'contract') r.status = 'Contract';
    else if (st === 'permanent') r.status = 'Permanent';
    else {
      if (String(r.status ?? '').trim()) r.warnings.push('Employment status not recognised; set to Confirmed.');
      r.status = 'Confirmed';
    }

    const rawJoined = r.joinedRaw !== undefined ? r.joinedRaw : r.joined;
    const rawJoinedText = rawJoined != null ? String(rawJoined).trim() : '';
    const jd = parseDate(rawJoined);
    if (jd) {
      r.joined = jd;
    } else {
      r.joined = new Date().toISOString().slice(0, 10);
      if (rawJoinedText) r.warnings.push('Date Joined not recognised; set to today.');
    }

    const tier = parseInt(String(r.tier), 10);
    if (![10, 15, 20].includes(tier)) {
      if (String(r.tier ?? '').trim() !== '' && String(r.tier) !== '0') {
        r.warnings.push('Annual Leave Days must be 10, 15 or 20; set to 10.');
      }
      r.tier = 10;
    } else {
      r.tier = tier as 10 | 15 | 20;
    }

    const sid = String(r.staffId ?? '').trim();
    if (sid && db.users.some((u) => u.staffId === sid && u.id !== r.matchId)) {
      r.errors.push('Staff ID ' + sid + ' already exists.');
    }
    r.staffId = sid;

    const supReg = normalizeReg(r.supReg);
    const supEmail = String(r.supEmail ?? '').trim().toLowerCase();
    const supProvided = Boolean(supReg || supEmail);
    let sup = supReg ? db.users.find((u) => u.active && normalizeReg(u.reg_number) === supReg) : null;
    if (!sup && supEmail) {
      sup = db.users.find((u) => u.active && String(u.email || '').toLowerCase() === supEmail) || null;
    }

    if (supProvided && !sup) {
      const fb = deptSupervisor(db, r.dept);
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
      } else {
        r.errors.push('Supervisor must be in the same department.');
      }
    } else if (sup) {
      r.supId = sup.id;
    } else {
      r.supId = null;
    }

    return r;
  });
}

export function applyImportRows(db: Db, rows: ImportRow[], createDept: boolean): { created: number; updated: number; skipped: number; newDepts: string[] } {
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
    if (r.dept && db.departments.indexOf(r.dept) < 0 && createDept) {
      db.departments.push(r.dept);
      newDepts[r.dept] = true;
    }
    if (r.action === 'update' && r.matchId) {
      const u = db.users.find((x) => x.id === r.matchId);
      if (!u) return;
      u.name = String(r.name).trim();
      if (r.reg && !db.users.some((x) => x.id !== u.id && normalizeReg(x.reg_number) === r.reg)) u.reg_number = r.reg;
      if (r.email) u.email = r.email;
      u.title = String(r.title).trim();
      u.dept = r.dept as string;
      u.role = r.role as User['role'];
      if (r.supId) u.supervisorId = r.supId;
      u.gender = (r.gender || '') as User['gender'];
      u.employmentStatus = r.status;
      u.dateJoined = r.joined;
      u.annualTier = r.tier as 10 | 15 | 20;
      const y = new Date().getFullYear();
      const ann = db.entitlements.find((x) => x.userId === u.id && x.type === 'Annual Leave' && x.year === y);
      if (ann) ann.days = u.annualTier;
      else db.entitlements.push({ userId: u.id, type: 'Annual Leave', year: y, days: u.annualTier });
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
        dept: r.dept as string,
        role: r.role as User['role'],
        supervisorId: r.supId,
        gender: (r.gender || '') as User['gender'],
        employmentStatus: r.status,
        dateJoined: r.joined,
        annualTier: r.tier as 10 | 15 | 20,
        photo: null,
        prefs: { sound: true },
        active: true,
        passwordHash: hashPassword(DEFAULT_PASSWORD),
        must_change_password: FORCE_PASSWORD_CHANGE_ON_FIRST_LOGIN,
      });
      db.types.forEach((t) => {
        db.entitlements.push({
          userId: id,
          type: t.name,
          year: new Date().getFullYear(),
          days: t.name === 'Annual Leave' ? (r.tier || 10) : t.entitlement,
        });
      });
      created++;
    }
  });
  return { created, updated, skipped, newDepts: Object.keys(newDepts) };
}

export function downloadTemplateXlsx() {
  const wb = XLSX.utils.book_new();
  const head = ['Full Name', 'Reg Number', 'Email', 'Job Title', 'Department', 'Role', 'Staff ID', 'Supervisor Reg', 'Gender', 'Employment Status', 'Date Joined', 'Annual Leave Days'];
  const ws = XLSX.utils.aoa_to_sheet([head, ['Adaeze Obi', 'JB1060', 'adaeze.obi@jbfarms.ng', 'Field Assistant', 'Plantations', 'Employee', '', 'JB1020', 'F', 'Confirmed', '15/03/2023', 15]]);
  ws['!cols'] = head.map(() => ({ wch: 22 }));
  XLSX.utils.book_append_sheet(wb, ws, 'Employees');
  const notes = [
    ['Allowed values'],
    ['Reg Number: JB plus digits (e.g. JB1060). Missing numbers are auto-assigned.'],
    ['Role: Employee, Supervisor, Manager, HR Officer, HR Manager'],
    ['Gender: M or F (Male/Female also accepted)'],
    ['Employment Status: Confirmed, Probation or Contract'],
    ['Annual Leave Days: 10, 15 or 20 (anything else becomes 10)'],
    ['Date Joined: DD/MM/YYYY, ISO dates, or Excel dates'],
    ['Supervisor Reg: must exist, ideally in the same department (email also accepted)'],
    ['Duplicate registration numbers in the file are rejected; existing accounts update only if the Update box is ticked.'],
    ['New accounts start with the default password and must rotate it on first sign-in.'],
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(notes), 'Notes');
  XLSX.writeFile(wb, 'employee-import-template.xlsx');
}

export function downloadTemplateCsv() {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(
    new Blob(
      [['Full Name', 'Reg Number', 'Email', 'Job Title', 'Department', 'Role', 'Staff ID', 'Supervisor Reg', 'Gender', 'Employment Status', 'Date Joined', 'Annual Leave Days'].join(',') + '\n'],
      { type: 'text/csv' },
    ),
  );
  a.download = 'employee-import-template.csv';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
