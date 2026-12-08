// Port of js/policy.js — handbook policy, single source of truth.
import type { User } from './types';

export const ENFORCE_ELIGIBILITY = true;
export const DEFAULT_ANNUAL_TIER = 10;
export const ANNUAL_NOTICE_DAYS = 14;

export interface PolicyType {
  key: string;
  name: string;
  days: number | number[];
  docRequired: boolean;
  note: string;
}

export const policyTypes: Record<string, PolicyType> = {
  annual: {
    key: 'annual',
    name: 'Annual Leave',
    days: [10, 15, 20],
    docRequired: false,
    note: 'Granted yearly, usable Jan-Dec. Apply to HR at least 2 weeks ahead; approved by Line Manager and Head of Department.',
  },
  sick: {
    key: 'sick',
    name: 'Sick Leave',
    days: 15,
    docRequired: true,
    note: 'Absence over 24h through ill health. Medical proof authenticated within first 3 days. Cap carried from v10; handbook pages give no cap.',
  },
  casual: {
    key: 'casual',
    name: 'Casual Leave',
    days: 5,
    docRequired: false,
    note: 'Max 5 paid days. Only when not yet confirmed, or confirmed with annual leave exhausted.',
  },
  exam: {
    key: 'exam',
    name: 'Study / Exam Leave',
    days: 10,
    docRequired: true,
    note: '10 working days in addition to annual leave, includes re-sits. Prior line-manager and HOD approval.',
  },
  maternity: {
    key: 'maternity',
    name: 'Maternity Leave',
    days: 60,
    docRequired: true,
    note: '60 working days. Full pay with permanent appointment and 12 months continuous service at leave start; else unpaid.',
  },
};

/** Annual entitlement for a user: tier 10|15|20, default 10. */
export function entitlementFor(user: Pick<User, 'annualTier'> | null | undefined, typeKey: string): number {
  const t = policyTypes[typeKey];
  if (!t) return 0;
  if (typeKey === 'annual') {
    const tier = user && user.annualTier ? user.annualTier : DEFAULT_ANNUAL_TIER;
    return (t.days as number[]).indexOf(tier) >= 0 ? tier : DEFAULT_ANNUAL_TIER;
  }
  return t.days as number;
}

/** Remaining balance given approved working days already taken. */
export function policyBalance(
  user: Pick<User, 'annualTier'> | null | undefined,
  typeKey: string,
  takenDays: number,
): number {
  return entitlementFor(user, typeKey) - (takenDays || 0);
}

export const eligibleGenders: Record<string, string[]> = {
  annual: ['Female', 'Male', ''],
  sick: ['Female', 'Male', ''],
  casual: ['Female', 'Male', ''],
  exam: ['Female', 'Male', ''],
  maternity: ['Female'],
};

/** Type keys the user may see and request. Used to hide ineligible types. */
export function eligibleTypeKeys(user: Pick<User, 'gender'> | null | undefined): string[] {
  return Object.keys(policyTypes).filter((k) => {
    const g = eligibleGenders[k] || ['Female', 'Male', ''];
    return g.indexOf(user ? user.gender || '' : '') >= 0;
  });
}

export interface Eligibility {
  ok: boolean;
  reason: string;
  unpaid: boolean;
}

/** Eligibility check. Honors ENFORCE_ELIGIBILITY. */
export function eligibility(
  user: Pick<User, 'gender' | 'employmentStatus' | 'dateJoined' | 'annualTier'> | null | undefined,
  typeKey: string,
  annualTaken: number,
): Eligibility {
  if (!ENFORCE_ELIGIBILITY) return { ok: true, reason: '', unpaid: false };
  const status = user ? user.employmentStatus : '';
  const confirmed = status === 'Confirmed';
  if (typeKey === 'casual' && confirmed && policyBalance(user, 'annual', annualTaken) > 0) {
    return { ok: false, reason: 'Available once your annual leave is used up', unpaid: false };
  }
  if (typeKey === 'maternity') {
    if (user && user.gender !== 'Female')
      return { ok: false, reason: 'Maternity leave applies to female employees', unpaid: false };
    const months = monthsOfService(user);
    const permanent = status === 'Confirmed' || status === 'Permanent';
    if (!permanent || months < 12) return { ok: true, reason: 'Leave without pay', unpaid: true };
  }
  return { ok: true, reason: '', unpaid: false };
}

/** Whole months of continuous service to today. Pure helper for eligibility. */
export function monthsOfService(user: { dateJoined?: string } | null | undefined): number {
  if (!user || !user.dateJoined) return 0;
  const a = new Date(user.dateJoined);
  const b = new Date();
  return (b.getFullYear() - a.getFullYear()) * 12 + (b.getMonth() - a.getMonth());
}
