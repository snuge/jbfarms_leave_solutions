import { Dialog } from './Modal.tsx';
import { formatDate } from '../lib/dates.ts';
import { periodLabel } from '../lib/dates.ts';
import { stepLabel } from '../policy/approvalChain.ts';
import { statusLabel } from '../lib/status.ts';
import { useDb } from '../store/DbContext.tsx';

/** Exact v13 approval-progress dialog body with full state handling. */
export function ProgressDialog({
  leaveId,
  onClose,
}: {
  leaveId: number | null;
  onClose: () => void;
}): JSX.Element | null {
  const { db } = useDb();
  const l = leaveId != null ? (db.leaves.find((x) => x.id === leaveId) ?? null) : null;
  const open = leaveId != null && l != null;

  return (
    <Dialog id="progressDlg" title="Approval progress" open={open} onClose={onClose}>
      {l
        ? (() => {
            const u = db.users.find((x) => x.id === l.userId);
            const steps = ['Submitted', ...l.chain.map(stepLabel)];
            const stateAt = (i: number): string => {
              if (l.status === 'Cancelled') return i === 0 ? 'done' : 'skipped';
              if (l.status === 'Rejected') {
                const rej = [...l.trail].reverse().find((t) => t.action === 'Rejected');
                const rStep = rej ? l.chain.indexOf(rej.step) : -1;
                if (i === 0) return 'done';
                if (rStep >= 0) {
                  if (i - 1 < rStep) return 'done';
                  if (i - 1 === rStep) return 'rejected';
                  return 'skipped';
                }
                return i === 1 ? 'rejected' : 'skipped';
              }
              if (l.status === 'Approved') return 'done';
              if (i === 0) return 'done';
              if (i - 1 < l.stage) return 'done';
              if (i - 1 === l.stage) return 'current';
              return 'waiting';
            };
            const doneCount = steps.filter((_, i) => stateAt(i) === 'done').length;
            const pct = l.status === 'Approved' ? 100 : Math.round((doneCount / Math.max(1, steps.length)) * 100);
            const holder = (() => {
              if (l.status !== 'Pending') {
                if (l.status === 'Approved') return 'Fully approved';
                return l.status;
              }
              for (let i = l.stage; i < l.chain.length; i++) {
                const step = l.chain[i];
                const applicant = db.users.find((x) => x.id === l.userId);
                if (!applicant) break;
                const found =
                  step === 'SUPERVISOR'
                    ? db.users.find((x) => x.id === applicant.supervisorId)
                    : step === 'MANAGER'
                      ? db.users.find((x) => x.active && x.role === 'MANAGER' && !x.isGM && x.dept === applicant.dept)
                      : step === 'HR_MANAGER'
                        ? db.users.find((x) => x.active && x.role === 'HR_MANAGER')
                        : db.users.find((x) => x.active && x.isGM);
                if (found && found.id !== l.userId) return `${found.name} (${found.title || stepLabel(step)})`;
              }
              return '—';
            })();
            const rej = [...l.trail].reverse().find((t) => t.action === 'Rejected');
            return (
              <>
                <p className="muted">
                  {u?.name} • {l.type} • {periodLabel(l.start, l.end)}
                </p>
                <div className="balbar" style={{ margin: '12px 0' }}>
                  <i style={{ width: `${pct}%` }} />
                </div>
                <p style={{ fontSize: 13, margin: '0 0 12px' }}>
                  <b>Currently with:</b> {holder}
                </p>
                <div className="ptrack">
                  {steps.map((s, i) => {
                    const st = stateAt(i);
                    return (
                      <div key={i} className={`pstep ${st}`}>
                        <span className="pdot">{st === 'done' ? '✓' : i + 1}</span>
                        <span>{s}</span>
                      </div>
                    );
                  })}
                </div>
                {rej ? (
                  <p style={{ fontSize: 12.5, marginTop: 12 }}>
                    <b>Rejected by {rej.name}</b>
                    {rej.comment ? ` — ${rej.comment}` : ''}
                  </p>
                ) : null}
                <div className="timeline">
                  {(l.trail ?? []).map((t, i) => (
                    <div key={i}>
                      <b>{stepLabel(t.step)}</b> — {t.action} by {t.name}
                      {t.at ? ` • ${formatDate(t.at)}` : ''}
                      {t.comment ? ` • ${t.comment}` : ''}
                    </div>
                  ))}
                  {(l.trail ?? []).length === 0 ? <div>Submitted, awaiting first approver.</div> : null}
                </div>
                <p className="muted" style={{ marginTop: 8 }}>
                  Status: {statusLabel(l.status)}
                </p>
              </>
            );
          })()
        : null}
    </Dialog>
  );
}
