// Port of js/roles.js — role helpers and team scope. Explicit db import, no globals.
import type { DB, User } from './types';

export function scopeFor(db: DB, actor: User | null | undefined): number[] {
  if (!actor) return [];
  if (actor.isGM || actor.role === 'HR_MANAGER' || actor.role === 'HR_OFFICER')
    return db.users.map((u) => u.id);
  if (actor.role === 'MANAGER')
    return db.users.filter((u) => u.dept === actor.dept || u.id === actor.id).map((u) => u.id);
  if (actor.role === 'SUPERVISOR')
    return db.users.filter((u) => u.supervisorId === actor.id || u.id === actor.id).map((u) => u.id);
  return [actor.id];
}
