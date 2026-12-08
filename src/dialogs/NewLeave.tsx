import { useState } from 'react';
import type { User } from '../types';
import { fmt } from '../lib/core';
import { getDb, nextWorkday, saveDb, useDb, userById, workingDays } from '../lib/db';
import { buildChainFor } from '../lib/db';
import { audit, email, notify } from '../lib/db';
import { stageApprover } from '../lib/db';
import { period } from '../lib/core';
import { validateLeave } from '../lib/workflow';
import { Dlg, DlgHead } from '../components/Dlg';
import { useUI } from '../state/ui';

// New / edit leave dialog used from the dashboard table and type rows.
export function NewLeaveDialog({ user }: { user: User }) {
  const db = useDb();
  const { modal, closeModal, toast } = useUI();
  const edit = modal.name === 'newLeave' && modal.editId != null ? db.leaves.find((x) => x.id === (modal as { editId: number }).editId) : undefined;
  const preUser = modal.name === 'newLeave' && modal.userId != null ? modal.userId : user.id;
  const preType = modal.name === 'newLeave' && modal.type ? modal.type : undefined;
  const [userId, setUserId] = useState(preUser);
  const [type, setType] = useState(preType ?? edit?.type ?? db.types.find((t) => t.active)?.name ?? 'Annual Leave');
  const [start, setStart] = useState(edit?.start ?? '');
  const [end, setEnd] = useState(edit?.end ?? '');
  const [reason, setReason] = useState(edit?.reason ?? '');
  const [err, setErr] = useState('');
  if (modal.name !== 'newLeave') return null;

  const dept = userById(userId)?.dept;
  const wd = start && end ? workingDays(start, end, dept) : 0;
  const back = start && end ? nextWorkday(end, dept) : '';
  const isEmp = user.role === 'EMPLOYEE';

  return (
    <Dlg open onClose={closeModal}>
      <DlgHead title={edit ? 'Edit Leave Request' : 'New Leave Request'} onClose={closeModal} />
      <p className="muted">Dates are inclusive. Duration excludes off-days and public holidays. New requests start as Pending.</p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const v = { userId, type, start, end, reason };
          const verr = validateLeave(v.userId, v.type, v.start, v.end, edit ? edit.id : undefined);
          if (verr) {
            setErr(verr);
            return;
          }
          const d = getDb();
          if (edit) {
            const t = d.leaves.find((x) => x.id === edit.id);
            if (t) Object.assign(t, v);
            audit(user, `Edited leave #${edit.id}`);
            toast('Request updated');
          } else {
            const id = Math.max(0, ...d.leaves.map((x) => x.id)) + 1;
            const bc = buildChainFor(userById(v.userId) ?? { role: 'EMPLOYEE', supervisorId: null, id: v.userId });
            const leave = {
              id, ...v, submit: new Date().toISOString().slice(0, 10), status: 'Pending' as const,
              comment: '', decidedBy: null, decidedAt: null, doc: '', docData: '', createdAt: new Date().toISOString().slice(0, 10),
              chain: bc.chain, stage: bc.stage, trail: bc.trail,
            };
            d.leaves.push(leave);
            const ap = stageApprover(leave);
            if (ap) {
              notify(ap.id, 'New leave request', `${userById(v.userId)?.name} applied for ${v.type} ${period(leave)}. Awaiting your approval.`, { view: 'approvals', leaveId: id }, { id: v.userId, name: userById(v.userId)?.name ?? '', title: userById(v.userId)?.title ?? '' });
              email(ap.email, 'New leave request to review', `${userById(v.userId)?.name} applied for ${v.type} (${period(leave)}). Please review in JB Farms Leave Management.`);
            }
            audit(user, `Created leave #${id} for ${userById(v.userId)?.name}`);
            toast('Request added as Pending');
          }
          saveDb();
          setErr('');
          closeModal();
        }}
      >
        <div className="form-grid">
          <label className="f">Employee
            <select className="sel" value={userId} disabled={isEmp} onChange={(e) => setUserId(+e.target.value)}>
              {db.users.filter((u) => u.active).map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select>
          </label>
          <label className="f">Leave type
            <select className="sel" value={type} onChange={(e) => setType(e.target.value)}>
              {db.types.filter((t) => t.active).map((t) => <option key={t.id}>{t.name}</option>)}
            </select>
          </label>
          <label className="f">Start date<input required type="date" value={start} onChange={(e) => setStart(e.target.value)} /></label>
          <label className="f">End date<input required type="date" value={end} onChange={(e) => setEnd(e.target.value)} /></label>
          <label className="f" style={{ gridColumn: '1/-1' }}>Reason<input required placeholder="e.g. Family trip" value={reason} onChange={(e) => setReason(e.target.value)} /></label>
        </div>
        <p className="muted" id="durPreview">{start && end ? `Duration: ${wd} working day(s) • Back at work: ${fmt(back)} (excludes off-days & holidays)` : ''}</p>
        <p id="dlgErr" style={{ color: 'var(--red)', fontSize: 12.5, display: err ? 'block' : 'none' }}>{err}</p>
        <div className="row" style={{ justifyContent: 'flex-end', marginTop: 14 }}>
          <button className="btn ghost" type="button" onClick={closeModal}>Cancel</button>
          <button className="btn primary" id="saveBtn" type="submit">Save request</button>
        </div>
      </form>
    </Dlg>
  );
}
