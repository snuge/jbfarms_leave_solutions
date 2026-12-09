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
import { useUI } from '../state/ui';

// New / edit leave dialog used from the dashboard table and type rows.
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
  if (!elig.ok && elig.reason) extra += ' • Not eligible: ' + elig.reason;
  else if (elig.unpaid) extra += ' • Unpaid leave';
  if (notice) extra += ' • ' + notice;

  return (
    <Dlg open onClose={closeModal}>
      <DlgHead title={edit ? 'Edit Leave Request' : 'New Leave Request'} onClose={closeModal} />
      <p className="muted">Dates are inclusive. Duration excludes off-days and public holidays. New requests start as Pending.</p>
      <form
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
        <div className="form-grid">
          <label className="f">Employee
            <select
              className="sel" value={userId} disabled={isEmp}
              onChange={(e) => {
                const nextId = +e.target.value;
                setUserId(nextId);
              }}
            >
              {db.users.filter((u) => u.active).map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select>
          </label>
          <label className="f">Leave type
            <select className="sel" value={effectiveType} onChange={(e) => setType(e.target.value)}>
              {eligibleTypes.map((t) => <option key={t.id}>{t.name}</option>)}
            </select>
          </label>
          <label className="f"><span><span className="stepbadge">1</span> Start date</span><input required type="date" value={start} onChange={(e) => setStart(e.target.value)} /></label>
          <label className="f"><span><span className="stepbadge">2</span> Number of days</span><input required type="number" min={1} max={60} placeholder="e.g. 3 or 5" value={days} onChange={(e) => setDays(e.target.value)} /></label>
          <label className="f"><span><span className="stepbadge">3</span> End date (automatic)</span><input type="date" readOnly className="ro" aria-readonly="true" tabIndex={-1} value={end} /></label>
          <label className="f">Supporting document {typeObj?.docRequired ? '(required)' : '(optional)'}
            <input type="file" accept=".pdf,.jpg,.jpeg,.png" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          </label>
          <label className="f" style={{ gridColumn: '1/-1' }}>Reason<input required placeholder="e.g. Family trip" value={reason} onChange={(e) => setReason(e.target.value)} /></label>
        </div>
        <p className="muted" id="durPreview" style={{ marginTop: 10 }}>
          {start && end ? `Duration: ${wd} working day(s) • Last day ${fmt(end)} • Back at work ${fmt(back)} • ${effectiveType} balance: ${b.remaining} remaining, ${b.used} used, ${b.pend} pending.${extra}` : ''}
        </p>
        <p id="dlgErr" style={{ color: 'var(--red)', fontSize: 12.5, display: err ? 'block' : 'none' }}>{err}</p>
        <div className="row" style={{ justifyContent: 'flex-end', marginTop: 14 }}>
          <button className="btn ghost" type="button" onClick={closeModal}>Cancel</button>
          <button className="btn primary" id="saveBtn" type="submit">Save request</button>
        </div>
      </form>
    </Dlg>
  );
}
