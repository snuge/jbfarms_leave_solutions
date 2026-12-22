import type { Db, Leave } from '../types';
import { offset, todayISO } from './core';
import { SEED_DEPARTMENTS, SEED_TYPES, SEED_USERS, seedHolidays } from './seedUsers';

const STD = ['SUPERVISOR', 'MANAGER', 'HR_MANAGER'];

function tr(step: string, userId: number, name: string, title: string, action: string, at: string, comment = '') {
  return { step, userId, name, title, action, at, comment };
}

function mk(
  id: number, userId: number, type: string, start: string, end: string, status: Leave['status'],
  extra: Partial<Leave> = {},
): Leave {
  return {
    id, userId, type, start, end,
    reason: '—', submit: offset(-6), status, comment: '', decidedBy: null, decidedAt: null,
    doc: '', docData: '', createdAt: extra.submit || offset(-6),
    chain: null as unknown as string[], stage: 0, trail: [], ...extra,
  };
}

// Seed database, identical in content to the base version.
export function buildSeed(): Db {
  const users = SEED_USERS.map((u) => ({ ...u, reg_number: '', passwordHash: '', must_change_password: false as boolean }));
  const types = SEED_TYPES.map((t) => ({ ...t }));
  const hol = seedHolidays();
  const leaves: Leave[] = [
    mk(1, 11, 'Annual Leave', offset(2), offset(4), 'Pending', { reason: 'Family trip', submit: offset(-1), chain: STD, stage: 0 }),
    mk(2, 13, 'Sick Leave', offset(1), offset(1), 'Pending', { reason: 'Feeling unwell', doc: 'medical-note.pdf', chain: STD, stage: 1, trail: [tr('SUPERVISOR', 10, 'Bola Adeyemi', 'Mill Supervisor', 'Approved', offset(-1))] }),
    mk(3, 16, 'Annual Leave', offset(5), offset(9), 'Pending', { reason: 'Family event', chain: STD, stage: 2, trail: [tr('SUPERVISOR', 15, 'Jacob Yuen', 'Crushing Supervisor', 'Approved', offset(-2)), tr('MANAGER', 14, 'Tobi Falana', 'Crushing Manager', 'Approved', offset(-1))] }),
    mk(4, 36, 'Sick Leave', offset(0), offset(1), 'Approved', { reason: "Doctor's note attached", doc: 'medical-note.pdf', decidedBy: 1, decidedAt: offset(-1), chain: STD, stage: 3, trail: [tr('SUPERVISOR', 35, 'Kofi Asante', 'QC Supervisor', 'Approved', offset(-4)), tr('MANAGER', 34, 'Efua Mensah', 'QC/QA Manager', 'Approved', offset(-3)), tr('HR_MANAGER', 1, 'Adaeze Okafor', 'HR Manager', 'Approved', offset(-1))] }),
    mk(5, 12, 'Annual Leave', offset(-2), offset(0), 'Approved', { reason: 'Personal retreat', decidedBy: 1, decidedAt: offset(-1), chain: STD, stage: 3, trail: [tr('SUPERVISOR', 10, 'Bola Adeyemi', 'Mill Supervisor', 'Approved', offset(-4)), tr('MANAGER', 9, 'Olumide Bakare', 'Mill Manager', 'Approved', offset(-3)), tr('HR_MANAGER', 1, 'Adaeze Okafor', 'HR Manager', 'Approved', offset(-1))] }),
    mk(6, 11, 'Casual Leave', offset(-9), offset(-9), 'Approved', { reason: 'Errand', decidedBy: 1, decidedAt: offset(-8), chain: STD, stage: 3, trail: [tr('SUPERVISOR', 10, 'Bola Adeyemi', 'Mill Supervisor', 'Approved', offset(-10)), tr('MANAGER', 9, 'Olumide Bakare', 'Mill Manager', 'Approved', offset(-9)), tr('HR_MANAGER', 1, 'Adaeze Okafor', 'HR Manager', 'Approved', offset(-8))] }),
    mk(7, 10, 'Annual Leave', offset(7), offset(9), 'Pending', { reason: 'Rest break', submit: offset(-1), chain: ['MANAGER', 'HR_MANAGER'], stage: 0 }),
    mk(8, 9, 'Annual Leave', offset(10), offset(12), 'Pending', { reason: 'Family ceremony', submit: offset(-1), chain: ['HR_MANAGER'], stage: 0 }),
    mk(9, 7, 'Annual Leave', offset(5), offset(6), 'Pending', { reason: 'Short break', submit: offset(-1), chain: ['HR_MANAGER'], stage: 0 }),
    mk(12, 32, 'Casual Leave', offset(-6), offset(-6), 'Approved', { reason: 'Personal errand', decidedBy: 1, decidedAt: offset(-5), chain: STD, stage: 3, trail: [tr('SUPERVISOR', 30, 'Fatima Bello', 'Accounts Supervisor', 'Approved', offset(-7)), tr('MANAGER', 29, 'Chuka Okonkwo', 'CFO', 'Approved', offset(-6)), tr('HR_MANAGER', 1, 'Adaeze Okafor', 'HR Manager', 'Approved', offset(-5))] }),
    mk(10, 1, 'Annual Leave', offset(14), offset(16), 'Pending', { reason: 'Annual vacation', submit: offset(-1), chain: ['GM'], stage: 0 }),
    mk(11, 31, 'Exam Leave', offset(-5), offset(-5), 'Rejected', { reason: 'Study leave', comment: 'Please attach your exam timetable and reapply.', decidedBy: 30, decidedAt: offset(-4), doc: 'timetable.pdf', chain: STD, stage: 0, trail: [tr('SUPERVISOR', 30, 'Fatima Bello', 'Accounts Supervisor', 'Rejected', offset(-4), 'Please attach your exam timetable and reapply.')] }),
    mk(13, 25, 'Annual Leave', offset(-4), offset(-2), 'Cancelled', { reason: 'Travel plans changed', chain: ['MANAGER', 'HR_MANAGER'], stage: 0, trail: [] }),
  ];
  const entitlements = users.flatMap((u) =>
    types.map((t) => ({
      userId: u.id,
      type: t.name,
      year: new Date().getFullYear(),
      days: t.name === 'Annual Leave' ? u.annualTier : t.entitlement,
    })),
  );
  return {
    users, types, holidays: hol, leaves, entitlements,
    departments: [...SEED_DEPARTMENTS],
    notifications: [
      { id: 1, userId: 1, title: 'Final approval needed', body: 'Olumide Bakare (Mill Manager) applied for Annual Leave. Awaiting your approval.', at: todayISO(), read: false, actor: { id: 9, name: 'Olumide Bakare', title: 'Mill Manager' }, link: { view: 'approvals', leaveId: 8 } },
      { id: 2, userId: 1, title: 'Final approval needed', body: 'Aisha Kano (Crushing Operator) applied for Annual Leave. Jacob Yuen (Supervisor) and Tobi Falana (Manager) approved. Awaiting your approval.', at: todayISO(), read: false, actor: { id: 16, name: 'Aisha Kano', title: 'Crushing Operator' }, link: { view: 'approvals', leaveId: 3 } },
      { id: 3, userId: 10, title: 'New team leave request', body: 'Tunde Alabi submitted Annual Leave. Awaiting your approval.', at: todayISO(), read: false, actor: { id: 11, name: 'Tunde Alabi', title: 'Field Officer' }, link: { view: 'approvals', leaveId: 1 } },
      { id: 4, userId: 9, title: 'Approval needed', body: 'Funke Adeyemi (Mill Operator) applied for Sick Leave. Bola Adeyemi (Mill Supervisor) approved. Awaiting your approval.', at: todayISO(), read: false, actor: { id: 13, name: 'Funke Adeyemi', title: 'Mill Operator' }, link: { view: 'approvals', leaveId: 2 } },
      { id: 5, userId: 9, title: 'Approval needed', body: 'Bola Adeyemi (Mill Supervisor) submitted Annual Leave. Awaiting your approval.', at: todayISO(), read: false, actor: { id: 10, name: 'Bola Adeyemi', title: 'Mill Supervisor' }, link: { view: 'approvals', leaveId: 7 } },
      { id: 6, userId: 11, title: 'Fully approved', body: 'Adaeze Okafor (HR Manager) gave final approval. Approved by: Bola Adeyemi (Supervisor), Olumide Bakare (Manager), Adaeze Okafor (HR Manager).', at: todayISO(), read: false, actor: { id: 1, name: 'Adaeze Okafor', title: 'HR Manager' }, link: { view: 'myapps', leaveId: 6 } },
      { id: 7, userId: 36, title: 'Fully approved', body: 'Adaeze Okafor (HR Manager) gave final approval for your Sick Leave.', at: todayISO(), read: false, actor: { id: 1, name: 'Adaeze Okafor', title: 'HR Manager' }, link: { view: 'myapps', leaveId: 4 } },
      { id: 8, userId: 7, title: 'Ready to record/file', body: 'Daniel Cheung Annual Leave fully approved. Ready to record and file.', at: todayISO(), read: false, actor: { id: 1, name: 'Adaeze Okafor', title: 'HR Manager' }, link: { view: 'allapps', leaveId: 5 } },
      { id: 9, userId: 59, title: 'Approval needed', body: 'Adaeze Okafor (HR Manager) submitted Annual Leave. Awaiting your approval.', at: todayISO(), read: false, actor: { id: 1, name: 'Adaeze Okafor', title: 'HR Manager' }, link: { view: 'approvals', leaveId: 10 } },
      { id: 10, userId: 16, title: 'Approved by manager', body: 'Tobi Falana (Crushing Manager) approved your Annual Leave. Next: HR Manager.', at: todayISO(), read: false, actor: { id: 14, name: 'Tobi Falana', title: 'Crushing Manager' }, link: { view: 'myapps', leaveId: 3 } },
    ],
    audit: [{ id: 1, at: todayISO(), actor: 'System', action: 'Leave system initialized for JB Farms Limited (59 staff accounts)' }],
    emails: [
      { to: 'supervisor.ops@jbfarms.ng', subject: 'New leave request to review', body: 'Tunde Alabi applied for Annual Leave. Please review in JB Farms Leave Management.', at: todayISO() },
      { to: 'hr@jbfarms.ng', subject: 'Leave needs final approval', body: 'Olumide Bakare applied for Annual Leave. Please give final approval in JB Farms Leave Management.', at: todayISO() },
    ],
    pushSubs: [],
    nextId: 100,
    seedVersion: 2,
  };
}
