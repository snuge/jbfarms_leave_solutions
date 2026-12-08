/** Auth: reg-number login, lockout, password change. */
import { hashPassword } from '../lib/hash.ts';
import { isValidReg, normalizeReg } from '../lib/reg.ts';
import type { User } from '../store/types.ts';
import { DEFAULT_PASSWORD } from '../data/seed.ts';

export const MAX_ATTEMPTS = 5;
export const LOCKOUT_MS = 5 * 60 * 1000;

interface AttemptState {
  count: number;
  until: number;
}

const attempts = new Map<string, AttemptState>();

export function getAttempt(key: string): AttemptState {
  return attempts.get(key) ?? { count: 0, until: 0 };
}

export function isLockedOut(key: string, now = Date.now()): boolean {
  return (attempts.get(key)?.until ?? 0) > now;
}

export function recordAttempt(key: string, ok: boolean): void {
  if (ok) {
    attempts.delete(key);
    return;
  }
  const prev = getAttempt(key);
  const count = prev.count + 1;
  attempts.set(key, {
    count,
    until: count >= MAX_ATTEMPTS ? Date.now() + LOCKOUT_MS : 0,
  });
}

export function verifyPassword(user: User, password: string): boolean {
  if (!user) return false;
  if (user.passwordHash) return user.passwordHash === hashPassword(password);
  return String(password) === DEFAULT_PASSWORD;
}

export type LoginResult =
  | { ok: true; user: User }
  | { ok: false; error: string };

export function login(users: User[], regInput: unknown, password: string): LoginResult {
  const reg = normalizeReg(regInput);
  if (!reg || !isValidReg(reg)) {
    return { ok: false, error: 'Enter a valid registration number, e.g. JB1001.' };
  }
  if (isLockedOut(reg)) {
    return { ok: false, error: 'Too many failed attempts. Try again in a few minutes.' };
  }
  const user = users.find((u) => (u.reg_number ?? '').toUpperCase() === reg && u.active);
  if (!user || !verifyPassword(user, password)) {
    recordAttempt(reg, false);
    return { ok: false, error: 'Invalid registration number or password.' };
  }
  recordAttempt(reg, true);
  return { ok: true, user };
}

export function changePassword(
  user: User,
  current: string,
  next: string,
): { ok: true } | { ok: false; error: string } {
  if (!verifyPassword(user, current)) {
    return { ok: false, error: 'Current password is incorrect.' };
  }
  if (String(next).length < 8) {
    return { ok: false, error: 'New password must be at least 8 characters.' };
  }
  if (next === current) {
    return { ok: false, error: 'New password must differ from the current one.' };
  }
  user.passwordHash = hashPassword(next);
  user.must_change_password = false;
  return { ok: true };
}
