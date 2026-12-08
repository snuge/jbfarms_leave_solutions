/** Global search: pages, people, applications with role scoping. */
import type { LeaveRecord, Role, User } from '../store/types.ts';

export type SearchKind = 'page' | 'person' | 'leave';

export interface SearchItem {
  kind: SearchKind;
  id: string | number;
  title: string;
  sub: string;
  group: string;
}

export function teamIdsFor(user: User, users: User[]): number[] {
  if (user.isGM || user.role === 'HR_MANAGER' || user.role === 'HR_OFFICER') {
    return users.filter((u) => u.active).map((u) => u.id);
  }
  if (user.role === 'MANAGER' || user.role === 'EMPLOYEE') {
    return users.filter((u) => u.active && u.dept === user.dept).map((u) => u.id);
  }
  const ids = users.filter((u) => u.active && u.supervisorId === user.id).map((u) => u.id);
  return [...ids, user.id];
}

export function scopePeople(user: User, users: User[]): User[] {
  const all = users.filter((u) => u.active);
  if (user.isGM || user.role === 'HR_MANAGER' || user.role === 'HR_OFFICER') return all;
  const ids = teamIdsFor(user, users);
  return all.filter((u) => ids.includes(u.id));
}

export function scopeLeaves(user: User, users: User[], leaves: LeaveRecord[]): LeaveRecord[] {
  if (user.isGM || user.role === 'HR_MANAGER' || user.role === 'HR_OFFICER') return leaves;
  if (user.role === 'MANAGER') {
    return leaves.filter((l) => users.find((u) => u.id === l.userId)?.dept === user.dept);
  }
  if (user.role === 'SUPERVISOR') {
    const ids = teamIdsFor(user, users);
    return leaves.filter((l) => ids.includes(l.userId));
  }
  return leaves.filter((l) => l.userId === user.id);
}

export function searchAll(
  query: string,
  user: User,
  users: User[],
  leaves: LeaveRecord[],
  pageLabels: Array<{ view: string; label: string }>,
): SearchItem[] {
  const q = query.toLowerCase().trim();
  if (!q) return [];
  const pages = pageLabels
    .filter((p) => p.label.toLowerCase().includes(q))
    .slice(0, 5)
    .map((p) => ({ kind: 'page' as const, id: p.view, title: p.label, sub: 'Go to page', group: 'Pages' }));
  const people = scopePeople(user, users)
    .filter((u) => `${u.name} ${u.staffId} ${u.email} ${u.dept} ${u.title}`.toLowerCase().includes(q))
    .slice(0, 5)
    .map((u) => ({
      kind: 'person' as const,
      id: u.id,
      title: u.name,
      sub: user.role === 'EMPLOYEE' ? u.dept : `${u.title} • ${u.dept}`,
      group: 'People',
    }));
  const apps = scopeLeaves(user, users, leaves)
    .filter((l) => {
      const u = users.find((x) => x.id === l.userId);
      return `${l.type} ${l.reason} ${u ? `${u.name} ${u.title} ${u.dept}` : ''}`.toLowerCase().includes(q);
    })
    .slice(0, 5)
    .map((l) => {
      const u = users.find((x) => x.id === l.userId);
      return {
        kind: 'leave' as const,
        id: l.id,
        title: `${l.type} · ${l.start}–${l.end}`,
        sub: `${u?.name ?? ''} • ${l.status}`,
        group: 'Applications',
      };
    });
  return [...pages, ...people, ...apps];
}

export function roleLabel(role: Role): string {
  return (
    (
      {
        EMPLOYEE: 'Employee',
        SUPERVISOR: 'Supervisor',
        MANAGER: 'Manager',
        HR_MANAGER: 'HR Manager',
        HR_OFFICER: 'HR Officer',
      } as Record<Role, string>
    )[role] ?? role
  );
}
