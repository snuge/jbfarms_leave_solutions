/** Shared data shapes for the leave system. */

export type Role = 'EMPLOYEE' | 'SUPERVISOR' | 'MANAGER' | 'HR_MANAGER' | 'HR_OFFICER';

export interface UserPrefs {
  sound: boolean;
}

export interface User {
  id: number;
  name: string;
  email: string;
  title: string;
  dept: string;
  role: Role;
  supervisorId: number | null;
  active: boolean;
  gender: string;
  employmentStatus: string;
  dateJoined: string;
  annualTier: number;
  staffId: string;
  photo: string | null;
  prefs: UserPrefs;
  reg_number: string;
  passwordHash: string;
  must_change_password: boolean;
  isGM?: boolean;
}

export type LeaveStatus = 'Pending' | 'Approved' | 'Rejected' | 'Cancelled';

export interface TrailEntry {
  step: string;
  userId: number | null;
  name: string;
  title: string;
  action: string;
  at: string;
  comment: string;
}

export interface LeaveRecord {
  id: number;
  userId: number;
  type: string;
  start: string;
  end: string;
  reason: string;
  submit: string;
  status: LeaveStatus;
  comment: string;
  decidedBy: number | null;
  decidedAt: string | null;
  doc: string;
  docData?: string;
  createdAt: string;
  chain: string[];
  stage: number;
  trail: TrailEntry[];
}

export interface LeaveType {
  id: number;
  key: string;
  name: string;
  color: string;
  entitlement: number;
  docRequired: boolean;
  active: boolean;
}

export interface Entitlement {
  userId: number;
  type: string;
  year: number;
  days: number;
}

export interface Holiday {
  date: string;
  name: string;
}

export interface Notification {
  id: number;
  userId: number;
  title: string;
  body: string;
  at: string;
  read: boolean;
  actor: { id: number; name: string; title: string };
  link: { view: string; leaveId: number };
}

export interface AuditEntry {
  id: number;
  at: string;
  actor: string;
  action: string;
  ref?: string;
  prev?: string;
  hash?: string;
}

export interface EmailLog {
  to: string;
  subject: string;
  body: string;
  at: string;
}

export interface Database {
  users: User[];
  types: LeaveType[];
  holidays: Holiday[];
  leaves: LeaveRecord[];
  entitlements: Entitlement[];
  departments: string[];
  notifications: Notification[];
  audit: AuditEntry[];
  emails: EmailLog[];
  pushSubs: unknown[];
  nextId: number;
  seedVersion: number;
  _ledgerHead?: string;
}
