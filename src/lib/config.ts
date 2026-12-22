import type { User } from '../types';

export const STORE_KEY = 'jbfarms-v13';
export const LEGACY_STORE_KEYS = ['jbfarms-v12'];
export const DEFAULT_PASSWORD = 'password';
export const FORCE_PASSWORD_CHANGE_ON_FIRST_LOGIN = true;
// Temporary build-phase toggle: flip to false before final launch to remove Quick Sign-In and re-enable forced first-login password rotation.
export const ENABLE_QUICK_SIGN_IN = true;
export const APP_VERSION = 'V15';
export const VAPID_PUBLIC_KEY: string | null = null;
export const ANNUAL_NOTICE_DAYS = 14;
export const DEFAULT_ANNUAL_TIER = 10;

export const APPROVAL_CHAIN: Record<User['role'], string[]> = {
  EMPLOYEE: ['SUPERVISOR', 'MANAGER', 'HR_MANAGER'],
  SUPERVISOR: ['MANAGER', 'HR_MANAGER'],
  MANAGER: ['HR_MANAGER'],
  HR_OFFICER: ['HR_MANAGER'],
  HR_MANAGER: ['GM'],
};

export const ROLE_LABELS: Record<User['role'], string> = {
  EMPLOYEE: 'Employee',
  SUPERVISOR: 'Supervisor',
  MANAGER: 'Manager',
  HR_MANAGER: 'HR Manager',
  HR_OFFICER: 'HR Officer',
};

export const TYPE_KEYS: Record<string, string> = {
  annual: 'Annual Leave',
  sick: 'Sick Leave',
  casual: 'Casual Leave',
  exam: 'Exam Leave',
  maternity: 'Maternity Leave',
};

export function typeKeyForName(name: string): string {
  const lower = String(name || '').trim().toLowerCase();
  if (lower === 'study / exam leave' || lower === 'study leave' || lower === 'exam leave') return 'exam';
  for (const k of Object.keys(TYPE_KEYS)) {
    if (TYPE_KEYS[k].toLowerCase() === lower) return k;
  }
  return name;
}

export const CC_BY_DEPT: Record<string, string> = {
  Mill: 'Mill Manager',
  Crushing: 'Crushing Manager',
  Plantations: 'Plantation Manager',
  Admin: 'Admin Manager',
  Security: 'CSO',
  Account: 'CFO',
  'QC/QA': 'QC/QA Manager',
  Store: 'Store Manager',
  'Kernel Recovery': 'Kernel Recovery Manager',
  Facility: 'Facility Manager',
  Workshop: 'Workshop Manager',
};

export const OFFICE_ADDR = '8, Okuwa Avenue off Okun-Owa Road, Odogbolu';
export const SIGN_NAME = 'Adaeze Okafor';
export const SIGN_TITLE = 'HR Manager';
