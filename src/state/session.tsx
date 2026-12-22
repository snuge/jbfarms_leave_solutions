import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Role, User } from '../types';
import { DEFAULT_PASSWORD, ENABLE_QUICK_SIGN_IN, FORCE_PASSWORD_CHANGE_ON_FIRST_LOGIN, ROLE_LABELS } from '../lib/config';
import { hashPassword, isValidReg, normalizeReg } from '../lib/core';
import {
  canDecide, clearSyncedDb, getDb, hydrateFromSupabase, isActiveDelegate, saveDb,
  startRealtimeSync, useDb, userById, userByReg,
} from '../lib/db';
import { isSupabaseConfigured, supabase } from '../lib/supabase';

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
    const acting = isActiveDelegate(user.id) || pendingTeam > 0;
    return [
      N('dashboard', 'Dashboard', icons.dashboard),
      ...(acting ? [N('approvals', 'Approvals', icons.check, pendingTeam)] : []),
      N('apply', 'Apply for Leave', icons.apply),
      N('myapps', 'My Applications', icons.myapps),
      N('calendar', 'Calendar', icons.cal),
      N('settings', 'Settings', icons.settings),
    ];
  }
  if (user.role === 'SUPERVISOR') {
    return [
      N('dashboard', 'Dashboard', icons.dashboard),
      N('approvals', 'Approvals', icons.check, pendingTeam),
      N('team', 'Team', icons.team),
      N('apply', 'Apply for Leave', icons.apply),
      N('myapps', 'My Applications', icons.myapps),
      N('calendar', 'Calendar', icons.cal),
      N('settings', 'Settings', icons.settings),
    ];
  }
  if (user.role === 'MANAGER' && !user.isGM) {
    return [
      N('dashboard', 'Dashboard', icons.dashboard),
      N('approvals', 'Approvals', icons.check, pendingTeam),
      N('team', 'Department', icons.team),
      N('apply', 'Apply for Leave', icons.apply),
      N('myapps', 'My Applications', icons.myapps),
      N('calendar', 'Calendar', icons.cal),
      N('reports', 'Reports', icons.reports),
      N('settings', 'Settings', icons.settings),
    ];
  }
  if (user.role === 'HR_OFFICER') {
    return [
      N('dashboard', 'Dashboard', icons.dashboard),
      N('employees', 'Employees', icons.employees),
      N('allapps', 'All Applications', icons.allapps),
      N('holidays', 'Holidays', icons.holidays),
      N('reports', 'Reports', icons.reports),
      N('apply', 'Apply for Leave', icons.apply),
      N('myapps', 'My Applications', icons.myapps),
      N('calendar', 'Calendar', icons.cal),
      N('settings', 'Settings', icons.settings),
    ];
  }
  return [
    N('dashboard', 'Dashboard', icons.dashboard),
    N('approvals', 'Approvals', icons.check, pendingTeam),
    N('employees', 'Employees', icons.employees),
    N('departments', 'Departments', icons.departments),
    N('leavetypes', 'Leave Types', icons.leavetypes),
    N('holidays', 'Holidays', icons.holidays),
    N('allapps', 'All Applications', icons.allapps),
    N('reports', 'Reports', icons.reports),
    N('apply', 'Apply for Leave', icons.apply),
    N('myapps', 'My Applications', icons.myapps),
    N('calendar', 'Calendar', icons.cal),
    N('settings', 'Settings', icons.settings),
  ];
}

export function canAccessView(user: User, view: ViewKey): boolean {
  if (view === 'dashboard' || view === 'apply' || view === 'myapps' || view === 'calendar' || view === 'settings') return true;
  if (user.role === 'HR_MANAGER' || user.isGM) return true;
  if (user.role === 'HR_OFFICER') {
    return view === 'employees' || view === 'allapps' || view === 'holidays' || view === 'reports';
  }
  if (user.role === 'MANAGER') {
    return view === 'approvals' || view === 'team' || view === 'reports';
  }
  if (user.role === 'SUPERVISOR') {
    return view === 'approvals' || view === 'team';
  }
  if (view === 'approvals' && isActiveDelegate(user.id)) return true;
  return false;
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
  authLoading: boolean;
  signingIn: boolean;
  loginError: string;
  mustChangePassword: boolean;
  signIn: (reg: string, pw: string) => Promise<boolean>;
  signOut: () => Promise<void>;
  changePassword: (currentPw: string, nextPw: string) => Promise<{ ok: boolean; message: string }>;
  greetKey: number;
}

const SessionCtx = createContext<Session>({
  user: null,
  authLoading: false,
  signingIn: false,
  loginError: '',
  mustChangePassword: false,
  signIn: async () => false,
  signOut: async () => {},
  changePassword: async () => ({ ok: false, message: '' }),
  greetKey: 0,
});

function attempts(): Record<string, { n: number; until: number }> {
  try {
    return JSON.parse(sessionStorage.getItem('v13-attempts') || '{}');
  } catch {
    return {};
  }
}

function recordAttempt(clean: string, ok: boolean) {
  const all = attempts();
  if (ok) delete all[clean];
  else {
    const nextN = (all[clean]?.n || 0) + 1;
    all[clean] = { n: nextN, until: nextN >= 5 ? Date.now() + 5 * 60 * 1000 : 0 };
  }
  try {
    sessionStorage.setItem('v13-attempts', JSON.stringify(all));
  } catch {
    /* ignore */
  }
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const db = useDb();
  const [userId, setUserId] = useState<number | null>(() => {
    if (isSupabaseConfigured) return null;
    try {
      const saved = sessionStorage.getItem('jb-local-uid');
      return saved ? Number(saved) : null;
    } catch {
      return null;
    }
  });
  const [authLoading, setAuthLoading] = useState<boolean>(isSupabaseConfigured);
  const [signingIn, setSigningIn] = useState<boolean>(false);
  const [loginError, setLoginError] = useState('');
  const [greetKey, setGreetKey] = useState(0);
  const suppressSignedInRef = useRef(false);

  useEffect(() => {
    if (!supabase) {
      setAuthLoading(false);
      return;
    }
    let mounted = true;

    async function bootSession(authUid: string | null, isFreshLogin = false) {
      if (!authUid) {
        clearSyncedDb();
        if (mounted) {
          setUserId(null);
          setAuthLoading(false);
        }
        return;
      }
      const prof = await hydrateFromSupabase(authUid);
      if (!mounted) return;
      if (!prof || !prof.active) {
        await supabase?.auth.signOut();
        clearSyncedDb();
        setUserId(null);
        setLoginError('This account is inactive or missing a staff profile.');
        setAuthLoading(false);
        return;
      }
      startRealtimeSync(authUid);
      setUserId(prof.id);
      if (isFreshLogin) setGreetKey((k) => k + 1);
      setAuthLoading(false);
    }

    void supabase.auth.getSession().then(({ data }) => {
      void bootSession(data.session?.user?.id ?? null, false);
    });

    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_OUT') {
        clearSyncedDb();
        if (mounted) {
          setUserId(null);
          setAuthLoading(false);
        }
      } else if (event === 'SIGNED_IN' && session?.user?.id) {
        if (suppressSignedInRef.current) {
          suppressSignedInRef.current = false;
          return;
        }
        void bootSession(session.user.id, true);
      }
    });

    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  const signIn = useCallback(async (identifier: string, pw: string): Promise<boolean> => {
    const raw = String(identifier || '').trim();
    const isEmail = raw.includes('@');
    const cleanKey = isEmail ? raw.toLowerCase() : normalizeReg(raw);

    if (isEmail) {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanKey)) {
        setLoginError('Enter a valid email address or registration number (e.g. JB1001).');
        return false;
      }
    } else if (!cleanKey || !isValidReg(cleanKey)) {
      setLoginError('Enter a valid registration number (e.g. JB1001) or work email.');
      return false;
    }

    const m = attempts()[cleanKey];
    if (m && m.until && Date.now() < m.until) {
      setLoginError('Too many failed attempts. Try again in a few minutes.');
      return false;
    }

    if (supabase) {
      setSigningIn(true);
      setLoginError('');
      try {
        let authEmail = cleanKey;
        if (!isEmail) {
          const { data: resolved, error: lookupErr } = await supabase.rpc('resolve_login_email', { p_reg_number: cleanKey });
          if (lookupErr || !resolved) {
            recordAttempt(cleanKey, false);
            setLoginError('Invalid registration number, email, or password.');
            return false;
          }
          authEmail = String(resolved);
        }
        suppressSignedInRef.current = true;
        const { data: authData, error: signInErr } = await supabase.auth.signInWithPassword({
          email: authEmail,
          password: pw,
        });
        if (signInErr || !authData.user) {
          suppressSignedInRef.current = false;
          recordAttempt(cleanKey, false);
          setLoginError('Invalid registration number, email, or password.');
          return false;
        }
        recordAttempt(cleanKey, true);
        const prof = await hydrateFromSupabase(authData.user.id);
        if (!prof || !prof.active) {
          await supabase.auth.signOut();
          clearSyncedDb();
          setLoginError('This account is inactive. Contact HR.');
          return false;
        }
        startRealtimeSync(authData.user.id);
        setUserId(prof.id);
        setGreetKey((k) => k + 1);
        return true;
      } finally {
        setSigningIn(false);
      }
    }

    // Offline local fallback
    const u = isEmail
      ? getDb().users.find((x) => x.active && (x.email || '').toLowerCase() === cleanKey)
      : userByReg(cleanKey);
    const ok = !!u && (u.passwordHash ? u.passwordHash === hashPassword(pw) : String(pw) === DEFAULT_PASSWORD);
    recordAttempt(cleanKey, ok);
    if (!ok || !u) {
      setLoginError('Invalid registration number, email, or password.');
      return false;
    }
    setLoginError('');
    setUserId(u.id);
    try {
      sessionStorage.setItem('jb-local-uid', String(u.id));
    } catch {
      /* ignore */
    }
    setGreetKey((k) => k + 1);
    return true;
  }, []);

  const signOut = useCallback(async () => {
    if (supabase) {
      if (ENABLE_QUICK_SIGN_IN) {
        await supabase.auth.signOut({ scope: 'local' });
      } else {
        await supabase.auth.signOut();
      }
      clearSyncedDb();
    } else {
      try {
        sessionStorage.removeItem('jb-local-uid');
      } catch {
        /* ignore */
      }
    }
    setUserId(null);
  }, []);

  const user = userId != null ? db.users.find((u) => u.id === userId && u.active) ?? userById(userId) ?? null : null;

  const changePassword = useCallback(
    async (currentPw: string, nextPw: string): Promise<{ ok: boolean; message: string }> => {
      if (!user) return { ok: false, message: 'Not signed in.' };
      if (nextPw.length < 8) return { ok: false, message: 'New password must be at least 8 characters.' };
      if (nextPw === currentPw) return { ok: false, message: 'New password must be different from your current password.' };
      if (nextPw === DEFAULT_PASSWORD) return { ok: false, message: 'Choose a password other than the default password.' };

      if (supabase) {
        const { data: userData } = await supabase.auth.getUser();
        const authEmail = userData.user?.email;
        if (!authEmail) return { ok: false, message: 'Session expired. Sign in again.' };

        // Verify current password without triggering a fresh-login greeting/double hydration
        suppressSignedInRef.current = true;
        const { error: verifyErr } = await supabase.auth.signInWithPassword({ email: authEmail, password: currentPw });
        if (verifyErr) {
          suppressSignedInRef.current = false;
          return { ok: false, message: 'Current password is incorrect.' };
        }

        const { error: updErr } = await supabase.auth.updateUser({ password: nextPw });
        if (updErr) return { ok: false, message: updErr.message };

        const { error: rpcErr } = await supabase.rpc('complete_password_change_rpc');
        if (rpcErr) return { ok: false, message: rpcErr.message };

        await hydrateFromSupabase();
        return { ok: true, message: 'Password updated.' };
      }

      if (user.passwordHash !== hashPassword(currentPw)) {
        return { ok: false, message: 'Current password is incorrect.' };
      }
      const d = getDb();
      const target = d.users.find((x) => x.id === user.id);
      if (target) {
        target.passwordHash = hashPassword(nextPw);
        target.must_change_password = false;
        saveDb();
      }
      return { ok: true, message: 'Password updated.' };
    },
    [user],
  );

  const enforcePwRotation =
    !ENABLE_QUICK_SIGN_IN &&
    (db.settings?.policy?.forcePasswordChangeOnFirstLogin ?? FORCE_PASSWORD_CHANGE_ON_FIRST_LOGIN);
  const mustChangePassword = Boolean(user && enforcePwRotation && user.must_change_password);

  const value = useMemo(
    () => ({ user, authLoading, signingIn, loginError, mustChangePassword, signIn, signOut, changePassword, greetKey }),
    [user, authLoading, signingIn, loginError, mustChangePassword, signIn, signOut, changePassword, greetKey],
  );
  return <SessionCtx.Provider value={value}>{children}</SessionCtx.Provider>;
}

export function useSession() {
  return useContext(SessionCtx);
}

export function roleLabel(role: Role | string, isGM?: boolean): string {
  if (isGM) return 'General Manager';
  return ROLE_LABELS[role as Role] || String(role).replace(/_/g, ' ');
}

export function roleDisplay(u: User): string {
  return roleLabel(u.role, u.isGM) + (u.dept ? ' · ' + u.dept : '');
}
