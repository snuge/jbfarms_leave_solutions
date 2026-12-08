/** Handbook leave policy — the single source of truth for entitlements. */

export type LeaveTypeKey = 'annual' | 'sick' | 'casual' | 'exam' | 'maternity';

export interface PolicyType {
  key: LeaveTypeKey;
  name: string;
  days: number | number[];
  docRequired: boolean;
  note: string;
}

export const POLICY_TYPES: Record<LeaveTypeKey, PolicyType> = {
  annual: {
    key: 'annual',
    name: 'Annual Leave',
    days: [10, 15, 20],
    docRequired: false,
    note: 'Granted yearly, usable Jan-Dec. Apply to HR at least 2 weeks ahead.',
  },
  sick: {
    key: 'sick',
    name: 'Sick Leave',
    days: 15,
    docRequired: true,
    note: 'Absence over 24h through ill health. Medical proof within first 3 days.',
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
    note: '10 working days in addition to annual leave, includes re-sits.',
  },
  maternity: {
    key: 'maternity',
    name: 'Maternity Leave',
    days: 60,
    docRequired: true,
    note: '60 working days. Full pay with permanent appointment and 12 months continuous service.',
  },
};

export const TYPE_NAMES: Record<LeaveTypeKey, string> = {
  annual: 'Annual Leave',
  sick: 'Sick Leave',
  casual: 'Casual Leave',
  exam: 'Exam Leave',
  maternity: 'Maternity Leave',
};

export const TYPE_KEY_BY_NAME: Record<string, LeaveTypeKey> = {
  'Annual Leave': 'annual',
  'Sick Leave': 'sick',
  'Casual Leave': 'casual',
  'Exam Leave': 'exam',
  'Study / Exam Leave': 'exam',
  'Maternity Leave': 'maternity',
};

export function typeKeyOf(typeName: string): LeaveTypeKey | string {
  return TYPE_KEY_BY_NAME[typeName] ?? typeName;
}

export const DEFAULT_ANNUAL_TIER = 10;
export const ANNUAL_NOTICE_DAYS = 14;

export interface PolicyUser {
  gender?: string;
  employmentStatus?: string;
  dateJoined?: string;
  annualTier?: number;
}

/** Annual entitlement for a user: tier 10|15|20, default 10. */
export function entitlementFor(user: PolicyUser | null | undefined, typeKey: string): number {
  const t = (POLICY_TYPES as Record<string, PolicyType>)[typeKey];
  if (!t) return 0;
  if (typeKey === 'annual') {
    const tier = user?.annualTier ?? DEFAULT_ANNUAL_TIER;
    return Array.isArray(t.days) && t.days.includes(tier) ? tier : DEFAULT_ANNUAL_TIER;
  }
  return t.days as number;
}

/** Data-driven gender eligibility — maternity is female-only. */
export const ELIGIBLE_GENDERS: Record<string, string[]> = {
  annual: ['Female', 'Male', ''],
  sick: ['Female', 'Male', ''],
  casual: ['Female', 'Male', ''],
  exam: ['Female', 'Male', ''],
  maternity: ['Female'],
};

export function eligibleTypeKeys(user: PolicyUser | null | undefined): LeaveTypeKey[] {
  const gender = user?.gender ?? '';
  return (Object.keys(POLICY_TYPES) as LeaveTypeKey[]).filter((k) =>
    (ELIGIBLE_GENDERS[k] ?? ['Female', 'Male', '']).includes(gender),
  );
}

export interface Eligibility {
  ok: boolean;
  reason: string;
  unpaid: boolean;
}

export function checkEligibility(
  user: PolicyUser | null | undefined,
  typeKey: string,
  annualTaken: number,
  months: number,
): Eligibility {
  const status = user?.employmentStatus ?? '';
  const confirmed = status === 'Confirmed';
  if (typeKey === 'casual' && confirmed && entitlementFor(user, 'annual') - (annualTaken || 0) > 0) {
    return { ok: false, reason: 'Available once your annual leave is used up', unpaid: false };
  }
  if (typeKey === 'maternity') {
    if (user?.gender !== 'Female') {
      return { ok: false, reason: 'Maternity leave applies to female employees', unpaid: false };
    }
    const permanent = status === 'Confirmed' || status === 'Permanent';
    if (!permanent || months < 12) {
      return { ok: true, reason: 'Leave without pay', unpaid: true };
    }
  }
  return { ok: true, reason: '', unpaid: false };
}
