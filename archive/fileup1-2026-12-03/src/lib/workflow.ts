// Port of js/workflow.js — approval chain engine, eligibility gate, decisions.
// Pure logic: DB and actor are explicit arguments. UI side-effects (dialogs,
// navigation, toasts) live in the React layer; decideLeave() mutates the passed
// db and returns a result the UI renders.
import { APPROVAL_CHAIN } from './config';
import { statusLabel, stepLabel } from './icons';
import { audit, email, notify } from './notifications';
import { eligibility } from './policy';
import { todayISO } from './dates';
import type { DB, Leave, User } from './types';
import { balance, overlaps, usedDays } from './store';
import { period, typeKeyOf, userById, workingDays, workDept } from './utils';

export function chainForRole(role: string): string[] {
  if (APPROVAL_CHAIN[role as keyof typeof APPROVAL_CHAIN]) return APPROVAL_CHAIN[role as keyof typeof APPROVAL_CHAIN].slice();
  return ['SUPERVISOR', 'MANAGER', 'HR_MANAGER'];
}

export function resolveStep(db: DB, applicant: User | undefined, step: string): User | null {
  if (!applicant || !step) return null;
  if (step === 'SUPERVISOR') {
    const s = applicant.supervisorId != null ? userById(db, applicant.supervisorId) : undefined;
    return s && s.id !== applicant.id ? s : null;
  }
  if (step === 'MANAGER') {
    return (
      db.users.find(
        (x) => x.active && x.role === 'MANAGER' && !x.isGM && x.dept === applicant.dept && x.id !== applicant.id,
      ) || null
    );
  }
  if (step === 'HR_MANAGER') {
    return db.users.find((x) => x.active && x.role === 'HR_MANAGER') || null;
  }
  if (step === 'GM') {
    return db.users.find((x) => x.active && x.isGM) || null;
  }
  return null;
}

export function ensureChain(db: DB, l: Leave): Leave {
  const emp = userById(db, l.userId);
  if (!l.chain || !l.chain.length) {
    l.chain = chainForRole(emp ? emp.role : 'EMPLOYEE');
    l.stage = 0;
  }
  if (l.stage == null || l.stage < 0) l.stage = 0;
  if (!l.trail) l.trail = [];
  return l;
}

export function stageApprover(db: DB, l: Leave): User | null {
  ensureChain(db, l);
  if (l.status !== 'Pending') return null;
  for (let i = l.stage; i < (l.chain || []).length; i++) {
    const u = resolveStep(db, userById(db, l.userId), (l.chain || [])[i]);
    if (u && u.id !== l.userId) return u;
  }
  return null;
}

export function awaitingLabel(db: DB, l: Leave): string {
  ensureChain(db, l);
  if (l.status !== 'Pending') return statusLabel(l.status);
  const step = (l.chain || [])[Math.min(l.stage, (l.chain || []).length - 1)];
  return 'Awaiting ' + stepLabel(step);
}

export function buildChain(db: DB, applicant: User): { chain: string[]; stage: number; trail: Leave['trail'] } {
  const chain = chainForRole(applicant.role);
  const trail: Leave['trail'] = [];
  let stage = 0;
  while (stage < chain.length) {
    const u = resolveStep(db, applicant, chain[stage]);
    if (u && u.id !== applicant.id) break;
    trail.push({
      step: chain[stage],
      userId: u ? u.id : null,
      name: u ? u.name : '(vacant)',
      title: u ? u.title : '',
      action: 'Skipped',
      at: todayISO(),
      comment: 'No valid approver; skipped',
    });
    stage++;
  }
  return { chain, stage: Math.min(stage, chain.length), trail };
}

export function approverFor(db: DB, u: User | null | undefined): User | null {
  if (!u) return null;
  return stageApprover(db, {
    userId: u.id,
    chain: chainForRole(u.role),
    stage: 0,
    trail: [],
  } as unknown as Leave);
}

export function canDecide(db: DB, leave: Leave, actor: User | null | undefined, isOverride = false): boolean {
  const emp = userById(db, leave.userId);
  if (!emp || !actor || !leave) return false;
  if (leave.status !== 'Pending') return false;
  if (emp.id === actor.id && !isOverride) return false;
  if (actor.role === 'HR_OFFICER') return false;
  if (actor.role === 'HR_MANAGER' || actor.isGM) return true;
  const ap = stageApprover(db, leave);
  return !!(ap && ap.id === actor.id);
}

export function validateLeave(
  db: DB,
  uid: number,
  type: string,
  start: string,
  end: string,
  excludeId?: number | null,
): string | null {
  if (end < start) return 'End date must be on or after start date.';
  const wd = workingDays(db, start, end, workDept(db, uid));
  if (wd <= 0) return 'This period has no working days (off-days/holidays only).';
  if (overlaps(db, uid, start, end, excludeId)) return 'These dates overlap an existing pending or approved request.';
  const typeKey = typeKeyOf(type);
  const annualTaken = usedDays(db, uid, 'Annual Leave', 'Approved');
  const elig = eligibility(userById(db, uid) || null, typeKey, annualTaken);
  if (!elig.ok) return elig.reason || 'Not eligible for ' + type + '.';
  const b = balance(db, uid, type);
  const excluded = excludeId ? db.leaves.find((l) => l.id === excludeId) : undefined;
  const extra = excludeId ? workingDays(db, excluded?.start || start, excluded?.end || end, workDept(db, uid)) : 0;
  if (wd > b.available + (excluded?.status === 'Pending' ? extra : 0))
    return 'Not enough balance. Available: ' + b.available + ' day(s), requested: ' + wd + '.';
  return null;
}

export interface DecideResult {
  ok: boolean;
  message: string;
}

/**
 * Decide a leave request. Mutates db (trail, status, notifications, email log,
 * audit record) and returns a UI message. The caller persists (save) and
 * re-renders. Returns {ok:false} with an inline error when the decision is
 * invalid, mirroring the legacy inline dialog error for missing comments.
 */
export function decideLeave(
  db: DB,
  actor: User,
  id: number,
  action: 'Approved' | 'Rejected',
  comment: string,
  isOverride = false,
): DecideResult {
  const l = db.leaves.find((x) => x.id === id);
  if (!l) return { ok: false, message: 'Request not found.' };
  ensureChain(db, l);
  if (action === 'Rejected' && !comment.trim())
    return { ok: false, message: 'A comment is required to reject.' };
  if (!canDecide(db, l, actor, isOverride)) return { ok: false, message: 'You cannot decide this request.' };
  if (l.userId === actor.id) return { ok: false, message: 'You cannot decide your own leave.' };
  const emp = userById(db, l.userId);
  if (!emp) return { ok: false, message: 'Employee not found.' };
  const me = actor;
  const step = (l.chain || [])[Math.min(l.stage, (l.chain || []).length - 1)];
  const stepName = stepLabel(step);
  const record = (act: string) => {
    l.trail.push({ step, userId: me.id, name: me.name, title: me.title, action: act, at: todayISO(), comment: comment || '' });
  };
  if (action === 'Rejected') {
    record('Rejected');
    l.status = 'Rejected';
    l.comment = comment;
    l.decidedBy = me.id;
    l.decidedAt = todayISO();
    notify(db, emp.id, 'Rejected by ' + me.name + ' (' + me.title + ')', `${l.type} ${period(l)} was rejected.${comment ? ' Comment: ' + comment : ''}`, { view: 'myapps', leaveId: l.id }, { id: me.id, name: me.name, title: me.title });
    email(db, emp.email, `Your ${l.type} was Rejected`, `Hello ${emp.name}, your ${l.type} (${period(l)}) was Rejected.${comment ? ' Comment: ' + comment : ''} — JB Farms Limited`);
    audit(db, me, `${isOverride ? 'HR override: ' : ''}Rejected leave #${id} for ${emp.name} (${l.type} ${period(l)})`);
    return { ok: true, message: `Request rejected — ${emp.name}` };
  }
  const approverNow = stageApprover(db, l);
  const actingOutOfStage = isOverride || ((me.role === 'HR_MANAGER' || me.isGM) && (!approverNow || approverNow.id !== me.id));
  if (actingOutOfStage) {
    record('Approved');
    l.status = 'Approved';
    l.stage = (l.chain || []).length;
    l.comment = comment;
    l.decidedBy = me.id;
    l.decidedAt = todayISO();
    const names = l.trail.filter((t) => t.action === 'Approved').map((t) => t.name + ' (' + stepLabel(t.step) + ')').join(', ');
    notify(db, emp.id, 'Fully approved', `${me.name} (${me.title}) gave final approval. Approved by: ${names || whoLabel(me)}.`, { view: 'myapps', leaveId: l.id }, { id: me.id, name: me.name, title: me.title });
    email(db, emp.email, `Your ${l.type} was Approved`, `Hello ${emp.name}, your ${l.type} (${period(l)}) was Approved. — JB Farms Limited`);
    audit(db, me, `HR override: Approved leave #${id} for ${emp.name} (${l.type} ${period(l)})`);
    return { ok: true, message: `Request approved — ${emp.name}` };
  }
  record('Approved');
  l.comment = comment;
  l.decidedBy = me.id;
  l.decidedAt = todayISO();
  l.stage++;
  if (l.stage >= (l.chain || []).length) {
    l.status = 'Approved';
    const names = l.trail.filter((t) => t.action === 'Approved').map((t) => t.name + ' (' + stepLabel(t.step) + ')').join(', ');
    notify(db, emp.id, 'Fully approved', `${me.name} (${me.title}) gave final approval. Approved by: ${names}.`, { view: 'myapps', leaveId: l.id }, { id: me.id, name: me.name, title: me.title });
    email(db, emp.email, `Your ${l.type} was Approved`, `Hello ${emp.name}, your ${l.type} (${period(l)}) was Approved. — JB Farms Limited`);
    db.users.filter((u) => u.active && u.role === 'HR_OFFICER').forEach((o) =>
      notify(db, o.id, 'Ready to record/file', `${emp.name} ${l.type} fully approved. Ready to record and file.`, { view: 'allapps', leaveId: l.id }, { id: me.id, name: me.name, title: me.title }),
    );
    audit(db, me, `Approved leave #${id} for ${emp.name} (${l.type} ${period(l)}) — final`);
  } else {
    const next = stageApprover(db, l);
    notify(db, emp.id, stepName + ' approved your leave', `${me.name} (${me.title}) approved your ${l.type} ${period(l)}. Next: ${next ? whoLabel(next) : 'HR'}.`, { view: 'myapps', leaveId: l.id }, { id: me.id, name: me.name, title: me.title });
    if (next) {
      notify(db, next.id, 'New leave request', `${emp.name} applied for ${l.type} ${period(l)}. ${me.name} (${me.title}) approved. Awaiting your approval.`, { view: 'approvals', leaveId: l.id }, { id: emp.id, name: emp.name, title: emp.title });
      email(db, next.email, 'Leave needs your approval', `${emp.name} applied for ${l.type} (${period(l)}). ${me.name} approved. Please review in JB Farms Leave Management.`);
    }
    audit(db, me, `Approved leave #${id} for ${emp.name} at ${stepName} stage (${l.type} ${period(l)})`);
  }
  return { ok: true, message: `Request approved — ${emp.name}` };
}

function whoLabel(u: Pick<User, 'name' | 'title'> | undefined): string {
  return u ? u.name + ' (' + (u.title || '') + ')' : '';
}
