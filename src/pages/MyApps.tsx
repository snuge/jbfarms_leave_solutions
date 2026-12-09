import type { User } from '../types';
import { fmt, period, statusLabel, stepLabel, todayISO } from '../lib/core';
import { ensureChain, stageApprover, useDb, userById, workingDays } from '../lib/db';
import { cancelLeave } from '../lib/workflow';
import { useHighlight } from '../components/highlight';
import { useUI } from '../state/ui';

// My applications as visual status cards with inline approval chain progress.
export function MyApps({ user }: { user: User }) {
  const db = useDb();
  const { setModal, showView, toast } = useUI();
  useHighlight('myapps');
  const rows = db.leaves.filter((l) => l.userId === user.id).sort((a, b) => b.submit.localeCompare(a.submit));

  return (
    <section className="view active" id="view-myapps">
      <div className="page-head">
        <div>
          <h2>My Applications</h2>
          <p className="muted" style={{ margin: '2px 0 0' }}>{rows.length} total application{rows.length === 1 ? '' : 's'}</p>
        </div>
        <button className="btn primary" onClick={() => showView('apply')}>+ New application</button>
      </div>

      {!rows.length ? (
        <div className="card empty-panel" id="myEmpty">
          <strong>No applications yet</strong>
          <p className="muted" style={{ margin: '6px 0 14px' }}>Submit your first leave request to track its approval progress here.</p>
          <button className="btn primary" onClick={() => showView('apply')}>Apply for leave</button>
        </div>
      ) : (
        <div className="decision-grid" id="myTbody">
          {rows.map((l) => {
            ensureChain(l);
            const wd = workingDays(l.start, l.end, userById(l.userId)?.dept);
            const steps = ['Submitted', ...l.chain.map(stepLabel)];
            const doneSteps = l.status === 'Approved' ? steps.length : l.status === 'Pending' ? Math.min(steps.length, l.stage + 1) : 1;
            const pct = Math.round((doneSteps / Math.max(1, steps.length)) * 100);
            const holder = l.status === 'Pending' ? stageApprover(l) : null;
            return (
              <article className="card decision-card" key={l.id} data-detail={l.id}>
                <div className="dc-head">
                  <div>
                    <strong style={{ fontSize: 14.5, color: 'var(--ink)' }}>{l.type}</strong>
                    <div className="muted" style={{ marginTop: 2 }}>{period(l)} · {wd} working day{wd === 1 ? '' : 's'}</div>
                  </div>
                  <span className={'status ' + l.status}>{statusLabel(l.status)}</span>
                </div>

                <div className="app-progress">
                  <div className="row" style={{ marginBottom: 6 }}>
                    <span className="muted">
                      {l.status === 'Approved'
                        ? 'All approval stages complete'
                        : l.status === 'Pending' && holder
                          ? `Awaiting ${holder.name} (${holder.title})`
                          : `Submitted ${fmt(l.submit)}`}
                    </span>
                    <strong style={{ fontSize: 11.5, color: 'var(--ink)' }}>{pct}%</strong>
                  </div>
                  <div className="balbar" style={{ margin: 0 }}>
                    <i style={{ width: `${pct}%`, background: l.status === 'Rejected' ? 'var(--red)' : '#16a34a' }} />
                  </div>
                </div>

                <p className="dc-reason">{l.reason || '—'}</p>
                {l.comment ? <p className="muted" style={{ margin: 0 }}>Note: {l.comment}</p> : null}

                <div className="dc-foot">
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    <button className="btn ghost" data-progress={l.id} onClick={() => setModal({ name: 'progress', id: l.id })}>Progress</button>
                    <button className="mini" data-detail={l.id} onClick={() => setModal({ name: 'detail', id: l.id })}>View</button>
                    {l.status === 'Approved' ? (
                      <button className="btn primary" data-letter={l.id} onClick={() => setModal({ name: 'letter', id: l.id })}>Leave letter</button>
                    ) : null}
                  </div>
                  {(l.status === 'Pending' || (l.status === 'Approved' && l.start > todayISO())) ? (
                    <button
                      className="mini"
                      style={{ color: 'var(--red)' }}
                      data-cancel={l.id}
                      onClick={() => {
                        if (confirm('Cancel this leave request? If approved, the balance will be restored.')) toast(cancelLeave(l.id, user).message);
                      }}
                    >
                      Cancel
                    </button>
                  ) : null}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
