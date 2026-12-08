/** Database provider: localStorage persistence, migrations, ledger append. */
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { ledgerHash } from '../lib/hash.ts';
import { todayISO } from '../lib/dates.ts';
import { buildSeedDatabase, LEGACY_STORE_KEYS, STORE_KEY } from '../data/seed.ts';
import { runMigrations } from './migrations.ts';
import type { AuditEntry, Database, LeaveRecord, Notification, User } from './types.ts';

function readStored(): Database | null {
  for (const key of [STORE_KEY, ...LEGACY_STORE_KEYS]) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) continue;
      const parsed = JSON.parse(raw) as Database;
      if (parsed && Array.isArray(parsed.users)) return parsed;
    } catch {
      continue;
    }
  }
  return null;
}

function loadDatabase(): Database {
  const stored = readStored();
  const db = stored ?? buildSeedDatabase();
  if (runMigrations(db)) persist(db);
  if (!stored) persist(db);
  return db;
}

function persist(db: Database): void {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(db));
  } catch {
    /* storage full or unavailable: keep in-memory copy */
  }
}

export interface DbApi {
  db: Database;
  update: (fn: (db: Database) => void) => void;
  appendRecord: (actor: string, action: string, ref?: string) => AuditEntry;
  notify: (n: Omit<Notification, 'id' | 'at' | 'read'>) => void;
  logEmail: (to: string, subject: string, body: string) => void;
  emailOn: boolean;
  setEmailOn: (v: boolean) => void;
  markRead: (id: number) => void;
  upsertLeave: (leave: LeaveRecord) => void;
  updateUser: (id: number, patch: Partial<User>) => void;
  resetDemo: () => void;
}

const EMAIL_KEY = 'jbfarms-v14-email';

const DbContext = createContext<DbApi | null>(null);

export function DbProvider({ children }: { children: ReactNode }): JSX.Element {
  const [db, setDb] = useState<Database>(() => loadDatabase());
  const [emailOn, setEmailOnState] = useState<boolean>(() => {
    try {
      return localStorage.getItem(EMAIL_KEY) === '1';
    } catch {
      return false;
    }
  });

  const setEmailOn = useCallback((v: boolean) => {
    setEmailOnState(v);
    try {
      localStorage.setItem(EMAIL_KEY, v ? '1' : '0');
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    persist(db);
  }, [db]);

  const update = useCallback((fn: (db: Database) => void) => {
    setDb((prev) => {
      const next: Database = JSON.parse(JSON.stringify(prev));
      fn(next);
      persist(next);
      return next;
    });
  }, []);

  const appendRecord = useCallback(
    (actor: string, action: string, ref?: string): AuditEntry => {
      const entry: AuditEntry = {
        id: 0,
        at: todayISO(),
        actor,
        action,
        ref,
        prev: db._ledgerHead ?? 'GENESIS',
        hash: '',
      };
      entry.hash = ledgerHash(entry.prev ?? 'GENESIS', [entry.at, actor, action, ref ?? ''].join('|'));
      update((d) => {
        entry.id = d.audit.reduce((m, e) => Math.max(m, e.id), 0) + 1;
        d.audit.unshift({ ...entry });
        d._ledgerHead = entry.hash;
      });
      return entry;
    },
    [db._ledgerHead, update],
  );

  const notify = useCallback(
    (n: Omit<Notification, 'id' | 'at' | 'read'>) => {
      update((d) => {
        const id = d.notifications.reduce((m, x) => Math.max(m, x.id), 0) + 1;
        d.notifications.unshift({ ...n, id, at: todayISO(), read: false });
      });
    },
    [update],
  );

  const markRead = useCallback(
    (id: number) => {
      update((d) => {
        const n = d.notifications.find((x) => x.id === id);
        if (n) n.read = true;
      });
    },
    [update],
  );

  const upsertLeave = useCallback(
    (leave: LeaveRecord) => {
      update((d) => {
        const i = d.leaves.findIndex((l) => l.id === leave.id);
        if (i >= 0) d.leaves[i] = leave;
        else d.leaves.push(leave);
        d.nextId = Math.max(d.nextId, leave.id + 1);
      });
    },
    [update],
  );

  const updateUser = useCallback(
    (id: number, patch: Partial<User>) => {
      update((d) => {
        const u = d.users.find((x) => x.id === id);
        if (u) Object.assign(u, patch);
      });
    },
    [update],
  );

  const resetDemo = useCallback(() => {
    const fresh = buildSeedDatabase();
    persist(fresh);
    setDb(fresh);
  }, []);

  const logEmail = useCallback(
    (to: string, subject: string, body: string) => {
      update((d) => {
        d.emails.unshift({ to, subject, body, at: todayISO() });
      });
    },
    [update],
  );

  const value = useMemo(
    () => ({ db, update, appendRecord, notify, logEmail, emailOn, setEmailOn, markRead, upsertLeave, updateUser, resetDemo }),
    [db, update, appendRecord, notify, logEmail, emailOn, setEmailOn, markRead, upsertLeave, updateUser, resetDemo],
  );
  return <DbContext.Provider value={value}>{children}</DbContext.Provider>;
}

export function useDb(): DbApi {
  const ctx = useContext(DbContext);
  if (!ctx) throw new Error('useDb must be used inside DbProvider');
  return ctx;
}
