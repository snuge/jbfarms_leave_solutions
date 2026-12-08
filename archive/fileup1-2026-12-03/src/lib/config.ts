// Port of js/config.js — app-wide constants. Typed, no globals.
import type { Role } from './types';

export const STORE_KEY = 'jbfarms-v13';
export const LEGACY_STORE_KEYS = ['jbfarms-v12'];
export const DEFAULT_PASSWORD = 'password';
export const FORCE_PASSWORD_CHANGE_ON_FIRST_LOGIN = true;
export const APP_VERSION = 'V13';
export const DEMO_MODE = false;
/** Web Push sender key. Null until the owner provisions VAPID keys + sender. */
export const VAPID_PUBLIC_KEY: string | null = null;

export const APPROVAL_CHAIN: Record<Role, string[]> = {
  EMPLOYEE: ['SUPERVISOR', 'MANAGER', 'HR_MANAGER'],
  SUPERVISOR: ['MANAGER', 'HR_MANAGER'],
  MANAGER: ['HR_MANAGER'],
  HR_OFFICER: ['HR_MANAGER'],
  HR_MANAGER: ['GM'],
};

export const ROLE_LABELS: Record<Role, string> = {
  EMPLOYEE: 'Employee',
  SUPERVISOR: 'Supervisor',
  MANAGER: 'Manager',
  HR_MANAGER: 'HR Manager',
  HR_OFFICER: 'HR Officer',
};

export const EMAIL_ENABLED = false;

export const TYPE_KEYS: Record<string, string> = {
  annual: 'Annual Leave',
  sick: 'Sick Leave',
  casual: 'Casual Leave',
  exam: 'Exam Leave',
  maternity: 'Maternity Leave',
};

/** Reverse lookup: display name -> stable key. Returns the input when unknown. */
export function typeKeyFor(name: string): string {
  for (const k of Object.keys(TYPE_KEYS)) {
    if (TYPE_KEYS[k] === name) return k;
  }
  return name;
}
