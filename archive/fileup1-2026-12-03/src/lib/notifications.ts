// Port of js/notifications.js — in-app notifications, record ledger, local email outbox.
import { ledgerHash } from './v13';
import { todayISO } from './dates';
import type { ActorRef, AuditEntry, DB, Link, User } from './types';

export function chainPayloadOf(e: Pick<AuditEntry, 'at' | 'actor' | 'action' | 'ref'>): string {
  return [e.at, e.actor, e.action, e.ref || ''].join('|');
}

export function notify(
  db: DB,
  uid: number,
  title: string,
  body: string,
  link: Link | null,
  actor: ActorRef | null,
): void {
  db.notifications.push({
    id: Date.now() + Math.random(),
    userId: uid,
    title,
    body,
    at: todayISO(),
    read: false,
    link: link || null,
    actor: actor || null,
  });
}

export function email(db: DB, to: string, subject: string, body: string): void {
  db.emails.unshift({ to, subject, body, at: todayISO() });
  try {
    console.log('[v13-mail]', to, subject);
  } catch {
    /* noop */
  }
}

export function appendRecord(
  db: DB,
  actorName: string,
  action: string,
  ref?: string,
): AuditEntry {
  db.audit = db.audit || [];
  const prev = db._ledgerHead || (db.audit.length ? db.audit[0].hash || 'GENESIS' : 'GENESIS');
  const entry: AuditEntry = {
    id: Date.now() + Math.random(),
    at: todayISO(),
    actor: actorName || 'System',
    action,
    ref: ref || '',
    prev,
  };
  try {
    entry.hash = ledgerHash(prev, chainPayloadOf(entry));
  } catch {
    entry.hash = String(prev + action);
  }
  db.audit.unshift(entry);
  db._ledgerHead = entry.hash;
  return entry;
}

export function audit(db: DB, actor: Pick<User, 'name'> | string | null, action: string): void {
  try {
    appendRecord(db, actor ? (typeof actor === 'string' ? actor : actor.name || 'System') : 'System', action);
  } catch {
    db.audit.unshift({
      id: Date.now(),
      at: todayISO(),
      actor: actor ? (typeof actor === 'string' ? actor : actor.name || 'System') : 'System',
      action,
    });
  }
}

export function verifyLedger(db: DB): { ok: boolean; at?: number | string; count?: number } {
  let prev = 'GENESIS';
  const rev = (db.audit || []).slice().reverse();
  for (const e of rev) {
    const expectPrev = e.prev || 'GENESIS';
    if (expectPrev !== prev) return { ok: false, at: e.id };
    let h = '';
    try {
      h = ledgerHash(expectPrev, chainPayloadOf(e));
    } catch {
      return { ok: false, at: e.id };
    }
    if (e.hash && h && e.hash !== h) return { ok: false, at: e.id };
    prev = e.hash || prev;
  }
  return { ok: true, count: rev.length };
}
