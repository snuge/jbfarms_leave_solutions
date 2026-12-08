// Core domain types for JB Farms Leave Management (V13).
export type Role = 'EMPLOYEE' | 'SUPERVISOR' | 'MANAGER' | 'HR_MANAGER' | 'HR_OFFICER';

export interface Prefs {
  sound: boolean;
}

export interface User {
  id: number;
  staffId: string;
  /** Assigned by the identity migration (migrateIdentity) for seeded records. */
  reg_number: string;
  name: string;
  email: string;
  title: string;
  dept: string;
  role: Role;
  supervisorId: number | null;
  isGM?: boolean;
  gender: string;
  employmentStatus: string;
  dateJoined: string;
  annualTier: number;
  photo: string | null;
  prefs: Prefs;
  active: boolean;
  passwordHash?: string;
  must_change_password?: boolean;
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

export interface Leave {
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
  chain: string[] | null;
  stage: number;
  trail: TrailEntry[];
}

export interface LeaveType {
  id: number;
  key?: string;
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

export interface Link {
  view: string;
  leaveId?: number;
}

export interface ActorRef {
  id: number;
  name: string;
  title: string;
}

export interface AppNotification {
  id: number | string;
  userId: number;
  title: string;
  body: string;
  at: string;
  read: boolean;
  link: Link | null;
  actor: ActorRef | null;
}

export interface AuditEntry {
  id: number | string;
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

export interface PushSub {
  userId: number | null;
  endpoint: string;
  at: string;
}

export interface DB {
  users: User[];
  types: LeaveType[];
  holidays: Holiday[];
  leaves: Leave[];
  entitlements: Entitlement[];
  departments: string[];
  notifications: AppNotification[];
  audit: AuditEntry[];
  emails: EmailLog[];
  pushSubs: PushSub[];
  _ledgerHead?: string;
  seedVersion?: number;
  nextId?: number;
}

export interface Balance {
  ent: number;
  used: number;
  pend: number;
  remaining: number;
  available: number;
}
