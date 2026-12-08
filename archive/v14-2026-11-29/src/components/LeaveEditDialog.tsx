import { useEffect, useState } from 'react';
import { Dialog } from './Modal.tsx';
import { countWorkingDays, periodLabel, todayISO } from '../lib/dates.ts';
import { buildChain, stageApprover } from '../policy/approvalChain.ts';
import { validateLeave } from '../store/balance.ts';
import { useDb } from '../store/DbContext.tsx';
import type { User } from '../store/types.ts';

/** Exact v13 new/edit leave dialog (#leaveForm) with live duration preview. */
export function LeaveEditDialog({
  user,
  leaveId,
  prefillUserId,
  onClose,
  onToast,
}: {
  user: User;
  leaveId: number | null;
  prefillUserId?: number | null;
  onClose: () => void;
  onToast: (m: string) => void;
}): JSX.Element | null {
  const { db, upsertLeave, appendRecord, notify, logEmail, emailOn } = useDb();
  const editing = leaveId != null ? (db.leaves.find((x) => x.id === leaveId) ?? null) : null;
  const [userId, setUserId] = useState<number>(editing?.userId ?? prefillUserId ?? user.id);
  const [type, setType] = useState(editing?.type ?? db.types[0]?.name ?? 'Annual Leave');
  const [start, setStart] = useState(editing?.start ?? '');
  const [end, setEnd] = useState(editing?.end ?? '');
  const [reason, setReason] = useState(editing?.reason ?? '');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const e = leaveId != null ? (db.leaves.find((x) => x.id === leaveId) ?? null) : null;
    setUserId(e?.userId ?? prefillUserId ?? user.id);
    setType(e?.type ?? db.types[0]?.name ?? 'Annual Leave');
    setStart(e?.start ?? '');
    setEnd(e?.end ?? '');
    setReason(e?.reason === '—' ? '' : (e?.reason ?? ''));
    setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [leaveId]);

  if (leaveId == null && prefillUserId == null) return null;
  const open = leaveId != null || prefillUserId != null;

  const dur =
    start && end && end >= start
      ? countWorkingDays(start, end, db.users.find((u) => u.id === userId)?.dept, new Set(db.holidays.map((h) => h.date)))
      : 0;

  const save = (e: React.FormEvent): void => {
    e.preventDefault();
    const err = validateLeave(db, userId, type, start, end, editing?.id ?? undefined);
    if (err) {
      setError(err);
      return;
    }
    if (editing) {
      upsertLeave({ ...editing, userId, type, start, end, reason });
      appendRecord(user.name, `Edited leave #${editing.id}`);
      onToast('Request updated');
    } else {
      const id = Math.max(0, ...db.leaves.map((l) => l.id)) + 1;
      const applicant = db.users.find((u) => u.id === userId) ?? user;
      const bc = buildChain(applicant, db.users, todayISO());
      const leave = {
        id, userId, type, start, end, reason,
        submit: todayISO(), status: 'Pending' as const, comment: '', decidedBy: null, decidedAt: null,
        doc: '', createdAt: todayISO(), chain: bc.chain, stage: bc.stage, trail: bc.trail,
      };
      upsertLeave(leave);
      const ap = stageApprover({ ...leave }, db.users);
      if (ap) {
        notify({
          userId: ap.id,
          title: 'New leave request',
          body: `${applicant.name} applied for ${type} ${periodLabel(start, end)}. Awaiting your approval.`,
          actor: { id: applicant.id, name: applicant.name, title: applicant.title },
          link: { view: 'approvals', leaveId: id },
        });
        if (emailOn && ap.email) {
          logEmail(ap.email, 'New leave request to review', `${applicant.name} applied for ${type} (${periodLabel(start, end)}). Please review in JB Farms Leave Management.`);
        }
      }
      appendRecord(user.name, `Created leave #${id} for ${applicant.name}`);
      onToast('Request added as Pending');
    }
    onClose();
  };

  return (
    <Dialog id="dlg" title={editing ? 'Edit Leave Request' : 'New Leave Request'} open={open} onClose={onClose}>
      <form method="dialog" id="leaveForm" className="pad" onSubmit={save}>
        <p className="muted">Dates are inclusive. Duration excludes off-days and public holidays. New requests start as Pending.</p>
        <div className="form-grid">
          <label className="f">
            Employee
            <select className="sel" name="userId" id="dlgUser" value={userId} disabled={user.role === 'EMPLOYEE'} onChange={(e) => setUserId(Number(e.target.value))}>
              {db.users.filter((u) => u.active).map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </select>
          </label>
          <label className="f">
            Leave type
            <select className="sel" name="type" id="dlgType" value={type} onChange={(e) => setType(e.target.value)}>
              {db.types.filter((t) => t.active).map((t) => (
                <option key={t.id}>{t.name}</option>
              ))}
            </select>
          </label>
          <label className="f">
            Start date
            <input required type="date" name="start" value={start} onChange={(e) => setStart(e.target.value)} />
          </label>
          <label className="f">
            End date
            <input required type="date" name="end" value={end} onChange={(e) => setEnd(e.target.value)} />
          </label>
          <label className="f" style={{ gridColumn: '1/-1' }}>
            Reason
            <input required name="reason" placeholder="e.g. Family trip" value={reason} onChange={(e) => setReason(e.target.value)} />
          </label>
        </div>
        <p className="muted" id="durPreview">
          {dur > 0 ? `${dur} working day(s)` : ''}
        </p>
        <p id="dlgErr" style={{ color: 'var(--red)', fontSize: 12.5, display: error ? 'block' : 'none' }}>
          {error ?? ''}
        </p>
        <div className="row" style={{ justifyContent: 'flex-end', marginTop: 14 }}>
          <button type="button" className="btn ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn primary" id="saveBtn">
            Save request
          </button>
        </div>
      </form>
    </Dialog>
  );
}
