/** Fresh demo database: users, types, holidays, sample leaves, ledger genesis. */
import { hashPassword } from '../lib/hash.ts';
import { offsetISO, toISO, todayISO } from '../lib/dates.ts';
import { regForId } from '../lib/reg.ts';
import type { Database, LeaveRecord } from '../store/types.ts';
import { SEED_USERS } from './seedUsers.ts';

export const STORE_KEY = 'jbfarms-v14';
export const LEGACY_STORE_KEYS = ['jbfarms-v13', 'jbfarms-v12'];
export const DEFAULT_PASSWORD = 'password';
export const FORCE_PASSWORD_CHANGE_ON_FIRST_LOGIN = true;
export const APP_VERSION = 'V14';

function holidaysSeed(): Database['holidays'] {
  const y = new Date().getFullYear();
  const rows: Array<[string, string]> = [
    ['01-01', "New Year's Day"],
    ['04-03', 'Good Friday'],
    ['04-06', 'Easter Monday'],
    ['05-01', "Workers' Day"],
    ['06-12', 'Democracy Day'],
    ['10-01', 'Independence Day'],
    ['12-25', 'Christmas Day'],
    ['12-26', 'Boxing Day'],
  ];
  return rows.map(([md, name]) => ({ date: `${y}-${md}`, name }));
}

let leaveId = 0;
function mk(
  userId: number,
  type: string,
  start: string,
  end: string,
  status: LeaveRecord['status'],
  extra: Partial<LeaveRecord> = {},
): LeaveRecord {
  leaveId += 1;
  return {
    id: leaveId,
    userId,
    type,
    start,
    end,
    reason: '—',
    submit: offsetISO(-6),
    status,
    comment: '',
    decidedBy: null,
    decidedAt: null,
    doc: '',
    createdAt: offsetISO(-6),
    chain: [],
    stage: 0,
    trail: [],
    ...extra,
  };
}

export function buildSeedDatabase(): Database {
  const year = new Date().getFullYear();
  const users: Database['users'] = SEED_USERS.map((u) => ({
    ...u,
    reg_number: regForId(u.id),
    passwordHash: hashPassword(DEFAULT_PASSWORD),
    must_change_password: true,
  }));
  const types: Database['types'] = [
    { id: 1, key: 'annual', name: 'Annual Leave', color: '#0b4d36', entitlement: 20, docRequired: false, active: true },
    { id: 2, key: 'sick', name: 'Sick Leave', color: '#2bbfa4', entitlement: 15, docRequired: true, active: true },
    { id: 3, key: 'casual', name: 'Casual Leave', color: '#c9d1cb', entitlement: 5, docRequired: false, active: true },
    { id: 4, key: 'exam', name: 'Exam Leave', color: '#0369a1', entitlement: 10, docRequired: true, active: true },
    { id: 5, key: 'maternity', name: 'Maternity Leave', color: '#be185d', entitlement: 60, docRequired: true, active: true },
  ];
  const STD = ['SUPERVISOR', 'MANAGER', 'HR_MANAGER'];
  const trail = (step: string, userId: number, name: string, title: string, action: string, at: string, comment = '') => ({
    step, userId, name, title, action, at, comment,
  });
  const leaves: LeaveRecord[] = [
    mk(11, 'Annual Leave', offsetISO(2), offsetISO(4), 'Pending', { reason: 'Family trip', submit: offsetISO(-1), chain: [...STD], stage: 0 }),
    mk(13, 'Sick Leave', offsetISO(1), offsetISO(1), 'Pending', { reason: 'Feeling unwell', doc: 'medical-note.pdf', chain: [...STD], stage: 1, trail: [trail('SUPERVISOR', 10, 'Bola Adeyemi', 'Mill Supervisor', 'Approved', offsetISO(-1))] }),
    mk(16, 'Annual Leave', offsetISO(5), offsetISO(9), 'Pending', { reason: 'Family event', chain: [...STD], stage: 2, trail: [trail('SUPERVISOR', 15, 'Jacob Yuen', 'Crushing Supervisor', 'Approved', offsetISO(-2)), trail('MANAGER', 14, 'Tobi Falana', 'Crushing Manager', 'Approved', offsetISO(-1))] }),
    mk(36, 'Sick Leave', offsetISO(0), offsetISO(1), 'Approved', { reason: "Doctor's note attached", doc: 'medical-note.pdf', decidedBy: 1, decidedAt: offsetISO(-1), chain: [...STD], stage: 3, trail: [trail('SUPERVISOR', 35, 'Kofi Asante', 'QC Supervisor', 'Approved', offsetISO(-4)), trail('MANAGER', 34, 'Efua Mensah', 'QC/QA Manager', 'Approved', offsetISO(-3)), trail('HR_MANAGER', 1, 'Adaeze Okafor', 'HR Manager', 'Approved', offsetISO(-1))] }),
    mk(12, 'Annual Leave', offsetISO(-2), offsetISO(0), 'Approved', { reason: 'Personal retreat', decidedBy: 1, decidedAt: offsetISO(-1), chain: [...STD], stage: 3, trail: [trail('SUPERVISOR', 10, 'Bola Adeyemi', 'Mill Supervisor', 'Approved', offsetISO(-4)), trail('MANAGER', 9, 'Olumide Bakare', 'Mill Manager', 'Approved', offsetISO(-3)), trail('HR_MANAGER', 1, 'Adaeze Okafor', 'HR Manager', 'Approved', offsetISO(-1))] }),
    mk(10, 'Annual Leave', offsetISO(7), offsetISO(9), 'Pending', { reason: 'Rest break', submit: offsetISO(-1), chain: ['MANAGER', 'HR_MANAGER'], stage: 0 }),
    mk(9, 'Annual Leave', offsetISO(10), offsetISO(12), 'Pending', { reason: 'Family ceremony', submit: offsetISO(-1), chain: ['HR_MANAGER'], stage: 0 }),
    mk(7, 'Annual Leave', offsetISO(5), offsetISO(6), 'Pending', { reason: 'Short break', submit: offsetISO(-1), chain: ['HR_MANAGER'], stage: 0 }),
    mk(1, 'Annual Leave', offsetISO(14), offsetISO(16), 'Pending', { reason: 'Annual vacation', submit: offsetISO(-1), chain: ['GM'], stage: 0 }),
    mk(31, 'Exam Leave', offsetISO(-5), offsetISO(-5), 'Rejected', { reason: 'Study leave', comment: 'Please attach your exam timetable and reapply.', decidedBy: 30, decidedAt: offsetISO(-4), doc: 'timetable.pdf', chain: [...STD], stage: 0, trail: [trail('SUPERVISOR', 30, 'Fatima Bello', 'Accounts Supervisor', 'Rejected', offsetISO(-4), 'Please attach your exam timetable and reapply.')] }),
  ];
  const entitlements: Database['entitlements'] = [];
  users.forEach((u) => {
    types.forEach((t) => {
      entitlements.push({ userId: u.id, type: t.name, year, days: t.entitlement });
    });
  });
  return {
    users,
    types,
    holidays: holidaysSeed(),
    leaves,
    entitlements,
    departments: ['Mill', 'Crushing', 'Plantations', 'Admin', 'Security', 'Account', 'QC/QA', 'Store', 'Kernel Recovery', 'Facility', 'Workshop'],
    notifications: [
      { id: 1, userId: 1, title: 'Final approval needed', body: 'Olumide Bakare (Mill Manager) applied for Annual Leave. Awaiting your approval.', at: toISO(new Date()), read: false, actor: { id: 9, name: 'Olumide Bakare', title: 'Mill Manager' }, link: { view: 'approvals', leaveId: 8 } },
      { id: 2, userId: 10, title: 'New team leave request', body: 'Tunde Alabi submitted Annual Leave. Awaiting your approval.', at: todayISO(), read: false, actor: { id: 11, name: 'Tunde Alabi', title: 'Field Officer' }, link: { view: 'approvals', leaveId: 1 } },
    ],
    audit: [{ id: 1, at: todayISO(), actor: 'System', action: 'Seed data created for JB Farms Limited V14 (59 users, 5 roles)' }],
    emails: [],
    pushSubs: [],
    nextId: 100,
    seedVersion: 2,
  };
}
