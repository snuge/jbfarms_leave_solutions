import { useEffect, useState } from 'react';
import { Dialog } from './Modal.tsx';
import { todayISO } from '../lib/dates.ts';
import { periodLabel } from '../lib/dates.ts';
import { canDecide, stageApprover, stepLabel } from '../policy/approvalChain.ts';
import { useDb } from '../store/DbContext.tsx';
import type { User } from '../store/types.ts';

/** Exact v13 decide dialog: approve/reject with comment, HR override support. */
export function DecideDialog({
  user,
  leaveId,
  initialAction,
  isOverride,
  onClose,
  onToast,
}: {
  user: User;
  leaveId: number | null;
  initialAction: 'Approved' | 'Rejected';
  isOverride?: boolean;
  onClose: () => void;
  onToast: (m: string) => void;
}): JSX.Element | null {
  const { db, upsertLeave, appendRecord, notify, logEmail, emailOn } = useDb();
  const [action, setAction] = useState<'Approved' | 'Rejected'>(initialAction);
  const [comment, setComment] = useState('');
  const [error, setError] = useState<string | null>(null);
  const l = leaveId != null ? (db.leaves.find((x) => x.id === leaveId) ?? null) : null;

  useEffect(() => {
    setAction(initialAction);
    setComment('');
    setError(null);
  }, [leaveId, initialAction]);

  if (leaveId == null || !l) return null;

  const confirm = (): void => {
    const leave = { ...l, trail: [...l.trail] };
    if (action === 'Rejected' && !comment.trim()) {
      setError('A comment is required to reject.');
      return;
    }
    if (!canDecide(leave, user, db.users, isOverride)) {
      onToast('You cannot decide this request.');
      return;
    }
    if (leave.userId === user.id) {
      onToast('You cannot decide your own leave.');
      return;
    }
    const emp = db.users.find((u) => u.id === leave.userId);
    const step = leave.chain[Math.min(leave.stage, leave.chain.length - 1)];
    const stepName = stepLabel(step);
    const at = todayISO();

    if (action === 'Rejected') {
      leave.trail.push({ step, userId: user.id, name: user.name, title: user.title, action: 'Rejected', at, comment });
      leave.status = 'Rejected';
      leave.comment = comment;
      leave.decidedBy = user.id;
      leave.decidedAt = at;
      upsertLeave(leave);
      if (emp) {
        notify({
          userId: emp.id,
          title: `Rejected by ${user.name} (${user.title})`,
          body: `${leave.type} ${periodLabel(leave.start, leave.end)} was rejected.${comment ? ` Comment: ${comment}` : ''}`,
          actor: { id: user.id, name: user.name, title: user.title },
          link: { view: 'myapps', leaveId: leave.id },
        });
        if (emailOn && emp.email) {
          logEmail(emp.email, `Your ${leave.type} was Rejected`, `Hello ${emp.name}, your ${leave.type} (${periodLabel(leave.start, leave.end)}) was Rejected.${comment ? ` Comment: ${comment}` : ''} — JB Farms Limited`);
        }
      }
      appendRecord(user.name, `${isOverride ? 'HR override: ' : ''}Rejected leave #${leave.id} for ${emp?.name} (${leave.type} ${periodLabel(leave.start, leave.end)})`, `#${leave.id}`);
      onToast(`Request rejected — ${emp?.name}`);
      onClose();
      return;
    }

    const approverNow = stageApprover({ ...leave }, db.users);
    const actingOutOfStage = Boolean(isOverride) || user.role === 'HR_MANAGER' || user.isGM
      ? !approverNow || approverNow.id !== user.id
      : false;
    if (actingOutOfStage) {
      leave.trail.push({ step, userId: user.id, name: user.name, title: user.title, action: 'Approved', at, comment });
      leave.status = 'Approved';
      leave.stage = leave.chain.length;
      leave.comment = comment;
      leave.decidedBy = user.id;
      leave.decidedAt = at;
      upsertLeave(leave);
      const names = leave.trail.filter((t) => t.action === 'Approved').map((t) => `${t.name} (${stepLabel(t.step)})`).join(', ');
      if (emp) {
        notify({
          userId: emp.id,
          title: 'Fully approved',
          body: `${user.name} (${user.title}) gave final approval. Approved by: ${names || user.name}.`,
          actor: { id: user.id, name: user.name, title: user.title },
          link: { view: 'myapps', leaveId: leave.id },
        });
        if (emailOn && emp.email) {
          logEmail(emp.email, `Your ${leave.type} was Approved`, `Hello ${emp.name}, your ${leave.type} (${periodLabel(leave.start, leave.end)}) was Approved. — JB Farms Limited`);
        }
      }
      appendRecord(user.name, `HR override: Approved leave #${leave.id} for ${emp?.name} (${leave.type} ${periodLabel(leave.start, leave.end)})`, `#${leave.id}`);
      onToast(`Request approved — ${emp?.name}`);
      onClose();
      return;
    }

    leave.trail.push({ step, userId: user.id, name: user.name, title: user.title, action: 'Approved', at, comment });
    leave.comment = comment;
    leave.decidedBy = user.id;
    leave.decidedAt = at;
    leave.stage += 1;
    if (leave.stage >= leave.chain.length) {
      leave.status = 'Approved';
      leave.stage = leave.chain.length;
      const names = leave.trail.filter((t) => t.action === 'Approved').map((t) => `${t.name} (${stepLabel(t.step)})`).join(', ');
      if (emp) {
        notify({
          userId: emp.id,
          title: 'Fully approved',
          body: `${user.name} (${user.title}) gave final approval. Approved by: ${names}.`,
          actor: { id: user.id, name: user.name, title: user.title },
          link: { view: 'myapps', leaveId: leave.id },
        });
        if (emailOn && emp.email) {
          logEmail(emp.email, `Your ${leave.type} was Approved`, `Hello ${emp.name}, your ${leave.type} (${periodLabel(leave.start, leave.end)}) was Approved. — JB Farms Limited`);
        }
      }
      db.users
        .filter((u) => u.active && u.role === 'HR_OFFICER')
        .forEach((o) =>
          notify({
            userId: o.id,
            title: 'Ready to record/file',
            body: `${emp?.name} ${leave.type} fully approved. Ready to record and file.`,
            actor: { id: user.id, name: user.name, title: user.title },
            link: { view: 'allapps', leaveId: leave.id },
          }),
        );
      appendRecord(user.name, `Approved leave #${leave.id} for ${emp?.name} (${leave.type} ${periodLabel(leave.start, leave.end)}) — final`, `#${leave.id}`);
    } else {
      const next = stageApprover({ ...leave }, db.users);
      if (emp) {
        notify({
          userId: emp.id,
          title: `${stepName} approved your leave`,
          body: `${user.name} (${user.title}) approved your ${leave.type} ${periodLabel(leave.start, leave.end)}. Next: ${next ? `${next.name} (${next.title})` : 'HR'}.`,
          actor: { id: user.id, name: user.name, title: user.title },
          link: { view: 'myapps', leaveId: leave.id },
        });
      }
      if (next) {
        notify({
          userId: next.id,
          title: 'New leave request',
          body: `${emp?.name} applied for ${leave.type} ${periodLabel(leave.start, leave.end)}. ${user.name} (${user.title}) approved. Awaiting your approval.`,
          actor: { id: emp?.id ?? user.id, name: emp?.name ?? user.name, title: emp?.title ?? user.title },
          link: { view: 'approvals', leaveId: leave.id },
        });
        if (emailOn && next.email) {
          logEmail(next.email, 'Leave needs your approval', `${emp?.name} applied for ${leave.type} (${periodLabel(leave.start, leave.end)}). ${user.name} approved. Please review in JB Farms Leave Management.`);
        }
      }
      appendRecord(user.name, `Approved leave #${leave.id} for ${emp?.name} at ${stepName} stage (${leave.type} ${periodLabel(leave.start, leave.end)})`, `#${leave.id}`);
    }
    upsertLeave(leave);
    onToast(`Request approved — ${emp?.name}`);
    onClose();
  };

  return (
    <Dialog
      id="decideDlg"
      title={`${isOverride ? 'HR override: ' : ''}${action === 'Approved' ? 'Approve leave' : 'Reject leave'}`}
      open
      onClose={onClose}
    >
      <label className="f" style={{ marginTop: 14 }}>
        Comment <span id="decideHint" className="muted">{action === 'Rejected' ? '— required for rejection' : '(optional for approval)'}</span>
        <textarea name="comment" placeholder="Add a comment" value={comment} onChange={(e) => setComment(e.target.value)} />
      </label>
      <p id="decideErr" style={{ color: 'var(--red)', fontSize: 12.5, display: error ? 'block' : 'none' }}>
        {error ?? ''}
      </p>
      <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
        <button type="button" className={`btn${action === 'Approved' ? ' primary' : ' ghost'}`} onClick={() => setAction('Approved')}>
          Approve
        </button>
        <button type="button" className={`btn${action === 'Rejected' ? ' primary' : ' ghost'}`} onClick={() => setAction('Rejected')}>
          Reject
        </button>
      </div>
      <div className="row" style={{ justifyContent: 'flex-end', marginTop: 14 }}>
        <button type="button" className="btn ghost" onClick={onClose}>
          Cancel
        </button>
        <button type="button" className="btn primary" onClick={confirm}>
          Confirm
        </button>
      </div>
    </Dialog>
  );
}
