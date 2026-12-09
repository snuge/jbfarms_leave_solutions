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
import { Button, INPUT_CLS, SELECT_CLS } from '../components/ui';
import { useUI } from '../state/ui';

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
      <DlgHead title={edit ? 'Edit Leave Request' : 'New Leave Request'} onClose={closeModal} />
      <p className="text-xs text-gray-500 dark:text-zinc-400 m-0 mb-4">Dates are inclusive. Duration excludes off-days and public holidays.</p>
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
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <label className="grid gap-1 text-xs font-semibold text-gray-700 dark:text-zinc-300">Employee
            <select className={SELECT_CLS + ' w-full py-2.5!'} value={userId} disabled={isEmp} onChange={(e) => setUserId(+e.target.value)}>
              {db.users.filter((u) => u.active).map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select>
          </label>
          <label className="grid gap-1 text-xs font-semibold text-gray-700 dark:text-zinc-300">Leave type
            <select className={SELECT_CLS + ' w-full py-2.5!'} value={effectiveType} onChange={(e) => setType(e.target.value)}>
              {eligibleTypes.map((t) => <option key={t.id}>{t.name}</option>)}
            </select>
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          <label className="grid gap-1 text-xs font-semibold text-gray-700 dark:text-zinc-300">
            <span className="inline-flex items-center gap-1.5"><span className="w-4 h-4 rounded-full bg-[#046a38] text-white text-[10px] font-bold grid place-items-center">1</span> Start date</span>
            <input required type="date" className={INPUT_CLS} value={start} onChange={(e) => setStart(e.target.value)} />
          </label>
          <label className="grid gap-1 text-xs font-semibold text-gray-700 dark:text-zinc-300">
            <span className="inline-flex items-center gap-1.5"><span className="w-4 h-4 rounded-full bg-[#046a38] text-white text-[10px] font-bold grid place-items-center">2</span> Days</span>
            <input required type="number" min={1} max={60} placeholder="e.g. 5" className={INPUT_CLS} value={days} onChange={(e) => setDays(e.target.value)} />
          </label>
          <label className="grid gap-1 text-xs font-semibold text-gray-700 dark:text-zinc-300">
            <span className="inline-flex items-center gap-1.5"><span className="w-4 h-4 rounded-full bg-gray-400 text-white text-[10px] font-bold grid place-items-center">3</span> End (auto)</span>
            <input type="date" readOnly tabIndex={-1} className={INPUT_CLS + ' bg-gray-100! dark:bg-zinc-800! text-gray-500! cursor-not-allowed!'} value={end} />
          </label>
        </div>

        <label className="grid gap-1 text-xs font-semibold text-gray-700 dark:text-zinc-300">
          Supporting document {typeObj?.docRequired ? '(required)' : '(optional)'}
          <input type="file" accept=".pdf,.jpg,.jpeg,.png" className={INPUT_CLS + ' py-1.5! text-xs!'} onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
        </label>

        <label className="grid gap-1 text-xs font-semibold text-gray-700 dark:text-zinc-300">
          Reason
          <input required placeholder="e.g. Family trip" className={INPUT_CLS} value={reason} onChange={(e) => setReason(e.target.value)} />
        </label>

        {start && end ? (
          <div className="rounded-xl bg-emerald-50/70 dark:bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-900 dark:text-emerald-200">
            Duration: <strong>{wd}d</strong> · Last day <strong>{fmt(end)}</strong> · Back <strong>{fmt(back)}</strong> · Balance: <strong>{b.remaining} remaining</strong>{extra}
          </div>
        ) : null}

        {err ? <p className="text-xs font-medium text-red-600 m-0">{err}</p> : null}

        <div className="flex justify-end gap-2 pt-3 border-t border-gray-100 dark:border-zinc-800">
          <Button variant="ghost" type="button" onClick={closeModal}>Cancel</Button>
          <Button variant="primary" type="submit">Save request</Button>
        </div>
      </form>
    </Dlg>
  );
}
