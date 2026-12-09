import { useState } from 'react';
import type { User } from '../types';
import { annualNotice, fmt, period } from '../lib/core';
import { typeKeyForName } from '../lib/config';
import {
  audit, balance, buildChainFor, email, getDb, leaveEnd, nextWorkday, notify,
  saveDb, stageApprover, useDb, usedDays, userById, workingDays,
} from '../lib/db';
import { eligibleTypeKeys, eligibility } from '../lib/policy';
import { validateLeave } from '../lib/workflow';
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
  const preUser = edit?.userId ?? (modal.name === 'newLeave' && modal.userId != null ? modal.userId : user.id);
  const preType = modal.name === 'newLeave' && modal.type ? modal.type : undefined;

  const [userId, setUserId] = useState(preUser);
  const targetUser = userById(userId) ?? user;
  const eligKeys = eligibleTypeKeys(targetUser);
  const eligibleTypes = db.types.filter((t) => t.active && eligKeys.includes(typeKeyForName(t.name) as never));

  const [type, setType] = useState(preType ?? edit?.type ?? eligibleTypes[0]?.name ?? 'Annual Leave');
  const [start, setStart] = useState(edit?.start ?? '');
  const [days, setDays] = useState(() => (edit ? String(workingDays(edit.start, edit.end, targetUser.dept)) : ''));
  const [reason, setReason] = useState(edit?.reason ?? '');
  const [file, setFile] = useState<File | null>(null);
  const [err, setErr] = useState('');

  if (modal.name !== 'newLeave') return null;

  const effectiveType = eligibleTypes.some((t) => t.name === type) ? type : (eligibleTypes[0]?.name ?? 'Annual Leave');
  const daysN = Math.floor(+days || 0);
  const end = start && daysN > 0 ? leaveEnd(start, daysN, targetUser.dept) : '';
  const wd = start && end ? workingDays(start, end, targetUser.dept) : 0;
  const back = start && end ? nextWorkday(end, targetUser.dept) : '';
  const b = balance(userId, effectiveType);
  const afterBal = Math.max(0, b.remaining - wd);
  const tk = typeKeyForName(effectiveType);
  const elig = eligibility(targetUser, tk, usedDays(userId, 'Annual Leave', 'Approved'));
  const notice = annualNotice(start, tk);
  const isEmp = user.role === 'EMPLOYEE';
  const typeObj = db.types.find((x) => x.name === effectiveType);

  let extra = '';
  if (!elig.ok && elig.reason) extra += ' · Not eligible: ' + elig.reason;
  else if (elig.unpaid) extra += ' · Unpaid leave';
  if (notice) extra += ' · ' + notice;

  return (
    <Dlg open onClose={closeModal}>
      <DlgHead title={edit ? 'Edit Leave Request' : 'Request Leave'} onClose={closeModal} />
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (!start || !(daysN > 0)) {
            setErr('Enter a start date and the number of days.');
            return;
          }
          const endDate = leaveEnd(start, daysN, targetUser.dept);
          const verr = validateLeave(userId, effectiveType, start, endDate, edit ? edit.id : undefined);
          if (verr) {
            setErr(verr);
            return;
          }
          if (file) {
            const ok = /\.(pdf|jpg|jpeg|png)$/i.test(file.name);
            if (!ok || file.size > 2 * 1024 * 1024) {
              setErr('Document must be PDF/JPG/PNG and under 2 MB.');
              return;
            }
          }
          if (typeObj?.docRequired && !file && !edit?.doc) {
            setErr(effectiveType + ' requires a supporting document.');
            return;
          }

          const finish = (docName: string, docData: string) => {
            const d = getDb();
            if (edit) {
              const t = d.leaves.find((x) => x.id === edit.id);
              if (t) {
                Object.assign(t, { userId, type: effectiveType, start, end: endDate, reason });
                if (docName) {
                  t.doc = docName;
                  t.docData = docData;
                }
              }
              audit(user, `Edited leave #${edit.id}`);
              toast('Request updated');
            } else {
              const id = Math.max(0, ...d.leaves.map((x) => x.id)) + 1;
              const bc = buildChainFor(userById(userId) ?? { role: 'EMPLOYEE', supervisorId: null, id: userId });
              const leave = {
                id, userId, type: effectiveType, start, end: endDate, reason,
                submit: new Date().toISOString().slice(0, 10), status: 'Pending' as const,
                comment: '', decidedBy: null, decidedAt: null,
                doc: docName, docData,
                createdAt: new Date().toISOString().slice(0, 10),
                chain: bc.chain, stage: bc.stage, trail: bc.trail,
              };
              d.leaves.push(leave);
              const ap = stageApprover(leave);
              if (ap) {
                const empName = userById(userId)?.name ?? '';
                const empTitle = userById(userId)?.title ?? '';
                notify(ap.id, 'New leave request', `${empName} applied for ${effectiveType} ${period(leave)}. Awaiting your approval.`, { view: 'approvals', leaveId: id }, { id: userId, name: empName, title: empTitle });
                email(ap.email, 'New leave request to review', `${empName} applied for ${effectiveType} (${period(leave)}). Please review in JB Farms Leave Management.`);
              }
              audit(user, `Created leave #${id} for ${userById(userId)?.name}`);
              toast('Request added as Pending');
            }
            saveDb();
            setErr('');
            closeModal();
          };

          if (file && file.size <= 1536 * 1024) {
            const r = new FileReader();
            r.onload = () => finish(file.name, String(r.result || ''));
            r.onerror = () => finish(file.name, '');
            r.readAsDataURL(file);
          } else {
            if (file) toast('File is large; only its name was kept.');
            finish(file?.name || '', '');
          }
        }}
      >
        {!isEmp ? (
          <label className="grid gap-1 text-xs font-semibold text-gray-700 dark:text-zinc-300">
            Staff member
            <select className={SELECT_CLS + ' w-full py-2!'} value={userId} onChange={(e) => setUserId(+e.target.value)}>
              {db.users.filter((u) => u.active).map((u) => <option key={u.id} value={u.id}>{u.name} · {u.dept}</option>)}
            </select>
          </label>
        ) : null}

        {/* Visual Leave Category Pills */}
        <div>
          <div className="text-xs font-semibold text-gray-700 dark:text-zinc-300 mb-1.5">Leave category</div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {eligibleTypes.map((t) => {
              const tb = balance(userId, t.name);
              const active = effectiveType === t.name;
              return (
                <button
                  key={t.id}
                  type="button"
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
              <input required type="date" className={INPUT_CLS} value={start} onChange={(e) => setStart(e.target.value)} />
            </label>
            <label className="grid gap-1 text-[11px] font-semibold text-gray-600 dark:text-zinc-300">
              Working days
              <input required type="number" min={1} max={60} placeholder="e.g. 5" className={INPUT_CLS} value={days} onChange={(e) => setDays(e.target.value)} />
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
            <input required placeholder="e.g. Family trip" className={INPUT_CLS} value={reason} onChange={(e) => setReason(e.target.value)} />
          </label>
          <div className="grid gap-1">
            <div className="flex items-center justify-between text-xs font-semibold text-gray-700 dark:text-zinc-300">
              <span>Attachment</span>
              <Badge tone={typeObj?.docRequired ? 'amber' : 'neutral'}>{typeObj?.docRequired ? 'Required' : 'Optional'}</Badge>
            </div>
            <label className="flex items-center justify-between gap-2 rounded-xl border border-dashed border-emerald-950/20 dark:border-white/15 bg-[#f7fbf8] dark:bg-white/[0.02] hover:border-[#1b6546] px-3 py-1.5 cursor-pointer text-xs">
              <input type="file" accept=".pdf,.jpg,.jpeg,.png" className="hidden" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
              <span className="truncate text-gray-600 dark:text-zinc-300">{file ? `📎 ${file.name}` : 'Attach PDF / JPG / PNG'}</span>
              <span className="text-[11px] font-semibold text-[#1b6546] dark:text-emerald-400 shrink-0">Browse</span>
            </label>
          </div>
        </div>

        {start && end ? (
          <div className="rounded-xl bg-[#edf7f1] dark:bg-emerald-500/10 border border-emerald-200/70 dark:border-emerald-500/20 px-3.5 py-2.5 text-xs text-emerald-950 dark:text-emerald-200 flex flex-wrap items-center justify-between gap-2">
            <span><strong>{wd}d</strong> · Back <strong>{fmt(back)}</strong>{extra}</span>
            <span className="tabular-nums">Balance: <strong>{b.remaining}d → {afterBal}d</strong></span>
          </div>
        ) : null}

        {err ? <p className="text-xs font-medium text-red-600 m-0">{err}</p> : null}

        <div className="flex justify-end gap-2 pt-3 border-t border-emerald-950/[0.07] dark:border-white/[0.07]">
          <Button variant="ghost" type="button" onClick={closeModal}>Cancel</Button>
          <Button variant="primary" type="submit">{edit ? 'Save changes' : 'Submit request'}</Button>
        </div>
      </form>
    </Dlg>
  );
}
