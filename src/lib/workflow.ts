import type { Leave, User } from '../types';
import { typeKeyForName } from './config';
import { annualNotice, period, stepLabel, todayISO, whoLabel } from './core';
import {
  audit, balance, buildChainFor, canDecide, currentStageIndex, ensureChain, getDb,
  hydrateFromSupabase, notify, overlaps, resolveStep, saveDb, stageApprover,
  typeByName, usedDays, userById, workingDays,
} from './db';
import { eligibility } from './policy';
import { supabase } from './supabase';

export function awaitingLabel(l: Leave): string {
  ensureChain(l);
  if (l.status !== 'Pending') return l.status;
  const idx = currentStageIndex(l);
  const step = l.chain[Math.min(idx, Math.max(0, l.chain.length - 1))];
  return 'Awaiting ' + stepLabel(step);
}

export function validateLeave(
  uid: number,
  type: string,
  start: string,
  end: string,
  excludeId?: number,
  docName?: string,
): string | null {
  if (!start || !end) return 'Enter a start date and the number of working days.';
  if (end < start) return 'End date must be on or after start date.';
  const emp = userById(uid);
  const dept = emp?.dept;
  const wd = workingDays(start, end, dept);
  if (wd <= 0) return 'This period has no working days (off-days/holidays only).';
  if (overlaps(uid, start, end, excludeId)) return 'These dates overlap an existing pending or approved request.';

  const typeObj = typeByName(type);
  if (typeObj?.docRequired && !String(docName || '').trim()) {
    return `${type} requires a supporting document.`;
  }

  const year = Number(start.slice(0, 4)) || new Date().getFullYear();
  const typeKey = typeObj?.key || typeKeyForName(type);
  const annualTaken = usedDays(uid, 'Annual Leave', 'Approved', year);
  const enforceElig = getDb().settings?.policy?.enforceEligibility ?? true;
  const elig = eligibility(emp ?? null, typeKey, annualTaken, typeObj, enforceElig);
  if (!elig.ok) return elig.reason || `Not eligible for ${type}.`;

  const b = balance(uid, type, year);
  const db = getDb();
  const existing = excludeId ? db.leaves.find((l) => l.id === excludeId) : undefined;
  const extra =
    existing && existing.status === 'Pending' && existing.type === type && existing.start.slice(0, 4) === String(year)
      ? workingDays(existing.start, existing.end, dept)
      : 0;
  if (wd > b.available + extra) {
    return `Not enough balance. Available: ${b.available + extra} day(s), requested: ${wd}.`;
  }
  return null;
}

export async function uploadLeaveDocument(
  userId: number,
  file: File,
): Promise<{ ok: boolean; docName: string; docPath: string; docData: string; message?: string }> {
  const validExt = /\.(pdf|jpg|jpeg|png)$/i.test(file.name);
  if (!validExt || file.size > 5 * 1024 * 1024) {
    return { ok: false, docName: '', docPath: '', docData: '', message: 'Document must be PDF, JPG, or PNG and under 5 MB.' };
  }

  if (supabase) {
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
    const path = `${userId}/${Date.now()}-${safeName}`;
    const { error } = await supabase.storage
      .from('leave-documents')
      .upload(path, file, { contentType: file.type || undefined, upsert: false });
    if (error) {
      return { ok: false, docName: '', docPath: '', docData: '', message: `Upload failed: ${error.message}` };
    }
    return { ok: true, docName: file.name, docPath: path, docData: '' };
  }

  // Local fallback
  if (file.size <= 1536 * 1024) {
    const docData = await new Promise<string>((resolve) => {
      const r = new FileReader();
      r.onload = () => resolve(String(r.result || ''));
      r.onerror = () => resolve('');
      r.readAsDataURL(file);
    });
    return { ok: true, docName: file.name, docPath: '', docData };
  }
  return { ok: true, docName: file.name, docPath: '', docData: '' };
}

export async function getLeaveDocumentUrl(leave: Leave): Promise<string | null> {
  if (leave.docData) return leave.docData;
  if (!leave.docPath || !supabase) return null;
  const { data, error } = await supabase.storage.from('leave-documents').createSignedUrl(leave.docPath, 300);
  if (error || !data?.signedUrl) return null;
  return data.signedUrl;
}

export interface SubmitInput {
  userId: number;
  type: string;
  start: string;
  end: string;
  reason: string;
  doc?: string;
  docData?: string;
  docPath?: string;
  reliefOfficerId?: number | null;
  file?: File | null;
}

export async function submitLeave(input: SubmitInput): Promise<{ ok: boolean; message: string; id?: number }> {
  let docName = input.doc || '';
  let docPath = input.docPath || '';
  let docData = input.docData || '';

  if (input.file) {
    const preErr = validateLeave(input.userId, input.type, input.start, input.end, undefined, input.file.name);
    if (preErr) return { ok: false, message: preErr };
    const up = await uploadLeaveDocument(input.userId, input.file);
    if (!up.ok) return { ok: false, message: up.message || 'Could not upload document.' };
    docName = up.docName;
    docPath = up.docPath;
    docData = up.docData;
  } else {
    const err = validateLeave(input.userId, input.type, input.start, input.end, undefined, docName);
    if (err) return { ok: false, message: err };
  }

  if (supabase) {
    const { data, error } = await supabase.rpc('submit_leave_rpc', {
      p_user_id: input.userId,
      p_type: input.type,
      p_start: input.start,
      p_end: input.end,
      p_reason: input.reason || '—',
      p_doc_name: docName,
      p_doc_path: docPath,
      p_relief_officer_id: input.reliefOfficerId ?? null,
    });
    if (error) return { ok: false, message: error.message };
    const res = data as { ok: boolean; message: string; id?: number };
    if (res?.ok) await hydrateFromSupabase();
    return res || { ok: false, message: 'Submission failed.' };
  }

  const db = getDb();
  const applicant = userById(input.userId);
  const bc = buildChainFor(applicant ?? { role: 'EMPLOYEE', supervisorId: null, id: input.userId });
  if (bc.stage >= bc.chain.length) {
    return { ok: false, message: 'No active approver is configured for your chain. Please contact HR.' };
  }
  const id = Math.max(0, ...db.leaves.map((l) => l.id)) + 1;
  const leave: Leave = {
    id, userId: input.userId, type: input.type, start: input.start, end: input.end,
    reason: input.reason || '—', submit: todayISO(), status: 'Pending', comment: '',
    decidedBy: null, decidedAt: null, doc: docName, docData, docPath,
    reliefOfficerId: input.reliefOfficerId ?? null,
    createdAt: todayISO(), chain: bc.chain, stage: bc.stage, trail: bc.trail,
  };
  db.leaves.push(leave);
  const ap = stageApprover(leave);
  if (ap && applicant) {
    notify(
      ap.id,
      'New leave request',
      `${applicant.name} applied for ${input.type} ${period(leave)}. Awaiting your approval.`,
      { view: 'approvals', leaveId: id },
      { id: applicant.id, name: applicant.name, title: applicant.title },
    );
  }
  audit(applicant, `Submitted leave #${id} (${input.type})${docName ? ' with document ' + docName : ''}`, `leave:${id}`);
  saveDb();
  return { ok: true, message: 'Application submitted as Pending. Your approver has been notified.', id };
}

export async function editLeave(
  id: number,
  v: { userId: number; type: string; start: string; end: string; reason: string; file?: File | null; existingDoc?: string; reliefOfficerId?: number | null },
  actor: User,
): Promise<{ ok: boolean; message: string }> {
  let docName: string | undefined;
  let docPath: string | undefined;
  let docData: string | undefined;

  const effectiveDoc = v.file ? v.file.name : v.existingDoc;
  const err = validateLeave(v.userId, v.type, v.start, v.end, id, effectiveDoc);
  if (err) return { ok: false, message: err };

  if (v.file) {
    const up = await uploadLeaveDocument(v.userId, v.file);
    if (!up.ok) return { ok: false, message: up.message || 'Could not upload document.' };
    docName = up.docName;
    docPath = up.docPath;
    docData = up.docData;
  }

  if (supabase) {
    const { data, error } = await supabase.rpc('edit_leave_rpc', {
      p_leave_id: id,
      p_type: v.type,
      p_start: v.start,
      p_end: v.end,
      p_reason: v.reason || '—',
      p_doc_name: docName ?? null,
      p_doc_path: docPath ?? null,
      p_relief_officer_id: v.reliefOfficerId ?? null,
    });
    if (error) return { ok: false, message: error.message };
    const res = data as { ok: boolean; message: string };
    if (res?.ok) await hydrateFromSupabase();
    return res || { ok: false, message: 'Could not update request.' };
  }

  const db = getDb();
  const l = db.leaves.find((x) => x.id === id);
  if (!l) return { ok: false, message: 'Request not found.' };
  if (l.status !== 'Pending') return { ok: false, message: 'Only pending requests can be edited.' };
  if (l.userId !== actor.id && actor.role !== 'HR_MANAGER' && !actor.isGM) {
    return { ok: false, message: 'You cannot edit this request.' };
  }
  l.type = v.type;
  l.start = v.start;
  l.end = v.end;
  l.reason = v.reason || '—';
  l.reliefOfficerId = v.reliefOfficerId ?? null;
  if (docName !== undefined) {
    l.doc = docName;
    l.docPath = docPath || '';
    l.docData = docData || '';
  }
  audit(actor, `Edited leave #${id}`, `leave:${id}`);
  saveDb();
  return { ok: true, message: 'Request updated.' };
}

export async function decideLeave(
  id: number,
  action: 'Approved' | 'Rejected',
  comment: string,
  actor: User,
  isOverride = false,
): Promise<{ ok: boolean; message: string }> {
  if (action === 'Rejected' && !comment.trim()) {
    return { ok: false, message: 'A comment is required to reject.' };
  }

  if (supabase) {
    const { data, error } = await supabase.rpc('decide_leave_rpc', {
      p_leave_id: id,
      p_action: action,
      p_comment: comment,
      p_override: isOverride,
    });
    if (error) return { ok: false, message: error.message };
    const res = data as { ok: boolean; message: string };
    if (res?.ok) await hydrateFromSupabase();
    return res || { ok: false, message: 'Decision failed.' };
  }

  const db = getDb();
  const l = db.leaves.find((x) => x.id === id);
  if (!l) return { ok: false, message: 'Request not found.' };
  ensureChain(l);
  if (!canDecide(l, actor, isOverride)) return { ok: false, message: 'You cannot decide this request.' };
  if (l.userId === actor.id) return { ok: false, message: 'You cannot decide your own leave.' };
  const emp = userById(l.userId);
  if (!emp) return { ok: false, message: 'Employee not found.' };

  // Advance past any vacant stages before recording
  while (l.stage < l.chain.length) {
    const ap = resolveStep(emp, l.chain[l.stage]);
    if (ap && ap.id !== emp.id) break;
    l.trail.push({ step: l.chain[l.stage], userId: null, name: '(vacant)', title: '', action: 'Skipped', at: todayISO(), comment: 'No valid approver; skipped' });
    l.stage++;
  }

  const step = l.chain[Math.min(l.stage, Math.max(0, l.chain.length - 1))];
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
    notify(emp.id, `Rejected by ${actor.name} (${actor.title})`, `${l.type} ${period(l)} was rejected.${comment ? ' Comment: ' + comment : ''}`, { view: 'myapps', leaveId: id }, { id: actor.id, name: actor.name, title: actor.title });
    audit(actor, `${isOverride ? 'HR override: ' : ''}Rejected leave #${id} for ${emp.name} (${l.type} ${period(l)})`, `leave:${id}`, emp.dept);
    saveDb();
    return { ok: true, message: `Request rejected for ${emp.name}.` };
  }

  if (isOverride) {
    record('Approved');
    l.status = 'Approved';
    l.stage = l.chain.length;
    l.comment = comment;
    l.decidedBy = actor.id;
    l.decidedAt = todayISO();
    const names = l.trail.filter((t) => t.action === 'Approved').map((t) => `${t.name} (${stepLabel(t.step)})`).join(', ');
    notify(emp.id, 'Fully approved', `${actor.name} (${actor.title}) gave final approval. Approved by: ${names || whoLabel(actor)}.`, { view: 'myapps', leaveId: id }, { id: actor.id, name: actor.name, title: actor.title });
    db.users.filter((u) => u.active && u.role === 'HR_OFFICER').forEach((o) =>
      notify(o.id, 'Ready to record/file', `${emp.name} ${l.type} fully approved. Ready to record and file.`, { view: 'allapps', leaveId: id }, { id: actor.id, name: actor.name, title: actor.title }),
    );
    audit(actor, `HR override: Approved leave #${id} for ${emp.name} (${l.type} ${period(l)})`, `leave:${id}`, emp.dept);
    saveDb();
    return { ok: true, message: `Request approved for ${emp.name}.` };
  }

  record('Approved');
  l.comment = comment;
  l.decidedBy = actor.id;
  l.decidedAt = todayISO();
  l.stage++;

  while (l.stage < l.chain.length) {
    const nextAp = resolveStep(emp, l.chain[l.stage]);
    if (nextAp && nextAp.id !== emp.id) break;
    l.trail.push({ step: l.chain[l.stage], userId: null, name: '(vacant)', title: '', action: 'Skipped', at: todayISO(), comment: 'No valid approver; skipped' });
    l.stage++;
  }

  if (l.stage >= l.chain.length) {
    l.status = 'Approved';
    const names = l.trail.filter((t) => t.action === 'Approved').map((t) => `${t.name} (${stepLabel(t.step)})`).join(', ');
    notify(emp.id, 'Fully approved', `${actor.name} (${actor.title}) gave final approval. Approved by: ${names}.`, { view: 'myapps', leaveId: id }, { id: actor.id, name: actor.name, title: actor.title });
    db.users.filter((u) => u.active && u.role === 'HR_OFFICER').forEach((o) =>
      notify(o.id, 'Ready to record/file', `${emp.name} ${l.type} fully approved. Ready to record and file.`, { view: 'allapps', leaveId: id }, { id: actor.id, name: actor.name, title: actor.title }),
    );
    audit(actor, `Approved leave #${id} for ${emp.name} (${l.type} ${period(l)}), final`, `leave:${id}`, emp.dept);
  } else {
    const next = stageApprover(l);
    notify(emp.id, `${stepName} approved your leave`, `${actor.name} (${actor.title}) approved your ${l.type} ${period(l)}. Next: ${next ? whoLabel(next) : 'HR'}.`, { view: 'myapps', leaveId: id }, { id: actor.id, name: actor.name, title: actor.title });
    if (next) {
      notify(next.id, 'Approval needed', `${emp.name} applied for ${l.type} ${period(l)}. ${actor.name} (${actor.title}) approved. Awaiting your approval.`, { view: 'approvals', leaveId: id }, { id: emp.id, name: emp.name, title: emp.title });
    }
    audit(actor, `Approved leave #${id} for ${emp.name} at ${stepName} stage (${l.type} ${period(l)})`, `leave:${id}`, emp.dept);
  }
  saveDb();
  return { ok: true, message: `Request approved for ${emp.name}.` };
}

export async function cancelLeave(id: number, actor: User): Promise<{ ok: boolean; message: string }> {
  if (supabase) {
    const { data, error } = await supabase.rpc('cancel_leave_rpc', { p_leave_id: id });
    if (error) return { ok: false, message: error.message };
    const res = data as { ok: boolean; message: string };
    if (res?.ok) await hydrateFromSupabase();
    return res || { ok: false, message: 'Could not cancel leave.' };
  }

  const db = getDb();
  const l = db.leaves.find((x) => x.id === id);
  if (!l || !['Pending', 'Approved'].includes(l.status)) {
    return { ok: false, message: 'Only pending or approved requests can be cancelled.' };
  }
  if (l.userId !== actor.id && actor.role !== 'HR_MANAGER' && !actor.isGM) {
    return { ok: false, message: 'You cannot cancel this request.' };
  }
  const was = l.status;
  const ap = stageApprover(l);
  l.status = 'Cancelled';
  l.trail.push({ step: 'CANCELLED', userId: actor.id, name: actor.name, title: actor.title, action: 'Cancelled', at: todayISO(), comment: `Cancelled from ${was}` });
  const emp = userById(l.userId);
  audit(actor, `Cancelled leave #${id} (${was} -> Cancelled)`, `leave:${id}`, emp?.dept || '');
  if (was === 'Pending' && ap && emp && ap.id !== actor.id) {
    notify(ap.id, 'Leave cancelled', `${emp.name} cancelled ${l.type} ${period(l)}.`, { view: 'approvals', leaveId: id }, { id: emp.id, name: emp.name, title: emp.title });
  } else if (was === 'Approved' && emp) {
    const mgr = resolveStep(emp, 'MANAGER');
    const hr = resolveStep(emp, 'HR_MANAGER');
    if (mgr && mgr.id !== actor.id) {
      notify(mgr.id, 'Approved leave cancelled', `${emp.name} cancelled previously approved ${l.type} (${period(l)}).`, { view: 'team', leaveId: id }, { id: emp.id, name: emp.name, title: emp.title });
    }
    if (hr && hr.id !== actor.id && hr.id !== mgr?.id) {
      notify(hr.id, 'Approved leave cancelled', `${emp.name} cancelled previously approved ${l.type} (${period(l)}).`, { view: 'allapps', leaveId: id }, { id: emp.id, name: emp.name, title: emp.title });
    }
  }
  saveDb();
  return { ok: true, message: 'Leave cancelled. Balance has been restored.' };
}

export { annualNotice };
