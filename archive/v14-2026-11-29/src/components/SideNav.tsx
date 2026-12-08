import { ICONS } from './icons.tsx';
import type { Role } from '../store/types.ts';

export type ViewKey =
  | 'dashboard'
  | 'calendar'
  | 'myapps'
  | 'approvals'
  | 'team'
  | 'employees'
  | 'departments'
  | 'leavetypes'
  | 'holidays'
  | 'allapps'
  | 'reports'
  | 'apply'
  | 'settings'
  | 'letters'
  | 'activity';

export const VIEW_LABELS: Record<ViewKey, string> = {
  dashboard: 'Dashboard',
  calendar: 'Calendar',
  myapps: 'My Applications',
  approvals: 'Approvals',
  team: 'Team',
  employees: 'Employees',
  departments: 'Departments',
  leavetypes: 'Leave Types',
  holidays: 'Holidays',
  allapps: 'All Applications',
  reports: 'Reports',
  apply: 'Apply for Leave',
  settings: 'Settings',
  letters: 'Letters',
  activity: 'Activity Record',
};

export function navItemsFor(role: Role, pendingTeam: number): Array<[ViewKey, string, JSX.Element, number?]> {
  if (role === 'EMPLOYEE') {
    return [
      ['dashboard', 'Dashboard', ICONS.dashboard],
      ['apply', 'Apply for Leave', ICONS.apply],
      ['myapps', 'My Applications', ICONS.myapps],
      ['calendar', 'Calendar', ICONS.cal],
      ['settings', 'Settings', ICONS.settings],
    ];
  }
  if (role === 'SUPERVISOR') {
    return [
      ['dashboard', 'Dashboard', ICONS.dashboard],
      ['approvals', 'Approvals', ICONS.check, pendingTeam],
      ['team', 'Team', ICONS.team],
      ['apply', 'Apply for Leave', ICONS.apply],
      ['myapps', 'My Applications', ICONS.myapps],
      ['calendar', 'Calendar', ICONS.cal],
      ['settings', 'Settings', ICONS.settings],
    ];
  }
  if (role === 'MANAGER') {
    return [
      ['dashboard', 'Dashboard', ICONS.dashboard],
      ['approvals', 'Approvals', ICONS.check, pendingTeam],
      ['team', 'Department', ICONS.team],
      ['apply', 'Apply for Leave', ICONS.apply],
      ['myapps', 'My Applications', ICONS.myapps],
      ['calendar', 'Calendar', ICONS.cal],
      ['reports', 'Reports', ICONS.reports],
      ['settings', 'Settings', ICONS.settings],
    ];
  }
  if (role === 'HR_OFFICER') {
    return [
      ['dashboard', 'Dashboard', ICONS.dashboard],
      ['employees', 'Employees', ICONS.employees],
      ['allapps', 'All Applications', ICONS.allapps],
      ['holidays', 'Holidays', ICONS.holidays],
      ['reports', 'Reports', ICONS.reports],
      ['apply', 'Apply for Leave', ICONS.apply],
      ['myapps', 'My Applications', ICONS.myapps],
      ['calendar', 'Calendar', ICONS.cal],
      ['settings', 'Settings', ICONS.settings],
    ];
  }
  return [
    ['dashboard', 'Dashboard', ICONS.dashboard],
    ['approvals', 'Approvals', ICONS.check, pendingTeam],
    ['employees', 'Employees', ICONS.employees],
    ['departments', 'Departments', ICONS.departments],
    ['leavetypes', 'Leave Types', ICONS.leavetypes],
    ['holidays', 'Holidays', ICONS.holidays],
    ['allapps', 'All Applications', ICONS.allapps],
    ['reports', 'Reports', ICONS.reports],
    ['apply', 'Apply for Leave', ICONS.apply],
    ['myapps', 'My Applications', ICONS.myapps],
    ['calendar', 'Calendar', ICONS.cal],
    ['settings', 'Settings', ICONS.settings],
  ];
}

/** Exact v13 sidebar: brand block + #nav buttons with icons and badges. */
export function SideNav({
  role,
  view,
  pendingTeam,
  version,
  onNav,
}: {
  role: Role;
  view: ViewKey;
  pendingTeam: number;
  version: string;
  onNav: (v: ViewKey) => void;
}): JSX.Element {
  const items = navItemsFor(role, pendingTeam);
  return (
    <aside id="sidebar">
      <div className="brand">
        <img className="brand-full" src="logo-mark.png" alt="JB Farms Limited logo" />
        <span className="brand-jb" aria-hidden="true">
          JB
        </span>
        <small>LEAVE MANAGEMENT • {version}</small>
      </div>
      <div id="nav">
        {items.map(([k, label, icon, badge]) => (
          <button
            key={k}
            type="button"
            className={`nav${k === view ? ' on' : ''}`}
            data-nav={k}
            title={label}
            aria-label={label}
            onClick={() => onNav(k)}
          >
            {icon}
            {label}
            {badge ? <span className="badge">{badge}</span> : null}
          </button>
        ))}
      </div>
    </aside>
  );
}
