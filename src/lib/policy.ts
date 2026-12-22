import type { LeaveType, User } from '../types';
import { DEFAULT_ANNUAL_TIER, typeKeyForName } from './config';

// Handbook policy, single source of truth.
export const ENFORCE_ELIGIBILITY = true;

export const POLICY_TYPES = {
  annual: { key: 'annual', name: 'Annual Leave', days: [10, 15, 20] as const, docRequired: false, note: 'Granted yearly, usable Jan-Dec. Apply to HR at least 2 weeks ahead; approved by Line Manager and Head of Department.' },
  sick: { key: 'sick', name: 'Sick Leave', days: 15, docRequired: true, note: 'Absence over 24h through ill health. Medical proof authenticated within first 3 days.' },
  casual: { key: 'casual', name: 'Casual Leave', days: 5, docRequired: false, note: 'Max 5 paid days. Only when not yet confirmed, or confirmed with annual leave exhausted.' },
  exam: { key: 'exam', name: 'Exam Leave', days: 10, docRequired: true, note: '10 working days in addition to annual leave, includes re-sits. Prior line-manager and HOD approval.' },
  maternity: { key: 'maternity', name: 'Maternity Leave', days: 60, docRequired: true, note: '60 working days. Full pay with permanent appointment and 12 months continuous service at leave start; else unpaid.' },
};

export type PolicyKey = keyof typeof POLICY_TYPES;

export function entitlementForPolicy(user: Pick<User, 'annualTier'> | null, typeKey: string): number {
  const t = (POLICY_TYPES as Record<string, { days: number | readonly number[] }>)[typeKey];
  if (!t) return 0;
  if (typeKey === 'annual') {
    const tier = user?.annualTier ?? DEFAULT_ANNUAL_TIER;
    return (t.days as readonly number[]).includes(tier) ? tier : DEFAULT_ANNUAL_TIER;
  }
  return t.days as number;
}

export function policyBalance(user: Pick<User, 'annualTier'> | null, typeKey: string, takenDays: number): number {
  return entitlementForPolicy(user, typeKey) - (takenDays || 0);
}

export const ELIGIBLE_GENDERS: Record<string, Array<'Female' | 'Male' | ''>> = {
  annual: ['Female', 'Male', ''],
  sick: ['Female', 'Male', ''],
  casual: ['Female', 'Male', ''],
  exam: ['Female', 'Male', ''],
  maternity: ['Female'],
};

export function isTypeEligibleForUser(
  user: Pick<User, 'gender'> | null,
  leaveType: Pick<LeaveType, 'key' | 'name' | 'eligibleGenders'>,
): boolean {
  const gender = user?.gender ?? '';
  if (leaveType.eligibleGenders && leaveType.eligibleGenders.length > 0) {
    return leaveType.eligibleGenders.includes(gender);
  }
  const key = leaveType.key || typeKeyForName(leaveType.name);
  const allowed = ELIGIBLE_GENDERS[key];
  // Any custom HR leave type not in ELIGIBLE_GENDERS defaults to all genders.
  if (!allowed) return true;
  return allowed.includes(gender);
}

export function eligibleLeaveTypes(
  user: Pick<User, 'gender'> | null,
  types: LeaveType[],
  enforce = ENFORCE_ELIGIBILITY,
): LeaveType[] {
  return types.filter((t) => t.active && (!enforce || isTypeEligibleForUser(user, t)));
}

export function eligibleTypeKeys(user: Pick<User, 'gender'> | null): PolicyKey[] {
  return (Object.keys(POLICY_TYPES) as PolicyKey[]).filter((k) => {
    const g = ELIGIBLE_GENDERS[k] || ['Female', 'Male', ''];
    return g.includes(user?.gender ?? '');
  });
}

export function monthsOfService(user: Pick<User, 'dateJoined'> | null): number {
  if (!user || !user.dateJoined) return 0;
  const a = new Date(user.dateJoined);
  const b = new Date();
  return (b.getFullYear() - a.getFullYear()) * 12 + (b.getMonth() - a.getMonth());
}

export function eligibility(
  user: Pick<User, 'gender' | 'employmentStatus' | 'annualTier' | 'dateJoined'> | null,
  typeKey: string,
  annualTaken: number,
  leaveType?: Pick<LeaveType, 'key' | 'name' | 'eligibleGenders'>,
  enforce = ENFORCE_ELIGIBILITY,
): { ok: boolean; reason: string; unpaid: boolean } {
  if (!enforce) return { ok: true, reason: '', unpaid: false };
  if (leaveType && !isTypeEligibleForUser(user, leaveType)) {
    if (typeKey === 'maternity') {
      return { ok: false, reason: 'Maternity leave applies to female employees', unpaid: false };
    }
    return { ok: false, reason: `Not eligible for ${leaveType.name}.`, unpaid: false };
  }
  const status = user?.employmentStatus ?? '';
  const confirmed = status === 'Confirmed' || status === 'Permanent';
  if (typeKey === 'casual' && confirmed && policyBalance(user, 'annual', annualTaken) > 0) {
    return { ok: false, reason: 'Available once your annual leave is used up', unpaid: false };
  }
  if (typeKey === 'maternity') {
    if (user?.gender !== 'Female') return { ok: false, reason: 'Maternity leave applies to female employees', unpaid: false };
    const months = monthsOfService(user);
    if (!confirmed || months < 12) return { ok: true, reason: 'Leave without pay', unpaid: true };
  }
  return { ok: true, reason: '', unpaid: false };
}
