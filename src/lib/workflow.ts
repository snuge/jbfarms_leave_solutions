import type { Leave, User } from '../types';
import { typeKeyForName } from './config';
import { annualNotice, period, stepLabel, todayISO, whoLabel } from './core';
import {
  audit, balance, buildChainFor, canDecide, email, ensureChain, getDb, notify,
  overlaps, saveDb, stageApprover, usedDays, userById, workingDays,
} from './db';
import { eligibility } from './policy';

export function awaitingLabel(l: Leave): string {
  ensureChain(l);
  if (l.status !== 'Pending') return l.status;
  const step = l.chain[Math.min(l.stage, l.chain.length - 1)];
  return 'Awaiting ' + stepLabel(step);
}

export function approverFor(u: User | null): User | null {
  if (!u) return null;
  return stageApprover({ userId: u.id, chain: chainForRoleOf(u.role), stage: 0, trail: [], status: 'Pending' } as unknown as Leave);
}

function chainForRoleOf(role: User['role']): string[] {
  const map: Record<string, string[]> = {
    EMPLOYEE: ['SUPERVISOR', 'MANAGER', 'HR_MANAGER'],
    SUPERVISOR: ['MANAGER', 'HR_MANAGER'],
    MANAGER: ['HR_MANAGER'],
    HR_OFFICER: ['HR_MANAGER'],
    HR_MANAGER: ['GM'],
  };
  return [...(map[role] ?? ['SUPERVISOR', 'MANAGER', 'HR_MANAGER'])];
}

export function validateLeave(uid: number, type: string, start: string, end: string, excludeId?: number): string | null {
  if (end < start) return 'End date must be on or after start date.';
  const dept = userById(uid)?.dept;
  const wd = workingDays(start, end, dept);
  if (wd <= 0) return 'This period has no working days (off-days/holidays only).';
  if (overlaps(uid, start, end, excludeId)) return 'These dates overlap an existing pending or approved request.';
  const typeKey = typeKeyForName(type);
  const annualTaken = usedDays(uid, 'Annual Leave', 'Approved');
  const elig = eligibility(userById(uid) ?? null, typeKey, annualTaken);
  if (!elig.ok) return elig.reason || `Not eligible for ${type}.`;
  const b = balance(uid, type);
  const db = getDb();
  const extra = excludeId ? workingDays(db.leaves.find((l) => l.id === excludeId)?.start || start, db.leaves.find((l) => l.id === excludeId)?.end || end, dept) : 0;
  if (wd > b.available + (db.leaves.find((l) => l.id === excludeId)?.status === 'Pending' ? extra : 0)) {
    return `Not enough balance. Available: ${b.available} day(s), requested: ${wd}.`;
  }
  return null;
}

export interface SubmitInput {
  userId: number;
  type: string;
  start: string;
  end: string;
  reason: string;
  doc?: string;
  docData?: string;
}

export function submitLeave(input: SubmitInput): { ok: boolean; message: string; id?: number } {
  const err = validateLeave(input.userId, input.type, input.start, input.end, undefined);
  if (err) return { ok: false, message: err };
  const db = getDb();
  const applicant = userById(input.userId);
  const bc = buildChainFor(applicant ?? { role: 'EMPLOYEE', supervisorId: null, id: input.userId });
  const id = Math.max(0, ...db.leaves.map((l) => l.id)) + 1;
  const leave: Leave = {
    id, userId: input.userId, type: input.type, start: input.start, end: input.end,
    reason: input.reason || '—', submit: todayISO(), status: 'Pending', comment: '',
    decidedBy: null, decidedAt: null, doc: input.doc || '', docData: input.docData || '',
    createdAt: todayISO(), chain: bc.chain, stage: bc.stage, trail: bc.trail,
  };
  db.leaves.push(leave);
  const ap = stageApprover(leave);
  if (ap && applicant) {
    notify(ap.id, 'New leave request', `${applicant.name} applied for ${input.type} ${period(leave)}. Awaiting your approval.`, { view: 'approvals', leaveId: id }, { id: applicant.id, name: applicant.name, title: applicant.title });
    email(ap.email, 'New leave request to review', `${applicant.name} applied for ${input.type} (${period(leave)}). Please review in JB Farms Leave Management.`);
  }
  audit(applicant, `Submitted leave #${id} (${input.type})${input.doc ? ' with document ' + input.doc : ''}`);
  saveDb();
  return { ok: true, message: 'Application submitted as Pending. Your approver has been notified.', id };
}

export function decideLeave(
  id: number, action: 'Approved' | 'Rejected', comment: string, actor: User, isOverride = false,
): { ok: boolean; message: string } {
  const db = getDb();
  const l = db.leaves.find((x) => x.id === id);
  if (!l) return { ok: false, message: 'Request not found.' };
  ensureChain(l);
  if (action === 'Rejected' && !comment.trim()) return { ok: false, message: 'A comment is required to reject.' };
  if (!canDecide(l, actor, isOverride)) return { ok: false, message: 'You cannot decide this request.' };
  if (l.userId === actor.id) return { ok: false, message: 'You cannot decide your own leave.' };
  const emp = userById(l.userId);
  if (!emp) return { ok: false, message: 'Employee not found.' };
  const step = l.chain[Math.min(l.stage, l.chain.length - 1)];
  const stepName = stepLabel(step);
  const record = (act: string) => {
    l.trail.push({ step, userId: actor.id, name: actor.name, title: actor.title, action: act, at: todayISO(), comment: comment || '' });
  };
  if (action === 'Rejected') {
    record('Rejected');
    l.status = 'Rejected';
    l.comment = comment;
    l.decidedBy = actor.id;
    l.decidedAt = todayISO();
    notify(emp.id, 'Rejected by ' + actor.name + ' (' + actor.title + ')', `${l.type} ${period(l)} was rejected.${comment ? ' Comment: ' + comment : ''}`, { view: 'myapps', leaveId: id }, { id: actor.id, name: actor.name, title: actor.title });
    audit(actor, `${isOverride ? 'HR override: ' : ''}Rejected leave #${id} for ${emp.name} (${l.type} ${period(l)})`);
    saveDb();
    return { ok: true, message: `Request rejected — ${emp.name}` };
  }
  const approverNow = stageApprover(l);
  const actingOutOfStage = isOverride || ((actor.role === 'HR_MANAGER' || actor.isGM) && (!approverNow || approverNow.id !== actor.id));
  if (actingOutOfStage) {
    record('Approved');
    l.status = 'Approved';
    l.stage = l.chain.length;
    l.comment = comment;
    l.decidedBy = actor.id;
    l.decidedAt = todayISO();
    const names = l.trail.filter((t) => t.action === 'Approved').map((t) => t.name + ' (' + stepLabel(t.step) + ')').join(', ');
    notify(emp.id, 'Fully approved', `${actor.name} (${actor.title}) gave final approval. Approved by: ${names || whoLabel(actor)}.`, { view: 'myapps', leaveId: id }, { id: actor.id, name: actor.name, title: actor.title });
    audit(actor, `HR override: Approved leave #${id} for ${emp.name} (${l.type} ${period(l)})`);
    saveDb();
    return { ok: true, message: `Request approved — ${emp.name}` };
  }
  record('Approved');
  l.comment = comment;
  l.decidedBy = actor.id;
  l.decidedAt = todayISO();
  l.stage++;
  if (l.stage >= l.chain.length) {
    l.status = 'Approved';
    const names = l.trail.filter((t) => t.action === 'Approved').map((t) => t.name + ' (' + stepLabel(t.step) + ')').join(', ');
    notify(emp.id, 'Fully approved', `${actor.name} (${actor.title}) gave final approval. Approved by: ${names}.`, { view: 'myapps', leaveId: id }, { id: actor.id, name: actor.name, title: actor.title });
    db.users.filter((u) => u.active && u.role === 'HR_OFFICER').forEach((o) =>
      notify(o.id, 'Ready to record/file', `${emp.name} ${l.type} fully approved. Ready to record and file.`, { view: 'allapps', leaveId: id }, { id: actor.id, name: actor.name, title: actor.title }),
    );
    audit(actor, `Approved leave #${id} for ${emp.name} (${l.type} ${period(l)}) — final`);
  } else {
    const next = stageApprover(l);
    notify(emp.id, stepName + ' approved your leave', `${actor.name} (${actor.title}) approved your ${l.type} ${period(l)}. Next: ${next ? whoLabel(next) : 'HR'}.`, { view: 'myapps', leaveId: id }, { id: actor.id, name: actor.name, title: actor.title });
    if (next) {
      notify(next.id, 'New leave request', `${emp.name} applied for ${l.type} ${period(l)}. ${actor.name} (${actor.title}) approved. Awaiting your approval.`, { view: 'approvals', leaveId: id }, { id: emp.id, name: emp.name, title: emp.title });
    }
    audit(actor, `Approved leave #${id} for ${emp.name} at ${stepName} stage (${l.type} ${period(l)})`);
  }
  saveDb();
  return { ok: true, message: `Request approved — ${emp.name}` };
}

export function cancelLeave(id: number, actor: User): { ok: boolean; message: string } {
  const db = getDb();
  const l = db.leaves.find((x) => x.id === id);
  if (!l || !['Pending', 'Approved'].includes(l.status)) return { ok: false, message: 'Only pending or approved requests can be cancelled.' };
  const was = l.status;
  l.status = 'Cancelled';
  audit(actor, `Cancelled leave #${id} (${was} → Cancelled)`);
  const ap = stageApprover(l);
  const emp = userById(l.userId);
  if (ap && emp) notify(ap.id, 'Leave cancelled', `${emp.name} cancelled ${l.type} ${period(l)}.`, { view: 'approvals', leaveId: id }, { id: emp.id, name: emp.name, title: emp.title });
  saveDb();
  return { ok: true, message: 'Leave cancelled. Balance is derived from records, so it is restored automatically.' };
}

export function editLeave(id: number, v: { userId: number; type: string; start: string; end: string; reason: string }, actor: User): { ok: boolean; message: string } {
  const err = validateLeave(v.userId, v.type, v.start, v.end, id);
  if (err) return { ok: false, message: err };
  const db = getDb();
  const l = db.leaves.find((x) => x.id === id);
  if (!l) return { ok: false, message: 'Request not found.' };
  Object.assign(l, v);
  audit(actor, `Edited leave #${id}`);
  saveDb();
  return { ok: true, message: 'Request updated' };
}

export { annualNotice };
