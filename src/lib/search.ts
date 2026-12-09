import type { Db, Leave, User } from '../types';
import { scopeFor as scopeForDb } from './db';
import { period, statusLabel } from './core';

export interface SearchItem {
  kind: 'page' | 'person' | 'leave';
  id: string | number;
  title: string;
  sub: string;
  grp: string;
}

export interface NavEntry {
  key: string;
  label: string;
}

export function scopeFor(actor: User | null): number[] {
  return scopeForDb(actor);
}

export function runSearch(db: Db, actor: User | null, nav: NavEntry[], raw: string): SearchItem[] {
  const q = String(raw || '').toLowerCase().trim();
  if (!q || !actor) return [];
  const pages = nav
    .filter((n) => n.label.toLowerCase().includes(q))
    .slice(0, 5)
    .map((n) => ({ kind: 'page' as const, id: n.key, title: n.label, sub: 'Go to page' }));
  const peoplePool = (() => {
    const all = db.users.filter((u) => u.active);
    if (actor.isGM || actor.role === 'HR_MANAGER' || actor.role === 'HR_OFFICER') return all;
    if (actor.role === 'MANAGER') return all.filter((u) => u.dept === actor.dept);
    if (actor.role === 'SUPERVISOR') {
      const ids = scopeFor(actor);
      return all.filter((u) => ids.includes(u.id));
    }
    // Employees only see their own profile to protect colleague confidentiality
    return all.filter((u) => u.id === actor.id);
  })();
  const ppl = peoplePool
    .filter((u) => ((u.name || '') + ' ' + (u.staffId || '') + ' ' + (u.email || '') + ' ' + (u.dept || '') + ' ' + (u.title || '')).toLowerCase().includes(q))
    .slice(0, 5)
    .map((u) => ({ kind: 'person' as const, id: u.id, title: u.name, sub: actor.role === 'EMPLOYEE' ? u.dept || '' : (u.title || '') + ' • ' + (u.dept || '') }));
  const leavePool = (() => {
    if (actor.isGM || actor.role === 'HR_MANAGER' || actor.role === 'HR_OFFICER') return db.leaves;
    if (actor.role === 'MANAGER') return db.leaves.filter((l) => db.users.find((u) => u.id === l.userId)?.dept === actor.dept);
    if (actor.role === 'SUPERVISOR') {
      const ids = scopeFor(actor);
      return db.leaves.filter((l) => ids.includes(l.userId));
    }
    return db.leaves.filter((l) => l.userId === actor.id);
  })();
  const lvs = leavePool
    .filter((l) => {
      const u = db.users.find((x) => x.id === l.userId);
      return (l.type + ' ' + l.reason + ' ' + (u ? u.name + ' ' + u.title + ' ' + u.dept : '')).toLowerCase().includes(q);
    })
    .slice(0, 5)
    .map((l) => {
      const u = db.users.find((x) => x.id === l.userId);
      return { kind: 'leave' as const, id: l.id, title: l.type + ' · ' + period(l), sub: (u?.name || '') + ' • ' + statusLabel(l.status) };
    });
  return [...pages.map((p) => ({ ...p, grp: 'Pages' })), ...ppl.map((p) => ({ ...p, grp: 'People' })), ...lvs.map((p) => ({ ...p, grp: 'Applications' }))];
}

export function leaveTargetView(l: Leave, actor: User | null, canDecideIt: boolean): string {
  if (!actor) return 'team';
  if (l.userId === actor.id) return 'myapps';
  if (canDecideIt) return 'approvals';
  if (actor.isGM || actor.role === 'HR_MANAGER' || actor.role === 'HR_OFFICER') return 'allapps';
  return 'team';
}
