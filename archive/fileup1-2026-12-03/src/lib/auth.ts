// Port of js/auth.js — sign-in by registration number, hashed password, lockout,
// force-change. Browser sessionStorage backs the attempt counter, as in legacy.
import { isValidReg, normalizeReg, shaHex } from './v13';
import type { DB, User } from './types';

export function hashPassword(pw: string): string {
  try {
    return shaHex('v13$' + String(pw));
  } catch {
    let h = 0;
    const s = String(pw);
    for (let i = 0; i < s.length; i++) {
      h = (Math.imul(h, 31) + s.charCodeAt(i)) | 0;
    }
    return 'h' + (h >>> 0).toString(16);
  }
}

export function verifyPassword(u: User | undefined, pw: string): boolean {
  if (!u) return false;
  if (u.passwordHash) return u.passwordHash === hashPassword(pw);
  return String(pw) === 'password';
}

export function greetingText(u: User): [title: string, sub: string] {
  const h = new Date().getHours();
  const g = h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
  const sub =
    u.isGM || u.role === 'HR_MANAGER'
      ? 'Here is the full JB Farms leave picture for today.'
      : u.role === 'SUPERVISOR' || u.role === 'MANAGER'
        ? 'Your team queue and who is off today are ready.'
        : u.role === 'HR_OFFICER'
          ? 'Imports, records and reports are ready for today.'
          : 'Your balances and applications are up to date.';
  return [g + ', ' + u.name.split(' ')[0], sub];
}

interface Attempts {
  [reg: string]: { n: number; until: number };
}

function loginAttempts(): Attempts {
  try {
    return JSON.parse(sessionStorage.getItem('v13-attempts') || '{}');
  } catch {
    return {};
  }
}

export function recordAttempt(key: string, ok: boolean): void {
  const m = loginAttempts();
  if (ok) {
    delete m[key];
  } else {
    const prev = m[key] ? m[key].n : 0;
    const n = prev + 1;
    m[key] = { n, until: n >= 5 ? Date.now() + 5 * 60 * 1000 : 0 };
  }
  try {
    sessionStorage.setItem('v13-attempts', JSON.stringify(m));
  } catch {
    /* ignore */
  }
}

export function lockedOut(key: string): boolean {
  const m = loginAttempts()[key];
  return !!(m && m.until && Date.now() < m.until);
}

export type LoginResult =
  | { ok: true; user: User; mustChangePassword: boolean }
  | { ok: false; error: string };

export function attemptLogin(db: DB, regInput: string, password: string): LoginResult {
  const reg = normalizeReg(regInput);
  if (!reg || !isValidReg(reg)) return { ok: false, error: 'Enter a valid registration number, e.g. JB1001.' };
  if (lockedOut(reg)) return { ok: false, error: 'Too many failed attempts. Try again in a few minutes.' };
  const u = db.users.find((x) => (x.reg_number || '').toUpperCase() === reg && x.active);
  if (!u || !verifyPassword(u, password)) {
    recordAttempt(reg, false);
    return { ok: false, error: 'Invalid registration number or password.' };
  }
  recordAttempt(reg, true);
  return { ok: true, user: u, mustChangePassword: !!u.must_change_password };
}
