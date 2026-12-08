// Shared view helpers ported from js/app.js — visibility scoping.
import { scopeFor } from '../lib/roles';
import type { DB, Leave, User } from '../lib/types';

export function visibleLeaves(db: DB, currentUser: User): Leave[] {
  if (!currentUser) return [];
  if (currentUser.isGM || currentUser.role === 'HR_MANAGER' || currentUser.role === 'HR_OFFICER') return db.leaves;
  const ids = scopeFor(db, currentUser);
  return db.leaves.filter((l) => ids.includes(l.userId));
}

export function onLeaveToday(db: DB, today: string): Leave[] {
  return db.leaves.filter((l) => l.status === 'Approved' && l.start <= today && l.end >= today);
}
