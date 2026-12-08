/** CSV import: header synonyms, row mapping, validation. */
import { isValidReg, normalizeReg } from './reg.ts';

export interface RawRow {
  line: number;
  name?: string;
  email?: string;
  reg?: string;
  title?: string;
  dept?: string;
  role?: string;
  staffId?: string;
  supEmail?: string;
  supReg?: string;
  gender?: string;
  status?: string;
  joined?: string;
  tier?: string;
  [key: string]: string | number | string[] | null | undefined;
}

export interface CheckedRow extends RawRow {
  errors: string[];
  warnings: string[];
  action: 'create' | 'update' | 'skip';
  matchId: number | null;
  supId: number | null;
}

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

function normHead(h: unknown): string | null {
  const k = String(h ?? '').toLowerCase().replace(/[^a-z]/g, '');
  const hit = HEADERS.find(([alias]) => alias === k);
  return hit ? hit[1] : null;
}

export function roleKey(v: unknown): string | null {
  const k = String(v ?? '').toLowerCase().replace(/[^a-z]/g, '');
  if (k === 'employee') return 'EMPLOYEE';
  if (k === 'supervisor') return 'SUPERVISOR';
  if (k === 'manager') return 'MANAGER';
  if (k === 'hrofficer') return 'HR_OFFICER';
  if (k === 'hrmanager') return 'HR_MANAGER';
  return null;
}

export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          quoted = false;
        }
      } else {
        cell += c;
      }
    } else if (c === '"') {
      quoted = true;
    } else if (c === ',') {
      row.push(cell);
      cell = '';
    } else if (c === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else if (c === '\r') {
      continue;
    } else {
      cell += c;
    }
  }
  row.push(cell);
  rows.push(row);
  return rows.filter((r) => r.some((c) => c.trim() !== ''));
}

export function mapRows(matrix: string[][]): RawRow[] {
  if (!matrix.length) return [];
  const head = matrix[0].map(normHead);
  const out: RawRow[] = [];
  for (let r = 1; r < matrix.length; r++) {
    const line = matrix[r];
    if (!line.some((c) => String(c ?? '').trim() !== '')) continue;
    const o: RawRow = { line: r + 1 };
    for (let c = 0; c < head.length; c++) {
      if (head[c]) o[head[c] as string] = line[c]?.trim() ?? '';
    }
    out.push(o);
  }
  return out;
}

export interface DirectoryUser {
  id: number;
  name: string;
  email: string;
  reg_number: string;
  active: boolean;
  role: string;
  dept: string;
  staffId?: string;
}

/** Validate rows against the directory. Mutates copies and returns them checked. */
export function validateRows(
  rows: RawRow[],
  users: DirectoryUser[],
  departments: string[],
  opts: { update: boolean; createDept: boolean },
): CheckedRow[] {
  const seen = new Set<string>();
  const byReg = new Map<string, DirectoryUser>();
  const byMail = new Map<string, DirectoryUser>();
  let maxNum = 1000;
  users.forEach((u) => {
    if (u.reg_number) byReg.set(normalizeReg(u.reg_number), u);
    if (u.email) byMail.set(u.email.toLowerCase(), u);
    const m = /^JB(\d+)$/.exec(normalizeReg(u.reg_number ?? ''));
    if (m) maxNum = Math.max(maxNum, Number(m[1]));
  });
  let nextNum = maxNum + 1;

  return rows.map((src) => {
    const r: CheckedRow = {
      ...src,
      errors: [],
      warnings: [],
      action: 'create',
      matchId: null,
      supId: null,
    };
    let reg = normalizeReg(r.reg ?? '');
    if (!reg) {
      reg = `JB${nextNum++}`;
      r.warnings.push(`Registration number missing; auto-assigned ${reg}.`);
    } else if (!isValidReg(reg)) {
      r.errors.push('Registration number must look like JB1001.');
    } else if (seen.has(reg)) {
      r.errors.push('Duplicate registration number inside this file.');
    }
    if (reg) seen.add(reg);
    r.reg = reg;

    const email = String(r.email ?? '').trim().toLowerCase();
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) r.errors.push('Email format looks wrong.');
    r.email = email;

    if (!String(r.title ?? '').trim()) r.errors.push('Job Title is required.');
    if (!String(r.name ?? '').trim()) r.errors.push('Full Name is required.');
    if (!String(r.dept ?? '').trim()) r.errors.push('Department is required.');
    const rk = roleKey(r.role);
    if (!rk) r.errors.push('Role must be Employee, Supervisor, Manager, HR Officer or HR Manager.');
    else r.role = rk;

    const hit = (reg && byReg.get(reg)) || (email && byMail.get(email)) || null;
    if (hit) {
      if (opts.update) {
        r.action = 'update';
        r.matchId = hit.id;
      } else {
        r.action = 'skip';
        r.warnings.push('Exists already; skipped (turn on Update to overwrite).');
      }
    }

    if (r.dept && !departments.includes(r.dept)) {
      if (opts.createDept) r.warnings.push(`New department "${r.dept}" will be created.`);
      else r.errors.push(`Unknown department "${r.dept}".`);
    }

    const g = String(r.gender ?? '').trim().toLowerCase();
    if (g === 'm' || g === 'male') r.gender = 'Male';
    else if (g === 'f' || g === 'female') r.gender = 'Female';
    else {
      r.gender = '';
      if (String(src.gender ?? '').trim()) r.warnings.push('Gender not recognised; left unset.');
    }

    const st = String(r.status ?? '').trim().toLowerCase();
    if (st === 'confirmed' || st === 'probation' || st === 'contract') {
      r.status = st[0].toUpperCase() + st.slice(1);
    } else {
      r.status = 'Confirmed';
      if (String(src.status ?? '').trim()) r.warnings.push('Employment status not recognised; set to Confirmed.');
    }

    const tier = parseInt(String(r.tier ?? ''), 10);
    if (![10, 15, 20].includes(tier)) {
      r.tier = '10';
      if (String(src.tier ?? '').trim() !== '') r.warnings.push('Annual Leave Days must be 10, 15 or 20; set to 10.');
    } else {
      r.tier = String(tier);
    }

    return r;
  });
}

export function importCounts(rows: CheckedRow[]): { ok: number; warn: number; err: number } {
  const c = { ok: 0, warn: 0, err: 0 };
  rows.forEach((r) => {
    if (r.action === 'skip') c.warn++;
    else if (r.errors.length) c.err++;
    else if (r.warnings.length) c.warn++;
    else c.ok++;
  });
  return c;
}

export const IMPORT_TEMPLATE_HEAD =
  'Full Name,Reg Number,Email,Job Title,Department,Role,Staff ID,Supervisor Reg,Gender,Employment Status,Date Joined,Annual Leave Days';
