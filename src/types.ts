export type Role = 'EMPLOYEE' | 'SUPERVISOR' | 'MANAGER' | 'HR_MANAGER' | 'HR_OFFICER';

export interface User {
  id: number;
  authUserId?: string | null;
  name: string;
  email: string;
  title: string;
  dept: string;
  role: Role;
  supervisorId: number | null;
  isGM?: boolean;
  active: boolean;
  gender: 'Female' | 'Male' | '';
  employmentStatus: string;
  dateJoined: string;
  annualTier: 10 | 15 | 20;
  reg_number: string;
  passwordHash: string;
  must_change_password: boolean;
  staffId: string;
  photo: string | null;
  photoPath?: string | null;
  prefs: { sound: boolean };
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
  docData: string;
  docPath?: string;
  reliefOfficerId?: number | null;
  createdAt: string;
  chain: string[];
  stage: number;
  trail: TrailEntry[];
}

export interface ApproverDelegation {
  id: number;
  delegatorId: number;
  delegateId: number;
  startDate: string;
  endDate: string;
  note: string;
  active: boolean;
}

export interface EmailOutboxItem {
  id: number;
  notificationId: number | null;
  userId: number;
  toEmail: string;
  subject: string;
  body: string;
  status: 'queued' | 'processing' | 'dry_run' | 'sent' | 'failed' | 'skipped';
  provider: string;
  error: string;
  createdAt: string;
  sentAt: string | null;
}

export interface LeaveType {
  id: number;
  key?: string;
  name: string;
  color: string;
  entitlement: number;
  docRequired: boolean;
  eligibleGenders?: Array<'Female' | 'Male' | ''>;
  active: boolean;
}

export interface Entitlement {
  userId: number;
  type: string;
  year: number;
  days: number;
}

export interface Notification {
  id: number;
  userId: number;
  title: string;
  body: string;
  at: string;
  read: boolean;
  link: { view: string; leaveId?: number } | null;
  actor: { id: number; name: string; title: string } | null;
}

export interface AuditEntry {
  id: number | string;
  at: string;
  actorId?: number | null;
  actor: string;
  action: string;
  ref?: string;
  dept?: string;
  prev?: string;
  hash?: string;
}

export interface Email {
  to: string;
  subject: string;
  body: string;
  at: string;
}

export interface AppSettings {
  letter: {
    officeAddr: string;
    signName: string;
    signTitle: string;
  };
  policy: {
    annualNoticeDays: number;
    forcePasswordChangeOnFirstLogin: boolean;
    enforceEligibility: boolean;
  };
}

export interface Db {
  users: User[];
  types: LeaveType[];
  holidays: { date: string; name: string }[];
  leaves: Leave[];
  entitlements: Entitlement[];
  departments: string[];
  departmentCc?: Record<string, string>;
  deptSchedules?: Record<string, 'mon-fri' | 'mon-sat'>;
  notifications: Notification[];
  audit: AuditEntry[];
  emails: Email[];
  delegations?: ApproverDelegation[];
  emailOutbox?: EmailOutboxItem[];
  pushSubs: Array<{ userId: number | null; endpoint: string; at: string }>;
  settings?: AppSettings;
  nextId: number;
  seedVersion: number;
  _ledgerHead?: string;
}
