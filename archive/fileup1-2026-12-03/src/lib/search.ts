// Port of the pure search helpers in js/search.js — scopes, item building, routing.
// Rendering and key handling live in React (Topbar/GlobalSearch).
import { period } from './utils';
import { userById } from './utils';
import { statusLabel } from './icons';
import { scopeFor } from './roles';
import type { DB, User } from './types';

export interface SearchItem {
  kind: 'page' | 'person' | 'leave';
  id: string | number;
  title: string;
  sub: string;
  grp: string;
}

export function searchScopePeople(db: DB, currentUser: User): User[] {
  const all = db.users.filter((u) => u.active);
  if (currentUser.isGM || currentUser.role === 'HR_MANAGER' || currentUser.role === 'HR_OFFICER') return all;
  if (currentUser.role === 'MANAGER' || currentUser.role === 'EMPLOYEE')
    return all.filter((u) => u.dept === currentUser.dept);
  const ids = scopeFor(db, currentUser);
  return all.filter((u) => ids.includes(u.id));
}

export function searchScopeLeaves(db: DB, currentUser: User) {
  if (currentUser.isGM || currentUser.role === 'HR_MANAGER' || currentUser.role === 'HR_OFFICER') return db.leaves;
  if (currentUser.role === 'MANAGER')
    return db.leaves.filter((l) => {
      const e = userById(db, l.userId);
      return e && e.dept === currentUser.dept;
    });
  if (currentUser.role === 'SUPERVISOR') {
    const ids = scopeFor(db, currentUser);
    return db.leaves.filter((l) => ids.includes(l.userId));
  }
  return db.leaves.filter((l) => l.userId === currentUser.id);
}

export interface NavEntry {
  key: string;
  label: string;
}

export function runGlobalSearch(
  db: DB,
  currentUser: User,
  nav: NavEntry[],
  canDecide: (leaveId: number) => boolean,
  q: string,
): SearchItem[] {
  const query = String(q || '').toLowerCase().trim();
  if (!query) return [];
  const pages = nav
    .filter((n) => n.label.toLowerCase().includes(query))
    .slice(0, 5)
    .map((n) => ({ kind: 'page' as const, id: n.key, title: n.label, sub: 'Go to page' }));
  const ppl = searchScopePeople(db, currentUser)
    .filter((u) =>
      ((u.name || '') + ' ' + (u.staffId || '') + ' ' + (u.email || '') + ' ' + (u.dept || '') + ' ' + (u.title || ''))
        .toLowerCase()
        .includes(query),
    )
    .slice(0, 5)
    .map((u) => ({
      kind: 'person' as const,
      id: u.id,
      title: u.name,
      sub: currentUser.role === 'EMPLOYEE' ? u.dept || '' : (u.title || '') + ' • ' + (u.dept || ''),
    }));
  const lvs = searchScopeLeaves(db, currentUser)
    .filter((l) => {
      const u = userById(db, l.userId);
      return (l.type + ' ' + l.reason + ' ' + (u ? u.name + ' ' + u.title + ' ' + u.dept : '')).toLowerCase().includes(query);
    })
    .slice(0, 5)
    .map((l) => {
      const u = userById(db, l.userId);
      return {
        kind: 'leave' as const,
        id: l.id,
        title: l.type + ' · ' + period(l),
        sub: (u && u.name ? u.name : '') + ' • ' + statusLabel(l.status),
      };
    });
  void canDecide;
  return [
    ...pages.map((p) => ({ ...p, grp: 'Pages' })),
    ...ppl.map((p) => ({ ...p, grp: 'People' })),
    ...lvs.map((p) => ({ ...p, grp: 'Applications' })),
  ];
}

/** Route a leave search hit to the same view the legacy app chose. */
export function viewForLeave(
  db: DB,
  currentUser: User,
  canDecide: (leaveId: number) => boolean,
  leaveId: number,
): string {
  const l = db.leaves.find((x) => x.id === leaveId);
  if (!l) return 'dashboard';
  if (l.userId === currentUser.id) return 'myapps';
  if (canDecide(l.id)) return 'approvals';
  if (currentUser.isGM || currentUser.role === 'HR_MANAGER' || currentUser.role === 'HR_OFFICER') return 'allapps';
  return 'team';
}
