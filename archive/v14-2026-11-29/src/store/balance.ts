/** Store-level balance + validation over a Database snapshot. */
import { computeBalance, type Balance } from '../lib/balance.ts';
import { countWorkingDays, monthsOfService } from '../lib/dates.ts';
import { checkEligibility, entitlementFor, typeKeyOf } from '../policy/leavePolicy.ts';
import type { Database } from './types.ts';

function holidaySet(db: Database): Set<string> {
  return new Set(db.holidays.map((h) => h.date));
}

export function entitlementDays(db: Database, userId: number, type: string): number {
  const year = new Date().getFullYear();
  const row = db.entitlements.find((e) => e.userId === userId && e.type === type && e.year === year);
  if (row) return row.days;
  const t = db.types.find((x) => x.name === type);
  return t?.entitlement ?? 0;
}

export function usedDays(db: Database, userId: number, type: string, status: string): number {
  const holidays = holidaySet(db);
  return db.leaves
    .filter((l) => l.userId === userId && l.type === type && l.status === status)
    .reduce((sum, l) => {
      const user = db.users.find((u) => u.id === userId);
      return sum + countWorkingDays(l.start, l.end, user?.dept, holidays);
    }, 0);
}

/** Single source: remaining = entitlement - approved - pending, never negative. */
export function balanceOf(db: Database, userId: number, type: string): Balance {
  const ent = entitlementDays(db, userId, type);
  const used = usedDays(db, userId, type, 'Approved');
  const pend = usedDays(db, userId, type, 'Pending');
  return computeBalance(ent, used, pend);
}

export function hasOverlap(
  db: Database,
  userId: number,
  start: string,
  end: string,
  excludeId?: number,
): boolean {
  return db.leaves.some(
    (l) =>
      l.userId === userId &&
      l.id !== excludeId &&
      ['Pending', 'Approved'].includes(l.status) &&
      !(end < l.start || start > l.end),
  );
}

/** Full submit-time validation. Returns an error message or null when valid. */
export function validateLeave(
  db: Database,
  userId: number,
  type: string,
  start: string,
  end: string,
  excludeId?: number,
): string | null {
  if (end < start) return 'End date must be on or after start date.';
  const user = db.users.find((u) => u.id === userId);
  const holidays = holidaySet(db);
  const days = countWorkingDays(start, end, user?.dept, holidays);
  if (days <= 0) return 'This period has no working days (off-days/holidays only).';
  if (hasOverlap(db, userId, start, end, excludeId)) {
    return 'These dates overlap an existing pending or approved request.';
  }
  const key = String(typeKeyOf(type));
  const annualTaken = usedDays(db, userId, 'Annual Leave', 'Approved');
  const elig = checkEligibility(user ?? null, key, annualTaken, monthsOfService(user?.dateJoined));
  if (!elig.ok) return elig.reason || `Not eligible for ${type}.`;
  const b = balanceOf(db, userId, type);
  const current = db.leaves.find((l) => l.id === excludeId);
  const extra =
    current && current.status === 'Pending'
      ? countWorkingDays(current.start, current.end, user?.dept, holidays)
      : 0;
  if (days > b.remaining + extra) {
    return `Not enough balance. Available: ${b.remaining} day(s), requested: ${days}.`;
  }
  return null;
}

/** Annual-tier entitlement helper (kept in store layer for SEED compat). */
export function annualEntitlementFor(user: { annualTier?: number }): number {
  return entitlementFor(user, 'annual');
}
