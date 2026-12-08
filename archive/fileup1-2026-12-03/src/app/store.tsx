// Typed store: DB state, session, view router, toasts, dialogs. Replaces
// window.JB / DB / currentUser globals with explicit React context.
import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { attemptLogin, greetingText } from '../lib/auth';
import { loadDB, saveDB } from '../lib/store';
import { seed } from '../lib/seed';
import { playChimeFor } from '../lib/sound';
import type { DB, User } from '../lib/types';

export type ViewKey =
  | 'dashboard'
  | 'apply'
  | 'myapps'
  | 'calendar'
  | 'approvals'
  | 'team'
  | 'employees'
  | 'departments'
  | 'leavetypes'
  | 'holidays'
  | 'allapps'
  | 'reports'
  | 'settings';

export interface DialogState {
  name:
    | 'detail'
    | 'progress'
    | 'letter'
    | 'doc'
    | 'decide'
    | 'leave'
    | 'employee'
    | 'filter'
    | 'import';
  leaveId?: number;
  userId?: number;
  action?: 'Approved' | 'Rejected';
  isOverride?: boolean;
}

interface ToastState {
  msg: string;
  key: number;
}

interface AppContextValue {
  db: DB;
  /** Mutate the db draft in place, then persist + re-render. Returns save ok. */
  commit: (fn: (db: DB) => void) => boolean;
  saveWarn: boolean;
  currentUser: User | null;
  login: (reg: string, password: string) => { ok: boolean; error?: string; mustChangePassword?: boolean };
  logout: () => void;
  view: ViewKey;
  showView: (v: ViewKey) => void;
  toast: (msg: string) => void;
  toastState: ToastState | null;
  dialog: DialogState | null;
  openDialog: (d: DialogState) => void;
  closeDialog: () => void;
  greeting: { title: string; sub: string; initials: string } | null;
  applyPrefill: string | null;
  setApplyPrefill: (t: string | null) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function useApp(): AppContextValue {
  const v = useContext(AppContext);
  if (!v) throw new Error('useApp outside provider');
  return v;
}

function initialsOf(name: string): string {
  return name
    .split(' ')
    .map((x) => x[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [db, setDb] = useState<DB>(() => loadDB(seed).db);
  const [saveWarn, setSaveWarn] = useState<boolean>(() => {
    try {
      return loadDB(seed).saveFailed;
    } catch {
      return false;
    }
  });
  const [userId, setUserId] = useState<number | null>(null);
  const [view, setView] = useState<ViewKey>('dashboard');
  const [toastState, setToastState] = useState<ToastState | null>(null);
  const [dialog, setDialog] = useState<DialogState | null>(null);
  const [greeting, setGreeting] = useState<AppContextValue['greeting']>(null);
  const [applyPrefill, setApplyPrefill] = useState<string | null>(null);
  const toastTimer = useRef<number | null>(null);
  const greetTimer = useRef<number | null>(null);

  const commit = useCallback(
    (fn: (db: DB) => void) => {
      let ok = true;
      setDb((prev) => {
        fn(prev);
        ok = saveDB(prev);
        return { ...prev };
      });
      if (!ok) setSaveWarn(true);
      else setSaveWarn(false);
      return ok;
    },
    [],
  );

  const toast = useCallback((msg: string) => {
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    setToastState({ msg, key: Date.now() });
    toastTimer.current = window.setTimeout(() => setToastState(null), 3400);
  }, []);

  const showView = useCallback((v: ViewKey) => {
    setView(v);
    requestAnimationFrame(() => {
      document.querySelector('main')?.scrollTo({ top: 0, behavior: 'smooth' });
    });
  }, []);

  const currentUser = useMemo(() => db.users.find((u) => u.id === userId) || null, [db, userId]);

  const login = useCallback(
    (reg: string, password: string) => {
      const r = attemptLogin(db, reg, password);
      if (!r.ok) return { ok: false as const, error: r.error };
      setUserId(r.user.id);
      setView('dashboard');
      const [title, sub] = greetingText(r.user);
      if (greetTimer.current) window.clearTimeout(greetTimer.current);
      setGreeting(null);
      window.setTimeout(() => {
        setGreeting({ title, sub, initials: initialsOf(r.user.name) });
        greetTimer.current = window.setTimeout(() => setGreeting(null), 3000);
      }, 180);
      playChimeFor(db, r.user);
      return { ok: true as const, user: r.user, mustChangePassword: r.mustChangePassword };
    },
    [db],
  );

  const logout = useCallback(() => {
    setUserId(null);
    setDialog(null);
    setView('dashboard');
  }, []);

  const openDialog = useCallback((d: DialogState) => setDialog(d), []);
  const closeDialog = useCallback(() => setDialog(null), []);

  const value: AppContextValue = {
    db,
    commit,
    saveWarn,
    currentUser,
    login,
    logout,
    view,
    showView,
    toast,
    toastState,
    dialog,
    openDialog,
    closeDialog,
    greeting,
    applyPrefill,
    setApplyPrefill,
  };
  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}
