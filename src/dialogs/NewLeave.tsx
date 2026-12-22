import { useState } from 'react';
import type { User } from '../types';
import { annualNotice, fmt } from '../lib/core';
import { typeKeyForName } from '../lib/config';
import { balance, leaveEnd, nextWorkday, scopeFor, useDb, usedDays, userById, workingDays } from '../lib/db';
import { eligibleLeaveTypes, eligibility } from '../lib/policy';
import { editLeave, submitLeave } from '../lib/workflow';
import { Dlg, DlgHead } from '../components/Dlg';
import { Badge, Button, INPUT_CLS, SELECT_CLS } from '../components/ui';
import { useUI } from '../state/ui';

const DAY_PRESETS = [1, 2, 3, 5, 10];

export function NewLeaveDialog({ user }: { user: User }) {
  const db = useDb();
  const { modal, closeModal, toast } = useUI();
  const edit = modal.name === 'newLeave' && modal.editId != null
    ? db.leaves.find((x) => x.id === (modal as { editId: number }).editId)
    : undefined;

  const allowedIds = scopeFor(user);
  const scopedStaff = db.users.filter((u) => u.active && allowedIds.includes(u.id));
  const requestedUser = modal.name === 'newLeave' && modal.userId != null && allowedIds.includes(modal.userId)
    ? modal.userId
    : user.id;
  const preUser = edit?.userId ?? requestedUser;
  const preType = modal.name === 'newLeave' && modal.type ? modal.type : undefined;

  const [userId, setUserId] = useState(preUser);
  const targetUser = userById(userId) ?? user;
  const enforceElig = db.settings?.policy?.enforceEligibility ?? true;
  const eligibleTypes = eligibleLeaveTypes(targetUser, db.types, enforceElig);

  const [type, setType] = useState(preType ?? edit?.type ?? eligibleTypes[0]?.name ?? 'Annual Leave');
  const [start, setStart] = useState(edit?.start ?? '');
  const [days, setDays] = useState(() => (edit ? String(workingDays(edit.start, edit.end, targetUser.dept)) : ''));
  const [reason, setReason] = useState(edit?.reason ?? '');
  const [reliefId, setReliefId] = useState(edit?.reliefOfficerId != null ? String(edit.reliefOfficerId) : '');
  const [file, setFile] = useState<File | null>(null);
  const [err, setErr] = useState('');
  const [saving, setSaving] = useState(false);

  if (modal.name !== 'newLeave') return null;

  const reliefCandidates = db.users.filter((u) => u.active && u.id !== targetUser.id && u.dept === targetUser.dept);
  const effectiveType = eligibleTypes.some((t) => t.name === type) ? type : (eligibleTypes[0]?.name ?? 'Annual Leave');
  const daysN = Math.floor(+days || 0);
  const end = start && daysN > 0 ? leaveEnd(start, daysN, targetUser.dept) : '';
  const wd = start && end ? workingDays(start, end, targetUser.dept) : 0;
  const back = start && end ? nextWorkday(end, targetUser.dept) : '';
  const year = start ? Number(start.slice(0, 4)) || new Date().getFullYear() : new Date().getFullYear();
  const b = balance(userId, effectiveType, year);
  const afterBal = Math.max(0, b.remaining - wd);
  const typeObj = db.types.find((x) => x.name === effectiveType);
  const tk = typeObj?.key || typeKeyForName(effectiveType);
  const elig = eligibility(targetUser, tk, usedDays(userId, 'Annual Leave', 'Approved', year), typeObj, enforceElig);
  const notice = annualNotice(start, tk, db.settings?.policy?.annualNoticeDays ?? 14);
  const canPickOtherStaff = !edit && scopedStaff.length > 1;

  let extra = '';
  if (!elig.ok && elig.reason) extra += ' · Not eligible: ' + elig.reason;
  else if (elig.unpaid) extra += ' · Unpaid leave';
  if (notice) extra += ' · ' + notice;

  return (
    <Dlg open onClose={closeModal}>
      <DlgHead title={edit ? 'Edit Leave Request' : 'Request Leave'} onClose={closeModal} />
      <form
        className="flex flex-col gap-4"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!start || !(daysN > 0)) {
            setErr('Enter a start date and the number of working days.');
            return;
          }
          const endDate = leaveEnd(start, daysN, targetUser.dept);
          setSaving(true);
          setErr('');
          const parsedRelief = reliefId && reliefCandidates.some((c) => String(c.id) === reliefId) ? Number(reliefId) : null;
          const res = edit
            ? await editLeave(
                edit.id,
                {
                  userId,
                  type: effectiveType,
                  start,
                  end: endDate,
                  reason,
                  file,
                  existingDoc: edit.doc,
                  reliefOfficerId: parsedRelief,
                },
                user,
              )
            : await submitLeave({
                userId,
                type: effectiveType,
                start,
                end: endDate,
                reason,
                reliefOfficerId: parsedRelief,
                file,
              });
          setSaving(false);
          if (!res.ok) {
            setErr(res.message);
            return;
          }
          toast(res.message);
          closeModal();
        }}
      >
        {canPickOtherStaff ? (
          <label className="grid gap-1 text-xs font-semibold text-gray-700 dark:text-zinc-300">
            Staff member
            <select className={SELECT_CLS + ' w-full py-2!'} value={userId} onChange={(e) => setUserId(+e.target.value)} disabled={saving}>
              {scopedStaff.map((u) => <option key={u.id} value={u.id}>{u.name} · {u.dept}</option>)}
            </select>
          </label>
        ) : null}

        {/* Visual Leave Category Pills */}
        <div>
          <div className="text-xs font-semibold text-gray-700 dark:text-zinc-300 mb-1.5">Leave category</div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {eligibleTypes.map((t) => {
              const tb = balance(userId, t.name, year);
              const active = effectiveType === t.name;
              return (
                <button
                  key={t.id}
                  type="button"
                  disabled={saving}
                  onClick={() => setType(t.name)}
                  className={`px-2.5 py-2 rounded-xl border text-left transition-all ${
                    active
                      ? 'border-[#1b6546] bg-[#edf7f1] dark:bg-emerald-500/15 ring-1 ring-[#1b6546]/20'
                      : 'border-emerald-950/10 dark:border-white/10 hover:border-[#1b6546]/40'
                  }`}
                >
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-gray-900 dark:text-gray-100 truncate">
                    <i className="w-2 h-2 rounded-full shrink-0" style={{ background: t.color }} />
                    <span className="truncate">{t.name.replace(' Leave', '')}</span>
                  </div>
                  <div className="text-[10.5px] text-gray-500 dark:text-zinc-400 mt-0.5 tabular-nums">{tb.remaining}/{tb.ent}d left</div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Dates + Presets */}
        <div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="grid gap-1 text-[11px] font-semibold text-gray-600 dark:text-zinc-300">
              Start date
              <input required type="date" className={INPUT_CLS} value={start} onChange={(e) => setStart(e.target.value)} disabled={saving} />
            </label>
            <label className="grid gap-1 text-[11px] font-semibold text-gray-600 dark:text-zinc-300">
              Working days
              <input required type="number" min={1} max={180} placeholder="e.g. 5" className={INPUT_CLS} value={days} onChange={(e) => setDays(e.target.value)} disabled={saving} />
            </label>
            <label className="grid gap-1 text-[11px] font-semibold text-gray-600 dark:text-zinc-300">
              End date (auto)
              <input type="date" readOnly tabIndex={-1} className={INPUT_CLS + ' bg-[#f4f8f5]! dark:bg-white/[0.04]! text-gray-500! cursor-not-allowed!'} value={end} />
            </label>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 mt-2">
            {DAY_PRESETS.map((d) => (
              <button
                key={d}
                type="button"
                disabled={saving}
                onClick={() => setDays(String(d))}
                className={`px-2 py-0.5 rounded-lg text-[11px] font-semibold border transition-colors ${
                  daysN === d
                    ? 'bg-[#1b6546] text-white border-[#1b6546]'
                    : 'text-gray-600 dark:text-zinc-300 border-emerald-950/10 dark:border-white/10 hover:border-[#1b6546]'
                }`}
              >
                {d}d
              </button>
            ))}
          </div>
        </div>

        {/* Dropzone + Reason */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="grid gap-1 text-xs font-semibold text-gray-700 dark:text-zinc-300">
            Reason
            <input required placeholder="e.g. Family trip" className={INPUT_CLS} value={reason} onChange={(e) => setReason(e.target.value)} disabled={saving} />
          </label>
          <div className="grid gap-1">
            <div className="flex items-center justify-between text-xs font-semibold text-gray-700 dark:text-zinc-300">
              <span>Attachment</span>
              <Badge tone={typeObj?.docRequired ? 'amber' : 'neutral'}>{typeObj?.docRequired ? 'Required' : 'Optional'}</Badge>
            </div>
            <label className="flex items-center justify-between gap-2 rounded-xl border border-dashed border-emerald-950/20 dark:border-white/15 bg-[#f7fbf8] dark:bg-white/[0.02] hover:border-[#1b6546] px-3 py-1.5 cursor-pointer text-xs">
              <input type="file" accept=".pdf,.jpg,.jpeg,.png" className="hidden" disabled={saving} onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
              <span className="truncate text-gray-600 dark:text-zinc-300">
                {file ? `📎 ${file.name}` : edit?.doc ? `📎 ${edit.doc} (current)` : 'Attach PDF / JPG / PNG (max 5 MB)'}
              </span>
              <span className="text-[11px] font-semibold text-[#1b6546] dark:text-emerald-400 shrink-0">Browse</span>
            </label>
          </div>
        </div>

        {reliefCandidates.length ? (
          <label className="grid gap-1 text-xs font-semibold text-gray-700 dark:text-zinc-300">
            <span>Handover / relief officer <span className="font-normal text-gray-400">(optional)</span></span>
            <select
              className={SELECT_CLS + ' w-full py-2!'}
              value={reliefCandidates.some((c) => String(c.id) === reliefId) ? reliefId : ''}
              onChange={(e) => setReliefId(e.target.value)}
              disabled={saving}
            >
              <option value="">None selected</option>
              {reliefCandidates.map((c) => (
                <option key={c.id} value={c.id}>{c.name} ({c.title})</option>
              ))}
            </select>
          </label>
        ) : null}

        {start && end ? (
          <div className="rounded-xl bg-[#edf7f1] dark:bg-emerald-500/10 border border-emerald-200/70 dark:border-emerald-500/20 px-3.5 py-2.5 text-xs text-emerald-950 dark:text-emerald-200 flex flex-wrap items-center justify-between gap-2">
            <span><strong>{wd}d</strong> · Back <strong>{fmt(back)}</strong>{extra}</span>
            <span className="tabular-nums">Balance: <strong>{b.remaining}d → {afterBal}d</strong></span>
          </div>
        ) : null}

        {err ? <p className="text-xs font-medium text-red-600 m-0">{err}</p> : null}

        <div className="flex justify-end gap-2 pt-3 border-t border-emerald-950/[0.07] dark:border-white/[0.07]">
          <Button variant="ghost" type="button" disabled={saving} onClick={closeModal}>Cancel</Button>
          <Button variant="primary" type="submit" disabled={saving}>
            {saving ? 'Saving...' : edit ? 'Save changes' : 'Submit request'}
          </Button>
        </div>
      </form>
    </Dlg>
  );
}
