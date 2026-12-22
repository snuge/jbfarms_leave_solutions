import { useSyncExternalStore } from 'react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import type {
  ApproverDelegation, AuditEntry, Db, EmailOutboxItem, Leave, LeaveStatus,
  LeaveType, Notification, TrailEntry, User,
} from '../types';
import {
  APPROVAL_CHAIN, CC_BY_DEPT, DEFAULT_PASSWORD, FORCE_PASSWORD_CHANGE_ON_FIRST_LOGIN,
  LEGACY_STORE_KEYS, OFFICE_ADDR, SIGN_NAME, SIGN_TITLE, STORE_KEY,
} from './config';
import { computeBalance, hashPassword, ledgerHash, normalizeReg, regForId, todayISO } from './core';
import { buildSeed } from './seed';
import { avatarPublicUrl, isSupabaseConfigured, supabase } from './supabase';

// --- persistence & reactivity ---

const listeners = new Set<() => void>();
let syncWarnMessage = '';
let dbHydrated = !isSupabaseConfigured;
let realtimeChannel: RealtimeChannel | null = null;
let refreshTimer: number | null = null;
let lastAuthUserId: string | null = null;

function emit() {
  listeners.forEach((l) => l());
}
function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export function setSyncWarning(msg: string) {
  if (syncWarnMessage === msg) return;
  syncWarnMessage = msg;
  refreshSnapshot();
  emit();
}

export function getSyncWarning(): string {
  return syncWarnMessage;
}

export function useSyncWarning(): string {
  return useSyncExternalStore(subscribe, () => syncWarnMessage);
}

export function isDbHydrated(): boolean {
  return dbHydrated;
}

export function useDbHydrated(): boolean {
  return useSyncExternalStore(subscribe, () => dbHydrated);
}

function emptyDb(): Db {
  return {
    users: [],
    types: [],
    holidays: [],
    leaves: [],
    entitlements: [],
    departments: [],
    departmentCc: { ...CC_BY_DEPT },
    deptSchedules: { Security: 'mon-sat' },
    notifications: [],
    audit: [],
    emails: [],
    delegations: [],
    emailOutbox: [],
    pushSubs: [],
    settings: {
      letter: { officeAddr: OFFICE_ADDR, signName: SIGN_NAME, signTitle: SIGN_TITLE },
      policy: {
        annualNoticeDays: 14,
        forcePasswordChangeOnFirstLogin: FORCE_PASSWORD_CHANGE_ON_FIRST_LOGIN,
        enforceEligibility: true,
      },
    },
    nextId: 100,
    seedVersion: 2,
  };
}

function readLS(key: string): Db | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const d = JSON.parse(raw) as Db;
    return d && (d as Db).users ? d : null;
  } catch {
    return null;
  }
}

let db!: Db;
let snapshot!: Db;

function refreshSnapshot() {
  snapshot = { ...db };
}

function loadLocalStore(): Db {
  let d = readLS(STORE_KEY);
  if (!d || !d.users) {
    for (const k of LEGACY_STORE_KEYS) {
      const leg = readLS(k);
      if (leg) {
        d = leg;
        break;
      }
    }
  }
  if (!d || !d.users || d.seedVersion !== 2) d = buildSeed();
  db = d;
  migrateIdentity(db);
  migratePolicy(db);
  migrateChain(db);
  migrateLedger(db);
  persist(db);
  refreshSnapshot();
  return db;
}

if (isSupabaseConfigured) {
  db = emptyDb();
  refreshSnapshot();
} else {
  db = loadLocalStore();
}

function persist(d: Db) {
  if (isSupabaseConfigured) return;
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(d));
    if (syncWarnMessage) syncWarnMessage = '';
  } catch {
    syncWarnMessage = 'Saving failed in this browser. Your latest change may not persist after reload.';
  }
}

export function saveDb() {
  persist(db);
  refreshSnapshot();
  emit();
}

export function getDb(): Db {
  return db;
}

export function useDb(): Db {
  return useSyncExternalStore(subscribe, () => snapshot);
}

// --- Supabase hydration & realtime ---

interface ProfileRow {
  id: number;
  auth_user_id: string | null;
  reg_number: string;
  staff_id: string;
  name: string;
  email: string;
  title: string;
  dept: string;
  role: User['role'];
  supervisor_id: number | null;
  is_gm: boolean;
  active: boolean;
  gender: User['gender'];
  employment_status: string;
  date_joined: string;
  annual_tier: 10 | 15 | 20;
  photo_path: string | null;
  prefs: { sound?: boolean } | null;
  must_change_password: boolean;
}

interface LeaveRow {
  id: number;
  user_id: number;
  type: string;
  start_date: string;
  end_date: string;
  reason: string;
  submit_date: string;
  status: LeaveStatus;
  comment: string;
  decided_by: number | null;
  decided_at: string | null;
  doc_name: string;
  doc_path: string;
  relief_officer_id: number | null;
  chain: string[];
  stage: number;
  trail: TrailEntry[];
  created_at: string;
}

interface LeaveTypeRow {
  id: number;
  key: string | null;
  name: string;
  color: string;
  entitlement: number;
  doc_required: boolean;
  eligible_genders: Array<'Female' | 'Male' | ''> | null;
  active: boolean;
}

interface EntitlementRow {
  user_id: number;
  leave_type_name: string;
  year: number;
  days: number;
}

interface NotificationRow {
  id: number;
  user_id: number;
  title: string;
  body: string;
  at: string;
  read: boolean;
  link: { view: string; leaveId?: number } | null;
  actor: { id: number; name: string; title: string } | null;
}

interface AuditRow {
  id: number;
  at: string;
  actor_id: number | null;
  actor: string;
  action: string;
  ref: string;
  dept: string;
  prev_hash: string;
  entry_hash: string;
}

interface DeptRow {
  name: string;
  cc_title: string;
  schedule?: 'mon-fri' | 'mon-sat';
}

interface SettingRow {
  key: string;
  value: Record<string, unknown>;
}

interface DelegationRow {
  id: number;
  delegator_id: number;
  delegate_id: number;
  start_date: string;
  end_date: string;
  note: string;
  active: boolean;
}

interface EmailOutboxRow {
  id: number;
  notification_id: number | null;
  user_id: number;
  to_email: string;
  subject: string;
  body: string;
  status: EmailOutboxItem['status'];
  provider: string;
  error: string;
  created_at: string;
  sent_at: string | null;
}

function mapProfile(r: ProfileRow): User {
  return {
    id: Number(r.id),
    authUserId: r.auth_user_id,
    name: r.name,
    email: r.email || '',
    title: r.title || '',
    dept: r.dept,
    role: r.role,
    supervisorId: r.supervisor_id != null ? Number(r.supervisor_id) : null,
    isGM: Boolean(r.is_gm),
    active: Boolean(r.active),
    gender: (r.gender || '') as User['gender'],
    employmentStatus: r.employment_status || 'Confirmed',
    dateJoined: (r.date_joined || '').slice(0, 10),
    annualTier: (r.annual_tier || 10) as 10 | 15 | 20,
    reg_number: r.reg_number,
    passwordHash: '',
    must_change_password: Boolean(r.must_change_password),
    staffId: r.staff_id,
    photo: avatarPublicUrl(r.photo_path),
    photoPath: r.photo_path,
    prefs: { sound: r.prefs?.sound !== false },
  };
}

function mapLeave(r: LeaveRow): Leave {
  return {
    id: Number(r.id),
    userId: Number(r.user_id),
    type: r.type,
    start: (r.start_date || '').slice(0, 10),
    end: (r.end_date || '').slice(0, 10),
    reason: r.reason || '—',
    submit: (r.submit_date || '').slice(0, 10),
    status: r.status,
    comment: r.comment || '',
    decidedBy: r.decided_by != null ? Number(r.decided_by) : null,
    decidedAt: r.decided_at ? r.decided_at.slice(0, 10) : null,
    doc: r.doc_name || '',
    docData: '',
    docPath: r.doc_path || '',
    reliefOfficerId: r.relief_officer_id != null ? Number(r.relief_officer_id) : null,
    createdAt: (r.created_at || r.submit_date || '').slice(0, 10),
    chain: Array.isArray(r.chain) ? r.chain : [],
    stage: Number(r.stage) || 0,
    trail: Array.isArray(r.trail) ? r.trail : [],
  };
}

function mapLeaveType(r: LeaveTypeRow): LeaveType {
  return {
    id: Number(r.id),
    key: r.key || undefined,
    name: r.name,
    color: r.color || '#0b4d36',
    entitlement: Number(r.entitlement) || 10,
    docRequired: Boolean(r.doc_required),
    eligibleGenders: Array.isArray(r.eligible_genders) ? r.eligible_genders : ['Female', 'Male', ''],
    active: Boolean(r.active),
  };
}

function mapNotification(r: NotificationRow): Notification {
  return {
    id: Number(r.id),
    userId: Number(r.user_id),
    title: r.title,
    body: r.body,
    at: (r.at || '').slice(0, 10),
    read: Boolean(r.read),
    link: r.link || null,
    actor: r.actor || null,
  };
}

function mapAudit(r: AuditRow): AuditEntry {
  return {
    id: Number(r.id),
    at: (r.at || '').slice(0, 10),
    actorId: r.actor_id != null ? Number(r.actor_id) : null,
    actor: r.actor,
    action: r.action,
    ref: r.ref || '',
    dept: r.dept || '',
    prev: r.prev_hash || 'GENESIS',
    hash: r.entry_hash || '',
  };
}

interface BootstrapPayload {
  departments?: DeptRow[];
  profiles?: ProfileRow[];
  leave_types?: LeaveTypeRow[];
  holidays?: Array<{ date: string; name: string }>;
  entitlements?: EntitlementRow[];
  leaves?: LeaveRow[];
  notifications?: NotificationRow[];
  audit_log?: AuditRow[];
  app_settings?: SettingRow[];
  approver_delegations?: DelegationRow[];
  email_outbox?: EmailOutboxRow[];
}

export async function hydrateFromSupabase(authUserId?: string): Promise<User | null> {
  if (!supabase) return null;
  if (authUserId) lastAuthUserId = authUserId;
  const targetAuthId = authUserId || lastAuthUserId;

  let depts: DeptRow[] = [];
  let profileRows: ProfileRow[] = [];
  let typeRows: LeaveTypeRow[] = [];
  let holidayRows: Array<{ date: string; name: string }> = [];
  let entRows: EntitlementRow[] = [];
  let leaveRows: LeaveRow[] = [];
  let notifRows: NotificationRow[] = [];
  let rawAuditRows: AuditRow[] = [];
  let settingRows: SettingRow[] = [];
  let delegationRows: DelegationRow[] = [];
  let outboxRows: EmailOutboxRow[] = [];

  // Fast path: 1 single RPC round trip returning all RLS-scoped tables as JSONB.
  const boot = await supabase.rpc('get_portal_bootstrap_rpc');
  if (!boot.error && boot.data && typeof boot.data === 'object') {
    const p = boot.data as BootstrapPayload;
    depts = p.departments || [];
    profileRows = p.profiles || [];
    typeRows = p.leave_types || [];
    holidayRows = p.holidays || [];
    entRows = p.entitlements || [];
    leaveRows = p.leaves || [];
    notifRows = p.notifications || [];
    rawAuditRows = p.audit_log || [];
    settingRows = p.app_settings || [];
    delegationRows = p.approver_delegations || [];
    outboxRows = p.email_outbox || [];
  } else {
    // Fallback path if RPC is not yet deployed on a fresh project.
    const [
      deptsRes,
      profilesRes,
      typesRes,
      holidaysRes,
      entRes,
      leavesRes,
      notifRes,
      auditRes,
      settingsRes,
      delegationsRes,
      outboxRes,
    ] = await Promise.all([
      supabase.from('departments').select('name, cc_title, schedule').order('name', { ascending: true }),
      supabase.from('profiles').select('*').order('id', { ascending: true }),
      supabase.from('leave_types').select('*').order('id', { ascending: true }),
      supabase.from('holidays').select('date, name').order('date', { ascending: true }),
      supabase.from('entitlements').select('user_id, leave_type_name, year, days'),
      supabase.from('leaves').select('*').order('id', { ascending: false }),
      supabase.from('notifications').select('*').order('id', { ascending: true }),
      supabase.from('audit_log').select('*').order('id', { ascending: false }).limit(200),
      supabase.from('app_settings').select('key, value'),
      supabase.from('approver_delegations').select('*').eq('active', true).order('start_date', { ascending: true }),
      supabase.from('email_outbox').select('*').order('id', { ascending: false }).limit(50),
    ]);

    const firstErr =
      deptsRes.error ||
      profilesRes.error ||
      typesRes.error ||
      holidaysRes.error ||
      entRes.error ||
      leavesRes.error ||
      notifRes.error ||
      auditRes.error ||
      settingsRes.error;

    if (firstErr) {
      setSyncWarning(`Database sync error: ${firstErr.message}`);
      dbHydrated = true;
      emit();
      return null;
    }

    depts = (deptsRes.data || []) as DeptRow[];
    profileRows = (profilesRes.data || []) as ProfileRow[];
    typeRows = (typesRes.data || []) as LeaveTypeRow[];
    holidayRows = (holidaysRes.data || []) as Array<{ date: string; name: string }>;
    entRows = (entRes.data || []) as EntitlementRow[];
    leaveRows = (leavesRes.data || []) as LeaveRow[];
    notifRows = (notifRes.data || []) as NotificationRow[];
    rawAuditRows = (auditRes.data || []) as AuditRow[];
    settingRows = (settingsRes.data || []) as SettingRow[];
    delegationRows = (delegationsRes.data || []) as DelegationRow[];
    outboxRows = (outboxRes.data || []) as EmailOutboxRow[];
  }

  const deptCc: Record<string, string> = { ...CC_BY_DEPT };
  const deptSchedules: Record<string, 'mon-fri' | 'mon-sat'> = {};
  for (const d of depts) {
    if (d.cc_title) deptCc[d.name] = d.cc_title;
    deptSchedules[d.name] = d.schedule === 'mon-sat' || (d.schedule == null && d.name === 'Security') ? 'mon-sat' : 'mon-fri';
  }

  const users = profileRows.map(mapProfile);
  const types = typeRows.map(mapLeaveType);
  const holidays = holidayRows.map((h) => ({
    date: h.date.slice(0, 10),
    name: h.name,
  }));
  const entitlements = entRows.map((e) => ({
    userId: Number(e.user_id),
    type: e.leave_type_name,
    year: Number(e.year),
    days: Number(e.days),
  }));
  const leaves = leaveRows.map(mapLeave);
  const notifications = notifRows.map(mapNotification);
  const auditRows = rawAuditRows.map(mapAudit);
  const delegations: ApproverDelegation[] = delegationRows.map((d) => ({
    id: Number(d.id),
    delegatorId: Number(d.delegator_id),
    delegateId: Number(d.delegate_id),
    startDate: (d.start_date || '').slice(0, 10),
    endDate: (d.end_date || '').slice(0, 10),
    note: d.note || '',
    active: Boolean(d.active),
  }));
  const emailOutbox: EmailOutboxItem[] = outboxRows.map((e) => ({
    id: Number(e.id),
    notificationId: e.notification_id != null ? Number(e.notification_id) : null,
    userId: Number(e.user_id),
    toEmail: e.to_email || '',
    subject: e.subject || '',
    body: e.body || '',
    status: e.status,
    provider: e.provider || '',
    error: e.error || '',
    createdAt: (e.created_at || '').slice(0, 10),
    sentAt: e.sent_at ? e.sent_at.slice(0, 10) : null,
  }));

  const settings = emptyDb().settings!;
  for (const row of settingRows) {
    if (row.key === 'letter_config' && row.value) {
      settings.letter = {
        officeAddr: String(row.value.office_addr || OFFICE_ADDR),
        signName: String(row.value.sign_name || SIGN_NAME),
        signTitle: String(row.value.sign_title || SIGN_TITLE),
      };
    }
    if (row.key === 'policy_config' && row.value) {
      const rawNotice = Number(row.value.annual_notice_days);
      settings.policy = {
        annualNoticeDays: Number.isFinite(rawNotice) ? Math.max(0, Math.min(90, Math.floor(rawNotice))) : 14,
        forcePasswordChangeOnFirstLogin: row.value.force_password_change_on_first_login !== false,
        enforceEligibility: row.value.enforce_eligibility !== false,
      };
    }
  }

  db = {
    users,
    types,
    holidays,
    leaves,
    entitlements,
    departments: depts.map((d) => d.name),
    departmentCc: deptCc,
    deptSchedules,
    notifications,
    audit: auditRows,
    emails: [],
    delegations,
    emailOutbox,
    pushSubs: [],
    settings,
    nextId: 100,
    seedVersion: 2,
    _ledgerHead: auditRows[0]?.hash || 'GENESIS',
  };
  syncWarnMessage = '';
  dbHydrated = true;
  refreshSnapshot();
  emit();

  if (!targetAuthId) return null;
  return users.find((u) => u.authUserId === targetAuthId && u.active) || null;
}

export function startRealtimeSync(authUserId: string) {
  if (!supabase) return;
  stopRealtimeSync();
  lastAuthUserId = authUserId;

  const scheduleRefresh = () => {
    if (refreshTimer != null) window.clearTimeout(refreshTimer);
    refreshTimer = window.setTimeout(() => {
      refreshTimer = null;
      void hydrateFromSupabase(authUserId);
    }, 280);
  };

  realtimeChannel = supabase
    .channel(`jb-leave-sync-${authUserId}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'leaves' }, scheduleRefresh)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'notifications' }, scheduleRefresh)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'profiles' }, scheduleRefresh)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'entitlements' }, scheduleRefresh)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'leave_types' }, scheduleRefresh)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'holidays' }, scheduleRefresh)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'departments' }, scheduleRefresh)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'audit_log' }, scheduleRefresh)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'approver_delegations' }, scheduleRefresh)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'email_outbox' }, scheduleRefresh)
    .subscribe();
}

export function stopRealtimeSync() {
  if (refreshTimer != null) {
    window.clearTimeout(refreshTimer);
    refreshTimer = null;
  }
  if (realtimeChannel && supabase) {
    void supabase.removeChannel(realtimeChannel);
    realtimeChannel = null;
  }
}

export function clearSyncedDb() {
  stopRealtimeSync();
  lastAuthUserId = null;
  if (isSupabaseConfigured) {
    db = emptyDb();
    syncWarnMessage = '';
    dbHydrated = true;
    refreshSnapshot();
    emit();
  }
}

// --- Supabase HR / Profile / Notification / Audit mutations ---

export async function invokeManageStaff<T extends { ok: boolean; message?: string } = { ok: boolean; message?: string }>(
  body: Record<string, unknown>,
): Promise<T> {
  if (!supabase) {
    return { ok: false, message: 'Supabase is not configured.' } as T;
  }
  const { data: sess } = await supabase.auth.getSession();
  const token = sess.session?.access_token;
  if (!token) return { ok: false, message: 'Your session expired. Sign in again.' } as T;

  const { data, error } = await supabase.functions.invoke('manage-staff', {
    body,
    headers: { Authorization: `Bearer ${token}` },
  });
  if (error) {
    let msg = error.message;
    try {
      const ctx = (error as { context?: Response }).context;
      if (ctx) {
        const parsed = await ctx.json();
        if (parsed?.message) msg = parsed.message;
      }
    } catch {
      /* ignore parse error */
    }
    return { ok: false, message: msg || 'Staff request failed.' } as T;
  }
  await hydrateFromSupabase();
  return data as T;
}

export async function markNotificationRead(id: number): Promise<void> {
  const n = db.notifications.find((x) => x.id === id);
  if (n && !n.read) {
    n.read = true;
    refreshSnapshot();
    emit();
  }
  if (supabase) {
    const { error } = await supabase.rpc('mark_notification_read_rpc', { p_id: id });
    if (error) setSyncWarning(`Could not update notification: ${error.message}`);
  } else {
    saveDb();
  }
}

export async function markAllNotificationsRead(userId: number): Promise<void> {
  db.notifications.forEach((n) => {
    if (n.userId === userId) n.read = true;
  });
  refreshSnapshot();
  emit();
  if (supabase) {
    const { error } = await supabase.rpc('mark_all_notifications_read_rpc');
    if (error) setSyncWarning(`Could not mark notifications read: ${error.message}`);
  } else {
    saveDb();
  }
}

export async function updateMySoundPref(userId: number, soundOn: boolean): Promise<void> {
  const u = db.users.find((x) => x.id === userId);
  if (u) {
    u.prefs = { ...(u.prefs || {}), sound: soundOn };
    refreshSnapshot();
    emit();
  }
  if (supabase) {
    const { error } = await supabase.rpc('update_my_prefs_rpc', { p_sound: soundOn });
    if (error) setSyncWarning(`Could not save sound preference: ${error.message}`);
  } else {
    saveDb();
  }
}

export async function uploadMyAvatar(userId: number, blob: Blob, dataUrlFallback: string): Promise<{ ok: boolean; message: string }> {
  if (supabase) {
    const path = `${userId}/avatar-${Date.now()}.jpg`;
    const { error: upErr } = await supabase.storage
      .from('avatars')
      .upload(path, blob, { contentType: 'image/jpeg', upsert: true });
    if (upErr) return { ok: false, message: `Photo upload failed: ${upErr.message}` };
    const { error: rpcErr } = await supabase.rpc('update_my_photo_rpc', { p_photo_path: path });
    if (rpcErr) return { ok: false, message: `Could not link photo: ${rpcErr.message}` };
    await hydrateFromSupabase();
    return { ok: true, message: 'Profile picture updated.' };
  }
  const u = db.users.find((x) => x.id === userId);
  if (u) {
    u.photo = dataUrlFallback;
    saveDb();
  }
  return { ok: true, message: 'Profile picture updated.' };
}

export async function removeMyAvatar(userId: number): Promise<{ ok: boolean; message: string }> {
  const u = db.users.find((x) => x.id === userId);
  if (supabase) {
    if (u?.photoPath) {
      await supabase.storage.from('avatars').remove([u.photoPath]);
    }
    const { error } = await supabase.rpc('update_my_photo_rpc', { p_photo_path: '' });
    if (error) return { ok: false, message: error.message };
    await hydrateFromSupabase();
    return { ok: true, message: 'Profile photo removed.' };
  }
  if (u) {
    u.photo = null;
    saveDb();
  }
  return { ok: true, message: 'Profile photo removed.' };
}

export async function setEmployeeAnnualTier(actor: User, uid: number, days: 10 | 15 | 20): Promise<{ ok: boolean; message: string }> {
  if (supabase) {
    const { data, error } = await supabase.rpc('hr_set_annual_tier_rpc', { p_user_id: uid, p_days: days });
    if (error) return { ok: false, message: error.message };
    await hydrateFromSupabase();
    return (data as { ok: boolean; message: string }) || { ok: true, message: 'Annual tier updated.' };
  }
  const y = new Date().getFullYear();
  const target = db.users.find((u) => u.id === uid);
  if (target) target.annualTier = days;
  const e = db.entitlements.find((x) => x.userId === uid && x.type === 'Annual Leave' && x.year === y);
  if (!e) db.entitlements.push({ userId: uid, type: 'Annual Leave', year: y, days });
  else e.days = days;
  audit(actor, `Set annual tier for ${target?.name || 'employee'} to ${days} days`);
  saveDb();
  return { ok: true, message: `Annual tier set to ${days} days for ${target?.name || 'employee'}.` };
}

export async function addDepartment(actor: User, name: string): Promise<{ ok: boolean; message: string }> {
  const clean = name.trim();
  if (!clean) return { ok: false, message: 'Department name is required.' };
  if (supabase) {
    const { data, error } = await supabase.rpc('hr_add_department_rpc', { p_name: clean });
    if (error) return { ok: false, message: error.message };
    await hydrateFromSupabase();
    return (data as { ok: boolean; message: string }) || { ok: true, message: 'Department added.' };
  }
  if (db.departments.includes(clean)) return { ok: false, message: 'That department already exists.' };
  db.departments.push(clean);
  audit(actor, `Added department ${clean}`);
  saveDb();
  return { ok: true, message: 'Department added.' };
}

export async function updateDepartment(
  actor: User,
  payload: {
    oldName: string;
    newName: string;
    schedule: 'mon-fri' | 'mon-sat';
    updateLead: boolean;
    leadId: number | null;
  },
): Promise<{ ok: boolean; message: string }> {
  const oldName = payload.oldName.trim();
  const newName = payload.newName.trim();
  if (!newName) return { ok: false, message: 'Department name cannot be empty.' };

  if (supabase) {
    const { data, error } = await supabase.rpc('hr_update_department_rpc', {
      p_old_name: oldName,
      p_new_name: newName,
      p_schedule: payload.schedule,
      p_update_lead: payload.updateLead,
      p_lead_id: payload.leadId,
    });
    if (error) return { ok: false, message: error.message };
    await hydrateFromSupabase();
    return (data as { ok: boolean; message: string }) || { ok: true, message: `Saved ${newName}.` };
  }

  if (newName.toLowerCase() !== oldName.toLowerCase() && db.departments.some((x) => x.toLowerCase() === newName.toLowerCase())) {
    return { ok: false, message: 'A department with that name already exists.' };
  }
  if (payload.updateLead && payload.leadId != null) {
    const cand = db.users.find((u) => u.id === payload.leadId && u.active && u.dept === oldName);
    if (!cand) return { ok: false, message: 'Selected department lead must be an active member of this department.' };
    if (cand.isGM || cand.role === 'HR_MANAGER' || cand.role === 'HR_OFFICER') {
      return { ok: false, message: 'Change HR or GM staff roles from Staff Roster instead.' };
    }
  }
  if (newName !== oldName) {
    db.departments = db.departments.map((x) => (x === oldName ? newName : x));
    db.users.forEach((u) => {
      if (u.dept === oldName) u.dept = newName;
    });
    if (db.deptSchedules && oldName in db.deptSchedules) delete db.deptSchedules[oldName];
  }
  db.deptSchedules = db.deptSchedules || {};
  db.deptSchedules[newName] = payload.schedule;
  if (payload.updateLead) {
    db.users.forEach((u) => {
      if (u.dept === newName && u.role === 'MANAGER' && !u.isGM && u.id !== payload.leadId) {
        u.role = 'SUPERVISOR';
      }
    });
    if (payload.leadId != null) {
      const target = db.users.find((u) => u.id === payload.leadId && u.dept === newName);
      if (target && !target.isGM && target.role !== 'HR_MANAGER' && target.role !== 'HR_OFFICER') {
        target.role = 'MANAGER';
      }
    }
  }
  audit(actor, `Updated department ${oldName}${newName !== oldName ? ` -> ${newName}` : ''} (${payload.schedule === 'mon-sat' ? 'Mon-Sat' : 'Mon-Fri'})`, `dept:${newName}`, newName);
  saveDb();
  return { ok: true, message: `Saved ${newName}.` };
}

export async function removeDepartment(actor: User, name: string): Promise<{ ok: boolean; message: string }> {
  if (supabase) {
    const { data, error } = await supabase.rpc('hr_remove_department_rpc', { p_name: name });
    if (error) return { ok: false, message: error.message };
    await hydrateFromSupabase();
    return (data as { ok: boolean; message: string }) || { ok: true, message: `Removed department ${name}.` };
  }
  if (db.users.some((u) => u.dept === name)) return { ok: false, message: 'Department has staff. Reassign them first.' };
  db.departments = db.departments.filter((x) => x !== name);
  audit(actor, `Removed department ${name}`);
  saveDb();
  return { ok: true, message: `Removed department ${name}.` };
}

export async function upsertLeaveType(
  actor: User,
  payload: { id?: number | null; name: string; color: string; entitlement: number; docRequired: boolean; eligibleGenders: Array<'Female' | 'Male' | ''> },
): Promise<{ ok: boolean; message: string }> {
  if (supabase) {
    const { data, error } = await supabase.rpc('hr_upsert_leave_type_rpc', {
      p_id: payload.id ?? null,
      p_name: payload.name,
      p_color: payload.color,
      p_entitlement: payload.entitlement,
      p_doc_required: payload.docRequired,
      p_eligible_genders: payload.eligibleGenders,
    });
    if (error) return { ok: false, message: error.message };
    await hydrateFromSupabase();
    return (data as { ok: boolean; message: string }) || { ok: true, message: 'Leave type saved.' };
  }
  const days = Math.max(1, Math.min(180, Math.floor(payload.entitlement || 10)));
  const v = {
    name: payload.name.trim(),
    color: payload.color,
    entitlement: days,
    docRequired: payload.docRequired,
    eligibleGenders: payload.eligibleGenders,
  };
  if (payload.id) {
    const t = db.types.find((x) => x.id === payload.id);
    if (!t) return { ok: false, message: 'Leave type not found.' };
    const old = t.name;
    Object.assign(t, v);
    db.entitlements.forEach((en) => {
      if (en.type === old) en.type = v.name;
    });
    db.leaves.forEach((l) => {
      if (l.type === old) l.type = v.name;
    });
    audit(actor, `Updated leave type ${v.name}`);
    saveDb();
    return { ok: true, message: 'Leave type updated.' };
  }
  db.types.push({ id: Math.max(0, ...db.types.map((t) => t.id)) + 1, ...v, active: true });
  db.users.forEach((u) =>
    db.entitlements.push({ userId: u.id, type: v.name, year: new Date().getFullYear(), days: v.entitlement }),
  );
  audit(actor, `Added leave type ${v.name}`);
  saveDb();
  return { ok: true, message: 'Leave type added.' };
}

export async function toggleLeaveType(actor: User, id: number): Promise<{ ok: boolean; message: string }> {
  if (supabase) {
    const { data, error } = await supabase.rpc('hr_toggle_leave_type_rpc', { p_id: id });
    if (error) return { ok: false, message: error.message };
    await hydrateFromSupabase();
    return (data as { ok: boolean; message: string }) || { ok: true, message: 'Leave type updated.' };
  }
  const x = db.types.find((y) => y.id === id);
  if (!x) return { ok: false, message: 'Leave type not found.' };
  x.active = !x.active;
  audit(actor, `${x.active ? 'Enabled' : 'Disabled'} leave type ${x.name}`);
  saveDb();
  return { ok: true, message: `${x.active ? 'Enabled' : 'Disabled'} ${x.name}.` };
}

export async function syncLeaveTypeEntitlements(actor: User, name: string): Promise<{ ok: boolean; message: string }> {
  if (supabase) {
    const { data, error } = await supabase.rpc('hr_sync_leave_type_entitlements_rpc', { p_name: name });
    if (error) return { ok: false, message: error.message };
    await hydrateFromSupabase();
    return (data as { ok: boolean; message: string }) || { ok: true, message: `Entitlement synced for ${name}.` };
  }
  const t = db.types.find((x) => x.name === name);
  if (!t) return { ok: false, message: 'Select or save a leave type first.' };
  const y = new Date().getFullYear();
  db.users.filter((u) => u.active).forEach((u) => {
    const target = t.name === 'Annual Leave' ? u.annualTier : t.entitlement;
    const en = db.entitlements.find((x) => x.userId === u.id && x.type === t.name && x.year === y);
    if (en) en.days = target;
    else db.entitlements.push({ userId: u.id, type: t.name, year: y, days: target });
  });
  audit(actor, `Applied default entitlement for ${t.name}`);
  saveDb();
  return { ok: true, message: `Entitlement synced for ${t.name}.` };
}

export async function addHoliday(actor: User, date: string, name: string): Promise<{ ok: boolean; message: string }> {
  if (supabase) {
    const { data, error } = await supabase.rpc('hr_add_holiday_rpc', { p_date: date, p_name: name.trim() });
    if (error) return { ok: false, message: error.message };
    await hydrateFromSupabase();
    return (data as { ok: boolean; message: string }) || { ok: true, message: 'Holiday added.' };
  }
  db.holidays = db.holidays.filter((x) => x.date !== date);
  db.holidays.push({ date, name: name.trim() });
  audit(actor, `Added holiday ${name.trim()} (${date})`);
  saveDb();
  return { ok: true, message: 'Holiday added.' };
}

export async function removeHoliday(actor: User, date: string, name: string): Promise<{ ok: boolean; message: string }> {
  if (supabase) {
    const { data, error } = await supabase.rpc('hr_remove_holiday_rpc', { p_date: date });
    if (error) return { ok: false, message: error.message };
    await hydrateFromSupabase();
    return (data as { ok: boolean; message: string }) || { ok: true, message: `Removed ${name}.` };
  }
  db.holidays = db.holidays.filter((x) => x.date !== date);
  audit(actor, `Removed holiday ${name} (${date})`);
  saveDb();
  return { ok: true, message: `Removed ${name}.` };
}

export async function verifyLedgerAsync(): Promise<{ ok: boolean; at?: number | string; count?: number; message?: string }> {
  if (supabase) {
    const { data, error } = await supabase.rpc('verify_audit_ledger_rpc');
    if (error) return { ok: false, message: error.message };
    return data as { ok: boolean; at?: number | string; count?: number; message?: string };
  }
  return verifyLedger();
}

export async function upsertDelegation(
  actor: User,
  payload: { delegatorId: number; delegateId: number; startDate: string; endDate: string; note?: string },
): Promise<{ ok: boolean; message: string }> {
  if (supabase) {
    const { data, error } = await supabase.rpc('upsert_delegation_rpc', {
      p_delegator_id: payload.delegatorId,
      p_delegate_id: payload.delegateId,
      p_start: payload.startDate,
      p_end: payload.endDate,
      p_note: payload.note || '',
    });
    if (error) return { ok: false, message: error.message };
    await hydrateFromSupabase();
    return (data as { ok: boolean; message: string }) || { ok: true, message: 'Acting approver saved.' };
  }
  if (payload.delegatorId === payload.delegateId) return { ok: false, message: 'You cannot delegate approvals to yourself.' };
  const delegateUser = userById(payload.delegateId);
  if (!delegateUser || !delegateUser.active || (!delegateUser.isGM && (delegateUser.role === 'EMPLOYEE' || delegateUser.role === 'HR_OFFICER'))) {
    return { ok: false, message: 'Acting delegate must be an active Supervisor, Manager, HR Manager, or GM.' };
  }
  if (payload.endDate < payload.startDate) return { ok: false, message: 'End date must be on or after start date.' };
  db.delegations = db.delegations || [];
  db.delegations.forEach((d) => {
    if (d.delegatorId === payload.delegatorId && d.active && !(payload.endDate < d.startDate || payload.startDate > d.endDate)) {
      d.active = false;
    }
  });
  const id = Math.max(0, ...db.delegations.map((d) => d.id)) + 1;
  db.delegations.push({
    id,
    delegatorId: payload.delegatorId,
    delegateId: payload.delegateId,
    startDate: payload.startDate,
    endDate: payload.endDate,
    note: payload.note || '',
    active: true,
  });
  audit(actor, `Delegated approvals for ${userById(payload.delegatorId)?.name || 'approver'} to ${userById(payload.delegateId)?.name || 'delegate'}`, `delegation:${id}`);
  saveDb();
  return { ok: true, message: 'Acting approver saved.' };
}

export async function revokeDelegation(actor: User, delegationId: number): Promise<{ ok: boolean; message: string }> {
  if (supabase) {
    const { data, error } = await supabase.rpc('revoke_delegation_rpc', { p_delegation_id: delegationId });
    if (error) return { ok: false, message: error.message };
    await hydrateFromSupabase();
    return (data as { ok: boolean; message: string }) || { ok: true, message: 'Delegation revoked.' };
  }
  const d = (db.delegations || []).find((x) => x.id === delegationId);
  if (!d) return { ok: false, message: 'Delegation not found.' };
  d.active = false;
  audit(actor, `Revoked acting approver delegation #${delegationId}`, `delegation:${delegationId}`);
  saveDb();
  return { ok: true, message: 'Delegation revoked.' };
}

export async function saveAppSettings(
  actor: User,
  payload: {
    officeAddr: string;
    signName: string;
    signTitle: string;
    annualNoticeDays: number;
    forcePasswordChangeOnFirstLogin: boolean;
    enforceEligibility: boolean;
  },
): Promise<{ ok: boolean; message: string }> {
  if (supabase) {
    const { data, error } = await supabase.rpc('hr_update_app_settings_rpc', {
      p_office_addr: payload.officeAddr,
      p_sign_name: payload.signName,
      p_sign_title: payload.signTitle,
      p_annual_notice_days: payload.annualNoticeDays,
      p_force_password_change: payload.forcePasswordChangeOnFirstLogin,
      p_enforce_eligibility: payload.enforceEligibility,
    });
    if (error) return { ok: false, message: error.message };
    await hydrateFromSupabase();
    return (data as { ok: boolean; message: string }) || { ok: true, message: 'Organisation settings saved.' };
  }
  const rawNotice = Number(payload.annualNoticeDays);
  db.settings = {
    letter: {
      officeAddr: payload.officeAddr.trim(),
      signName: payload.signName.trim(),
      signTitle: payload.signTitle.trim(),
    },
    policy: {
      annualNoticeDays: Number.isFinite(rawNotice) ? Math.max(0, Math.min(90, Math.floor(rawNotice))) : 14,
      forcePasswordChangeOnFirstLogin: payload.forcePasswordChangeOnFirstLogin,
      enforceEligibility: payload.enforceEligibility,
    },
  };
  audit(actor, 'Updated organisation policy and leave letter settings', 'settings');
  saveDb();
  return { ok: true, message: 'Organisation settings saved.' };
}

export async function rolloverEntitlements(
  actor: User,
  targetYear: number,
  carryoverCap = 0,
): Promise<{ ok: boolean; message: string; profilesCount?: number; rowsUpserted?: number }> {
  if (supabase) {
    const { data, error } = await supabase.rpc('hr_rollover_entitlements_rpc', {
      p_target_year: targetYear,
      p_carryover_cap: carryoverCap,
    });
    if (error) return { ok: false, message: error.message };
    await hydrateFromSupabase();
    return (data as { ok: boolean; message: string; profilesCount?: number; rowsUpserted?: number }) || {
      ok: true,
      message: `Generated ${targetYear} entitlements.`,
    };
  }
  const cap = Math.max(0, Math.min(20, Math.floor(carryoverCap || 0)));
  let profilesCount = 0;
  let rowsUpserted = 0;
  db.users.filter((u) => u.active).forEach((u) => {
    profilesCount++;
    db.types.filter((t) => t.active).forEach((t) => {
      let days = t.name === 'Annual Leave' ? u.annualTier : t.entitlement;
      if (t.name === 'Annual Leave' && cap > 0) {
        const prevEnt = entitlementFor(u.id, 'Annual Leave', targetYear - 1);
        const prevUsed = usedDays(u.id, 'Annual Leave', 'Approved', targetYear - 1);
        days += Math.min(cap, Math.max(0, prevEnt - prevUsed));
      }
      const existing = db.entitlements.find((e) => e.userId === u.id && e.type === t.name && e.year === targetYear);
      if (existing) existing.days = days;
      else db.entitlements.push({ userId: u.id, type: t.name, year: targetYear, days });
      rowsUpserted++;
    });
  });
  audit(actor, `Generated ${targetYear} entitlements for ${profilesCount} active staff (carry-over cap: ${cap}d)`, `rollover:${targetYear}`);
  saveDb();
  return {
    ok: true,
    profilesCount,
    rowsUpserted,
    message: `Generated ${targetYear} entitlements for ${profilesCount} active staff (${rowsUpserted} records).`,
  };
}

export async function flushEmailOutbox(): Promise<{ ok: boolean; message: string; processed?: number }> {
  if (!supabase) {
    return { ok: true, message: 'Offline mode: email delivery requires Supabase.' };
  }
  const { data: sess } = await supabase.auth.getSession();
  const token = sess.session?.access_token;
  if (!token) return { ok: false, message: 'Your session expired. Sign in again.' };
  const { data, error } = await supabase.functions.invoke('send-email', {
    body: {},
    headers: { Authorization: `Bearer ${token}` },
  });
  if (error) {
    return { ok: false, message: error.message || 'Could not process email queue.' };
  }
  await hydrateFromSupabase();
  return (data as { ok: boolean; message: string; processed?: number }) || { ok: true, message: 'Email queue processed.' };
}

// --- offline migrations (only run when Supabase is not configured) ---

function migrateIdentity(d: Db) {
  let changed = false;
  d.users.forEach((u) => {
    if (!u.reg_number) {
      u.reg_number = regForId(u.id);
      changed = true;
    }
    u.reg_number = normalizeReg(u.reg_number);
    if (!u.passwordHash) {
      u.passwordHash = hashPassword(DEFAULT_PASSWORD);
      changed = true;
    }
    if (u.must_change_password === undefined) {
      u.must_change_password = FORCE_PASSWORD_CHANGE_ON_FIRST_LOGIN;
      changed = true;
    }
  });
  if (changed) {
    appendRecord('System', 'Verified staff registration numbers');
    persist(d);
  }
}

function migratePolicy(d: Db) {
  if (!d.users) return;
  const y = new Date().getFullYear();
  let changed = false;
  ['Store', 'Kernel Recovery', 'Facility', 'Workshop'].forEach((dep) => {
    if (!d.departments.includes(dep)) {
      d.departments.push(dep);
      changed = true;
    }
  });
  const want: Record<string, number> = { 'Annual Leave': 20, 'Sick Leave': 15, 'Casual Leave': 5, 'Exam Leave': 10, 'Maternity Leave': 60 };
  Object.entries(want).forEach(([name, ent]) => {
    const t = d.types.find((x) => x.name === name);
    if (!t) {
      d.types.push({
        id: d.types.reduce((m, x) => Math.max(m, x.id), 0) + 1,
        name,
        color: '#0b4d36',
        entitlement: ent,
        docRequired: name !== 'Annual Leave' && name !== 'Casual Leave',
        eligibleGenders: name === 'Maternity Leave' ? ['Female'] : ['Female', 'Male', ''],
        active: true,
      });
      changed = true;
    } else if (!t.eligibleGenders) {
      t.eligibleGenders = name === 'Maternity Leave' ? ['Female'] : ['Female', 'Male', ''];
      changed = true;
    }
  });
  d.users.forEach((u) => {
    d.types.filter((t) => t.active).forEach((t) => {
      const targetDays = t.name === 'Annual Leave' ? (u.annualTier || 10) : t.entitlement;
      const e = d.entitlements.find((x) => x.userId === u.id && x.type === t.name && x.year === y);
      if (!e) {
        d.entitlements.push({ userId: u.id, type: t.name, year: y, days: targetDays });
        changed = true;
      }
    });
  });
  if (changed) persist(d);
}

function migrateChain(d: Db) {
  if (!d.users) return;
  let changed = false;
  if (!d.pushSubs) {
    d.pushSubs = [];
    changed = true;
  }
  d.users.forEach((u) => {
    if (u.staffId === undefined) {
      u.staffId = 'EMP-' + String(u.id).padStart(4, '0');
      changed = true;
    }
    if (u.photo === undefined) {
      u.photo = null;
      changed = true;
    }
    if (!u.prefs) {
      u.prefs = { sound: true };
      changed = true;
    }
  });
  d.leaves.forEach((l) => {
    if (!l.chain || !l.chain.length) {
      const e = userByIdIn(d, l.userId);
      const b = buildChainFor(e || { role: 'EMPLOYEE', supervisorId: null, id: l.userId, dept: workDeptIn(d, l.userId) });
      l.chain = b.chain;
      l.stage = b.stage;
      l.trail = (l.trail || []).concat(b.trail);
      changed = true;
    }
    if (l.stage == null) {
      l.stage = 0;
      changed = true;
    }
    if (!l.trail) {
      l.trail = [];
      changed = true;
    }
    if (l.status === 'Approved' && l.stage < l.chain.length) {
      l.stage = l.chain.length;
      changed = true;
    }
  });
  if (changed) persist(d);
}

function chainPayload(e: { at: string; actor: string; action: string; ref?: string }) {
  return [e.at, e.actor, e.action, e.ref || ''].join('|');
}

function migrateLedger(d: Db) {
  if (!d.audit) return;
  let prev = 'GENESIS';
  let changed = false;
  d.audit.slice().reverse().forEach((e) => {
    const h = ledgerHash(prev, chainPayload(e));
    if (e.prev !== prev || e.hash !== h) {
      e.prev = prev;
      e.hash = h;
      changed = true;
    }
    prev = e.hash as string;
  });
  d._ledgerHead = prev;
  if (changed) persist(d);
}

// --- lookups ---

export function userById(id: number | string | null | undefined): User | undefined {
  return userByIdIn(db, id);
}
function userByIdIn(d: Db, id: number | string | null | undefined): User | undefined {
  return d.users.find((u) => u.id === +(id as number));
}

export function userByReg(reg: string): User | undefined {
  const key = normalizeReg(reg);
  return db.users.find((u) => (u.reg_number || '').toUpperCase() === key && u.active);
}

export function typeByName(n: string) {
  return db.types.find((t) => t.name === n);
}

export function workDept(uid: number | string): string {
  return workDeptIn(db, uid);
}
function workDeptIn(d: Db, uid: number | string): string {
  return userByIdIn(d, uid)?.dept as string;
}

export function deptSchedule(dept?: string): 'mon-fri' | 'mon-sat' {
  if (!dept) return 'mon-fri';
  const map = db.deptSchedules;
  if (map && map[dept]) return map[dept];
  return dept === 'Security' ? 'mon-sat' : 'mon-fri';
}

export function isHoliday(s: string): boolean {
  return db.holidays.some((h) => h.date === s);
}

export function isWorkday(s: string, dept?: string): boolean {
  const d = new Date(s + 'T00:00');
  const day = d.getDay();
  if (day === 0) return false;
  if (deptSchedule(dept) !== 'mon-sat' && day === 6) return false;
  return !isHoliday(s);
}

export function workingDays(start: string, end: string, dept?: string): number {
  let c = 0;
  const d = new Date(start + 'T00:00');
  const e = new Date(end + 'T00:00');
  while (d <= e) {
    const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    if (isWorkday(k, dept)) c++;
    d.setDate(d.getDate() + 1);
  }
  return c;
}

export function nextWorkday(s: string, dept?: string): string {
  const d = new Date(s + 'T00:00');
  for (let i = 0; i < 366; i++) {
    d.setDate(d.getDate() + 1);
    const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    if (isWorkday(k, dept)) return k;
  }
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function leaveEnd(startISO: string, days: number, dept?: string): string {
  const d = new Date(startISO + 'T00:00');
  let n = 0;
  for (let i = 0; i < 732 && n < days; i++) {
    const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    if (isWorkday(k, dept)) {
      n++;
      if (n === days) return k;
    }
    d.setDate(d.getDate() + 1);
  }
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// --- balances (year-scoped) ---

export function entitlementFor(uid: number | string, type: string, year = new Date().getFullYear()): number {
  const e = db.entitlements.find((x) => x.userId === +uid && x.type === type && x.year === year);
  if (e) return e.days;
  if (type === 'Annual Leave') return userById(uid)?.annualTier ?? 10;
  return typeByName(type)?.entitlement || 0;
}

export function usedDays(uid: number | string, type: string, status: LeaveStatus, year = new Date().getFullYear()): number {
  const yStr = String(year);
  return db.leaves
    .filter((l) => l.userId === +uid && l.type === type && l.status === status && (l.start || '').slice(0, 4) === yStr)
    .reduce((a, l) => a + workingDays(l.start, l.end, workDept(l.userId)), 0);
}

export function balance(uid: number | string, type: string, year = new Date().getFullYear()) {
  const ent = entitlementFor(uid, type, year);
  const used = usedDays(uid, type, 'Approved', year);
  const pend = usedDays(uid, type, 'Pending', year);
  const r = computeBalance(ent, used, pend);
  return { ent: r.entitlement, used: r.approvedUsed, pend: r.pending, remaining: r.remaining, available: r.remaining };
}

export function overlaps(uid: number | string, start: string, end: string, excludeId?: number): boolean {
  return db.leaves.some(
    (l) => l.userId === +uid && l.id !== excludeId && ['Pending', 'Approved'].includes(l.status) && !(end < l.start || start > l.end),
  );
}

// --- scopes ---

export function scopeFor(actor: User | null): number[] {
  if (!actor) return [];
  if (actor.isGM || actor.role === 'HR_MANAGER' || actor.role === 'HR_OFFICER') return db.users.map((u) => u.id);
  if (actor.role === 'MANAGER') return db.users.filter((u) => u.dept === actor.dept || u.id === actor.id).map((u) => u.id);
  if (actor.role === 'SUPERVISOR') return db.users.filter((u) => u.supervisorId === actor.id || u.id === actor.id).map((u) => u.id);
  return [actor.id];
}

export function calendarVisibleLeaves(actor: User | null): Leave[] {
  if (!actor) return [];
  if (actor.isGM || actor.role === 'HR_MANAGER' || actor.role === 'HR_OFFICER') return db.leaves;
  if (actor.role === 'MANAGER') {
    return db.leaves.filter((l) => userById(l.userId)?.dept === actor.dept || l.userId === actor.id);
  }
  if (actor.role === 'SUPERVISOR') {
    const ids = scopeFor(actor);
    return db.leaves.filter((l) => ids.includes(l.userId) || (l.status === 'Approved' && userById(l.userId)?.dept === actor.dept));
  }
  // Employee: own leaves + approved leaves in own department
  return db.leaves.filter((l) => l.userId === actor.id || (l.status === 'Approved' && userById(l.userId)?.dept === actor.dept));
}

export function visibleLeaves(actor: User | null): Leave[] {
  if (!actor) return [];
  if (actor.isGM || actor.role === 'HR_MANAGER' || actor.role === 'HR_OFFICER') return db.leaves;
  const ids = new Set(scopeFor(actor));
  return db.leaves.filter((l) => ids.has(l.userId));
}

export function visibleUserIdsFor(actor: User | null): number[] {
  return scopeFor(actor);
}

export function visibleLeavesFor(actor: User | null): Leave[] {
  return visibleLeaves(actor);
}

export function onLeaveToday(actor?: User | null): Leave[] {
  const t = todayISO();
  const pool = actor ? calendarVisibleLeaves(actor) : db.leaves;
  return pool.filter((l) => l.status === 'Approved' && l.start <= t && l.end >= t);
}

export function approvedOn(s: string, actor?: User | null): Leave[] {
  const pool = actor ? calendarVisibleLeaves(actor) : db.leaves;
  return pool.filter((l) => l.status === 'Approved' && l.start <= s && l.end >= s);
}

// --- chain engine ---

export function chainForRole(role: User['role']): string[] {
  return [...(APPROVAL_CHAIN[role] ?? APPROVAL_CHAIN.EMPLOYEE)];
}

export function activeDelegationFor(delegatorId: number, onDate = todayISO()): ApproverDelegation | undefined {
  return (db.delegations || []).find(
    (d) => d.active && d.delegatorId === delegatorId && d.startDate <= onDate && d.endDate >= onDate,
  );
}

export function isActiveDelegate(userId: number, onDate = todayISO()): boolean {
  const u = userById(userId);
  if (!u || !u.active || (!u.isGM && (u.role === 'HR_OFFICER' || u.role === 'EMPLOYEE'))) return false;
  return (db.delegations || []).some(
    (d) => d.active && d.delegateId === userId && d.startDate <= onDate && d.endDate >= onDate,
  );
}

export function resolveStep(applicant: User | undefined, step: string): User | null {
  if (!applicant || !step) return null;
  let primary: User | null = null;
  if (step === 'SUPERVISOR') {
    const s = applicant.supervisorId != null ? userById(applicant.supervisorId) : undefined;
    primary = s && s.active && s.id !== applicant.id ? s : null;
  } else if (step === 'MANAGER') {
    primary = db.users.find((x) => x.active && x.role === 'MANAGER' && !x.isGM && x.dept === applicant.dept && x.id !== applicant.id) || null;
  } else if (step === 'HR_MANAGER') {
    primary = db.users.find((x) => x.active && x.role === 'HR_MANAGER' && x.id !== applicant.id) || null;
  } else if (step === 'GM') {
    primary = db.users.find((x) => x.active && x.isGM && x.id !== applicant.id) || null;
  }
  if (!primary) return null;
  const del = activeDelegationFor(primary.id);
  if (del) {
    const acting = userById(del.delegateId);
    if (acting && acting.active && (acting.isGM || (acting.role !== 'HR_OFFICER' && acting.role !== 'EMPLOYEE')) && acting.id !== applicant.id) {
      return acting;
    }
  }
  return primary;
}

export function buildChainFor(applicant: { role: User['role']; supervisorId: number | null; id: number; dept?: string }) {
  const chain = chainForRole(applicant.role);
  const trail: Leave['trail'] = [];
  let stage = 0;
  while (stage < chain.length) {
    const full = userByIdIn(db, applicant.id) ?? ({ ...applicant, dept: applicant.dept ?? '' } as User);
    const u = resolveStep(full, chain[stage]);
    if (u && u.id !== applicant.id) break;
    trail.push({ step: chain[stage], userId: null, name: '(vacant)', title: '', action: 'Skipped', at: todayISO(), comment: 'No valid approver; skipped' });
    stage++;
  }
  return { chain, stage: Math.min(stage, chain.length), trail };
}

export function ensureChain(l: Leave): Leave {
  const emp = userById(l.userId);
  if (!l.chain || !l.chain.length) {
    l.chain = chainForRole(emp ? emp.role : 'EMPLOYEE');
    l.stage = 0;
  }
  if (l.stage == null || l.stage < 0) l.stage = 0;
  if (!l.trail) l.trail = [];
  return l;
}

export function currentStageIndex(l: Leave): number {
  ensureChain(l);
  if (l.status !== 'Pending') return l.stage;
  const emp = userById(l.userId);
  for (let i = l.stage; i < l.chain.length; i++) {
    const u = resolveStep(emp, l.chain[i]);
    if (u && u.id !== l.userId) return i;
  }
  return l.stage;
}

export function stageApprover(l: Leave): User | null {
  ensureChain(l);
  if (l.status !== 'Pending') return null;
  const emp = userById(l.userId);
  for (let i = l.stage; i < l.chain.length; i++) {
    const u = resolveStep(emp, l.chain[i]);
    if (u && u.id !== l.userId) return u;
  }
  return null;
}

// Strict stage scoping: HR Manager and GM see only requests at their own stage in Approvals.
// Override decisions (isOverride=true) remain available inside DetailDialog / AllApps.
export function canDecide(leave: Leave, actor: User | null, isOverride = false): boolean {
  const emp = userById(leave.userId);
  if (!emp || !actor || !leave) return false;
  if (leave.status !== 'Pending') return false;
  if (emp.id === actor.id) return false;
  if (actor.role === 'HR_OFFICER') return false;
  if (isOverride && (actor.role === 'HR_MANAGER' || actor.isGM)) return true;
  const ap = stageApprover(leave);
  return !!(ap && ap.id === actor.id);
}

// --- records (local fallback helpers) ---

export function notify(
  uid: number, title: string, body: string,
  link: { view: string; leaveId?: number } | null,
  actor: { id: number; name: string; title: string } | null,
) {
  const nextId = Math.max(0, ...db.notifications.map((n) => Math.floor(Number(n.id) || 0))) + 1;
  db.notifications.push({ id: nextId, userId: uid, title, body, at: todayISO(), read: false, link, actor });
}

export function appendRecord(actorName: string, action: string, ref = '', dept = '', actorId: number | null = null) {
  db.audit = db.audit || [];
  const prev = db._ledgerHead || (db.audit.length ? (db.audit[0].hash as string) || 'GENESIS' : 'GENESIS');
  const nextId = Math.max(0, ...db.audit.map((a) => Math.floor(Number(a.id) || 0))) + 1;
  const entry: AuditEntry = { id: nextId, at: todayISO(), actorId, actor: actorName || 'System', action, ref, dept, prev };
  try {
    entry.hash = ledgerHash(prev, [entry.at, entry.actor, entry.action, entry.ref || ''].join('|'));
  } catch {
    entry.hash = String(prev + action);
  }
  db.audit.unshift(entry);
  db._ledgerHead = entry.hash;
  return entry;
}

export function audit(actor: User | string | null | undefined, action: string, ref = '', dept = '') {
  const name = typeof actor === 'string' ? actor : actor?.name || 'System';
  const id = typeof actor === 'string' ? null : actor?.id ?? null;
  const d = dept || (typeof actor === 'string' ? '' : actor?.dept || '');
  try {
    appendRecord(name, action, ref, d, id);
  } catch {
    db.audit.unshift({ id: Date.now(), at: todayISO(), actorId: id, actor: name, action, ref, dept: d });
  }
}

export function csvAudit() {
  const rows = (db.audit || []).map((a) => [a.at, a.actor, a.action, a.ref || '', a.hash || ''] as string[]);
  const lines = [['Date', 'Actor', 'Action', 'Ref', 'Hash'].join(',')].concat(
    rows.map((r) => r.map((v) => '"' + String(v ?? '').replace(/"/g, '""') + '"').join(',')),
  );
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/csv' }));
  a.download = 'leave-activity-record.csv';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

export function verifyLedger(): { ok: boolean; at?: number | string; count?: number } {
  let prev = 'GENESIS';
  const rev = (db.audit || []).slice().reverse();
  for (const e of rev) {
    const expectPrev = e.prev || 'GENESIS';
    if (expectPrev !== prev) return { ok: false, at: e.id };
    let h = '';
    try {
      h = ledgerHash(expectPrev, [e.at, e.actor, e.action, e.ref || ''].join('|'));
    } catch {
      return { ok: false, at: e.id };
    }
    if (e.hash && h && e.hash !== h) return { ok: false, at: e.id };
    prev = e.hash || prev;
  }
  return { ok: true, count: rev.length };
}
