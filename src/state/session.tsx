import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import type { Role, User } from '../types';
import { ROLE_LABELS } from '../lib/config';
import { hashPassword, isValidReg, normalizeReg } from '../lib/core';
import { canDecide, getDb, userById, userByReg } from '../lib/db';

export type ViewKey =
  | 'dashboard' | 'apply' | 'myapps' | 'calendar' | 'approvals' | 'team'
  | 'employees' | 'departments' | 'leavetypes' | 'holidays' | 'allapps'
  | 'reports' | 'settings';

export interface NavItem {
  key: ViewKey;
  label: string;
  icon: string;
  badge?: number;
}

export function navItemsFor(user: User, icons: Record<string, string>): NavItem[] {
  const pendingTeam = getDb().leaves.filter((l) => l.status === 'Pending' && canDecide(l, user)).length;
  const N = (key: ViewKey, label: string, icon: string, badge?: number): NavItem => ({ key, label, icon, badge });
  if (user.role === 'EMPLOYEE') {
    return [N('dashboard', 'Dashboard', icons.dashboard), N('apply', 'Apply for Leave', icons.apply), N('myapps', 'My Applications', icons.myapps), N('calendar', 'Calendar', icons.cal), N('settings', 'Settings', icons.settings)];
  }
  if (user.role === 'SUPERVISOR') {
    return [N('dashboard', 'Dashboard', icons.dashboard), N('approvals', 'Approvals', icons.check, pendingTeam), N('team', 'Team', icons.team), N('apply', 'Apply for Leave', icons.apply), N('myapps', 'My Applications', icons.myapps), N('calendar', 'Calendar', icons.cal), N('settings', 'Settings', icons.settings)];
  }
  if (user.role === 'MANAGER' && !user.isGM) {
    return [N('dashboard', 'Dashboard', icons.dashboard), N('approvals', 'Approvals', icons.check, pendingTeam), N('team', 'Department', icons.team), N('apply', 'Apply for Leave', icons.apply), N('myapps', 'My Applications', icons.myapps), N('calendar', 'Calendar', icons.cal), N('reports', 'Reports', icons.reports), N('settings', 'Settings', icons.settings)];
  }
  if (user.role === 'HR_OFFICER') {
    return [N('dashboard', 'Dashboard', icons.dashboard), N('employees', 'Employees', icons.employees), N('allapps', 'All Applications', icons.allapps), N('holidays', 'Holidays', icons.holidays), N('reports', 'Reports', icons.reports), N('apply', 'Apply for Leave', icons.apply), N('myapps', 'My Applications', icons.myapps), N('calendar', 'Calendar', icons.cal), N('settings', 'Settings', icons.settings)];
  }
  return [N('dashboard', 'Dashboard', icons.dashboard), N('approvals', 'Approvals', icons.check, pendingTeam), N('employees', 'Employees', icons.employees), N('departments', 'Departments', icons.departments), N('leavetypes', 'Leave Types', icons.leavetypes), N('holidays', 'Holidays', icons.holidays), N('allapps', 'All Applications', icons.allapps), N('reports', 'Reports', icons.reports), N('apply', 'Apply for Leave', icons.apply), N('myapps', 'My Applications', icons.myapps), N('calendar', 'Calendar', icons.cal), N('settings', 'Settings', icons.settings)];
}

export type ModalState =
  | { name: null }
  | { name: 'detail'; id: number }
  | { name: 'progress'; id: number }
  | { name: 'letter'; id: number }
  | { name: 'doc'; id: number }
  | { name: 'decide'; id: number; action: 'Approved' | 'Rejected'; override: boolean }
  | { name: 'emp'; id: number | null }
  | { name: 'newLeave'; userId?: number; type?: string; editId?: number }
  | { name: 'filter' }
  | { name: 'import' }
  | { name: 'staff'; id: number };

interface Session {
  user: User | null;
  loginError: string;
  signIn: (reg: string, pw: string) => boolean;
  signInAs: (uid: number) => void;
  signOut: () => void;
  greetKey: number;
}

const SessionCtx = createContext<Session>({ user: null, loginError: '', signIn: () => false, signInAs: () => {}, signOut: () => {}, greetKey: 0 });

function attempts(): Record<string, { n: number; until: number }> {
  try {
    return JSON.parse(sessionStorage.getItem('v13-attempts') || '{}');
  } catch {
    return {};
  }
}

const SESSION_UID_KEY = 'jbfarms-session-uid';

function readSavedUid(): number | null {
  try {
    const raw = localStorage.getItem(SESSION_UID_KEY);
    if (!raw) return null;
    const n = Number(raw);
    return Number.isFinite(n) && userById(n)?.active ? n : null;
  } catch {
    return null;
  }
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [userId, setUserId] = useState<number | null>(() => readSavedUid());
  const [loginError, setLoginError] = useState('');
  const [greetKey, setGreetKey] = useState(0);

  const signIn = useCallback((reg: string, pw: string): boolean => {
    const clean = normalizeReg(reg);
    if (!clean || !isValidReg(clean)) {
      setLoginError('Enter a valid registration number, e.g. JB1001.');
      return false;
    }
    const m = attempts()[clean];
    if (m && m.until && Date.now() < m.until) {
      setLoginError('Too many failed attempts. Try again in a few minutes.');
      return false;
    }
    const u = userByReg(clean);
    const ok = !!u && (u.passwordHash ? u.passwordHash === hashPassword(pw) : String(pw) === 'password');
    const all = attempts();
    if (ok) delete all[clean];
    else all[clean] = { n: ((all[clean]?.n) || 0) + 1, until: ((all[clean]?.n) || 0) + 1 >= 5 ? Date.now() + 5 * 60 * 1000 : 0 };
    try {
      sessionStorage.setItem('v13-attempts', JSON.stringify(all));
    } catch {
      /* ignore */
    }
    if (!ok || !u) {
      setLoginError('Invalid registration number or password.');
      return false;
    }
    setLoginError('');
    setUserId(u.id);
    try {
      localStorage.setItem(SESSION_UID_KEY, String(u.id));
    } catch {
      /* ignore */
    }
    setGreetKey((k) => k + 1);
    return true;
  }, []);

  const signInAs = useCallback((uid: number) => {
    const u = userById(uid);
    if (!u || !u.active) return;
    setLoginError('');
    setUserId(u.id);
    try {
      localStorage.setItem(SESSION_UID_KEY, String(u.id));
    } catch {
      /* ignore */
    }
    setGreetKey((k) => k + 1);
  }, []);

  const signOut = useCallback(() => {
    setUserId(null);
    setLoginError('');
    try {
      localStorage.removeItem(SESSION_UID_KEY);
    } catch {
      /* ignore */
    }
  }, []);

  const user = userId != null ? userById(userId) ?? null : null;
  const value = useMemo(() => ({ user, loginError, signIn, signInAs, signOut, greetKey }), [user, loginError, signIn, signInAs, signOut, greetKey]);
  return <SessionCtx.Provider value={value}>{children}</SessionCtx.Provider>;
}

export function useSession() {
  return useContext(SessionCtx);
}

export function roleDisplay(u: User): string {
  return (ROLE_LABELS[u.role as Role] || u.role.replace('_', ' ')) + ' • ' + (u.dept || '');
}
