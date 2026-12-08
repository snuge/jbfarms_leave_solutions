import { useState } from 'react';
import { DecideDialog } from './DecideDialog.tsx';
import { canViewDoc } from '../lib/docs.ts';
import { countWorkingDays, formatDate, periodLabel } from '../lib/dates.ts';
import { stepLabel } from '../policy/approvalChain.ts';
import { statusLabel } from '../lib/status.ts';
import { letterFor } from '../pages/LettersPage.tsx';
import { useDb } from '../store/DbContext.tsx';
import type { User } from '../store/types.ts';

/** Exact v13 application-detail body (rendered inside the shared #detailDlg). */
export function DetailBody({
  user,
  leaveId,
  onProgress,
  onToast,
}: {
  user: User;
  leaveId: number;
  onProgress: (id: number) => void;
  onToast: (m: string) => void;
}): JSX.Element | null {
  const { db, appendRecord } = useDb();
  const [override, setOverride] = useState(false);
  const l = db.leaves.find((x) => x.id === leaveId) ?? null;
  if (!l) return null;

  const viewDoc = (): void => {
    if (!l || !l.doc) return;
    appendRecord(user.name, `Viewed document on leave #${l.id} (${l.doc})`, `#${l.id}`);
    if (!l.docData) {
      onToast('No stored copy for this file.');
      return;
    }
    const a = document.createElement('a');
    a.href = l.docData;
    a.download = l.doc;
    a.target = '_blank';
    a.click();
  };

  const openLetter = (): void => {
    if (!l) return;
    const { html } = letterFor(db, l);
    const body = document.getElementById('letterBody');
    const root = document.getElementById('printRoot');
    if (body) body.innerHTML = html;
    if (root) root.innerHTML = html;
    onToast('Letter ready in the Letters view — use Print / Save PDF.');
  };

  return (
    <>
      {l
        ? (() => {
              const u = db.users.find((x) => x.id === l.userId);
              const decider = l.decidedBy != null ? db.users.find((x) => x.id === l.decidedBy) : null;
              const holidays = new Set(db.holidays.map((h) => h.date));
              const routed = (() => {
                if (l.status !== 'Pending') return '—';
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
                  if (found && found.id !== l.userId) return found.name;
                }
                return '—';
              })();
              const awaiting =
                l.status === 'Pending'
                  ? `Awaiting ${stepLabel(l.chain[Math.min(l.stage, l.chain.length - 1)])}`
                  : statusLabel(l.status);
              return (
                <>
                  <div style={{ display: 'grid', gap: 14, marginTop: 14, lineHeight: 1.6 }}>
                    <span>
                      <b>{u?.name}</b> • <span className={`status ${l.status}`}>{statusLabel(l.status)}</span>
                    </span>
                    <span className="muted">
                      {periodLabel(l.start, l.end)} · {countWorkingDays(l.start, l.end, u?.dept, holidays)} working day(s) · Submitted{' '}
                      {formatDate(l.submit)}
                    </span>
                    <span>Reason: {l.reason}</span>
                    {l.doc && canViewDoc(l, user, db.users) ? (
                      <span>
                        Document:{' '}
                        <button type="button" className="mini" data-opendoc={l.id} style={{ cursor: 'pointer' }} onClick={viewDoc}>
                          {l.doc}
                        </button>
                      </span>
                    ) : null}
                    {l.comment ? <span>Decision comment: {l.comment}</span> : null}
                    {decider ? (
                      <span className="muted">
                        Decided by {decider.name} on {l.decidedAt ? formatDate(l.decidedAt) : ''}
                      </span>
                    ) : null}
                  </div>
                  <div className="timeline">
                    <div>
                      <b>Submitted</b> — {formatDate(l.submit)} by {u?.name}
                    </div>
                    <div>
                      <b>Routed to</b> — {routed}
                    </div>
                    <div>
                      <b>{awaiting}</b>
                      {l.decidedAt ? ` — ${formatDate(l.decidedAt)}` : ''}
                      {l.comment ? ` • ${l.comment}` : ''}
                    </div>
                    <div>
                      <b>Progress</b> —{' '}
                      {(l.trail ?? []).map((t) => `${stepLabel(t.step)}: ${t.action} by ${t.name}`).join(' → ') ||
                        'Submitted, awaiting first approver'}
                    </div>
                  </div>
                  <div style={{ marginTop: 12, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <button type="button" className="mini" onClick={() => onProgress(l.id)}>
                      Progress
                    </button>
                    {l.status === 'Approved' ? (
                      <button type="button" className="btn primary" style={{ cursor: 'pointer' }} onClick={openLetter}>
                        Leave letter
                      </button>
                    ) : null}
                  </div>
                  {(user.role === 'HR_MANAGER' || user.isGM) && l.status === 'Pending' ? (
                    <div style={{ marginTop: 14, display: 'flex', gap: 8 }}>
                      <button type="button" className="btn ghost" onClick={() => setOverride(true)}>
                        HR override decision
                      </button>
                    </div>
                  ) : null}
                </>
              );
            })()
          : null}
      {l ? (
        <DecideDialog
          user={user}
          leaveId={override ? l.id : null}
          initialAction="Approved"
          isOverride
          onClose={() => setOverride(false)}
          onToast={onToast}
        />
      ) : null}
    </>
  );
}
