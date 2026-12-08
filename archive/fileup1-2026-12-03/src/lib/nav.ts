// Port of js/ui/nav.js — nav model. Rendering lives in React (Sidebar).
import { ICONS } from './icons';
import type { DB, User } from './types';
import { canDecide } from './workflow';

export interface NavItem {
  key: string;
  label: string;
  icon: string;
  badge?: number;
}

export function navItems(db: DB, currentUser: User): NavItem[] {
  const pendingTeam = db.leaves.filter((l) => l.status === 'Pending' && canDecide(db, l, currentUser)).length;
  if (currentUser.role === 'EMPLOYEE')
    return [
      { key: 'dashboard', label: 'Dashboard', icon: ICONS.dashboard },
      { key: 'apply', label: 'Apply for Leave', icon: ICONS.apply },
      { key: 'myapps', label: 'My Applications', icon: ICONS.myapps },
      { key: 'calendar', label: 'Calendar', icon: ICONS.cal },
      { key: 'settings', label: 'Settings', icon: ICONS.settings },
    ];
  if (currentUser.role === 'SUPERVISOR')
    return [
      { key: 'dashboard', label: 'Dashboard', icon: ICONS.dashboard },
      { key: 'approvals', label: 'Approvals', icon: ICONS.check, badge: pendingTeam },
      { key: 'team', label: 'Team', icon: ICONS.team },
      { key: 'apply', label: 'Apply for Leave', icon: ICONS.apply },
      { key: 'myapps', label: 'My Applications', icon: ICONS.myapps },
      { key: 'calendar', label: 'Calendar', icon: ICONS.cal },
      { key: 'settings', label: 'Settings', icon: ICONS.settings },
    ];
  if (currentUser.role === 'MANAGER' && !currentUser.isGM)
    return [
      { key: 'dashboard', label: 'Dashboard', icon: ICONS.dashboard },
      { key: 'approvals', label: 'Approvals', icon: ICONS.check, badge: pendingTeam },
      { key: 'team', label: 'Department', icon: ICONS.team },
      { key: 'apply', label: 'Apply for Leave', icon: ICONS.apply },
      { key: 'myapps', label: 'My Applications', icon: ICONS.myapps },
      { key: 'calendar', label: 'Calendar', icon: ICONS.cal },
      { key: 'reports', label: 'Reports', icon: ICONS.reports },
      { key: 'settings', label: 'Settings', icon: ICONS.settings },
    ];
  if (currentUser.role === 'HR_OFFICER')
    return [
      { key: 'dashboard', label: 'Dashboard', icon: ICONS.dashboard },
      { key: 'employees', label: 'Employees', icon: ICONS.employees },
      { key: 'allapps', label: 'All Applications', icon: ICONS.allapps },
      { key: 'holidays', label: 'Holidays', icon: ICONS.holidays },
      { key: 'reports', label: 'Reports', icon: ICONS.reports },
      { key: 'apply', label: 'Apply for Leave', icon: ICONS.apply },
      { key: 'myapps', label: 'My Applications', icon: ICONS.myapps },
      { key: 'calendar', label: 'Calendar', icon: ICONS.cal },
      { key: 'settings', label: 'Settings', icon: ICONS.settings },
    ];
  return [
    { key: 'dashboard', label: 'Dashboard', icon: ICONS.dashboard },
    { key: 'approvals', label: 'Approvals', icon: ICONS.check, badge: pendingTeam },
    { key: 'employees', label: 'Employees', icon: ICONS.employees },
    { key: 'departments', label: 'Departments', icon: ICONS.departments },
    { key: 'leavetypes', label: 'Leave Types', icon: ICONS.leavetypes },
    { key: 'holidays', label: 'Holidays', icon: ICONS.holidays },
    { key: 'allapps', label: 'All Applications', icon: ICONS.allapps },
    { key: 'reports', label: 'Reports', icon: ICONS.reports },
    { key: 'apply', label: 'Apply for Leave', icon: ICONS.apply },
    { key: 'myapps', label: 'My Applications', icon: ICONS.myapps },
    { key: 'calendar', label: 'Calendar', icon: ICONS.cal },
    { key: 'settings', label: 'Settings', icon: ICONS.settings },
  ];
}
