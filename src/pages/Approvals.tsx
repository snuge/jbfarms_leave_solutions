import type { User } from '../types';
import { fmt, period } from '../lib/core';
import { canDecide, useDb, userById, workingDays } from '../lib/db';
import { awaitingLabel } from '../lib/workflow';
import { Avatar } from '../components/Avatar';
import { useHighlight } from '../components/highlight';
import { useUI } from '../state/ui';

// Pending approvals queue presented as scannable decision cards.
export function Approvals({ user }: { user: User }) {
  const db = useDb();
  const { setModal } = useUI();
  useHighlight('approvals');
  const rows = db.leaves
    .filter((l) => l.status === 'Pending' && canDecide(l, user))
    .sort((a, b) => a.submit.localeCompare(b.submit));

  return (
    <section className="view active" id="view-approvals">
      <div className="page-head">
        <div>
          <h2>Pending approvals</h2>
          <p className="muted" style={{ margin: '2px 0 0' }}>
            {rows.length} request{rows.length === 1 ? '' : 's'} waiting for your decision
          </p>
        </div>
      </div>

      {!rows.length ? (
        <div className="card empty-panel">
          <strong>All caught up</strong>
          <p className="muted" style={{ margin: '6px 0 0' }}>There are no pending leave requests waiting for your review.</p>
        </div>
      ) : (
        <div className="decision-grid" id="apprTbody">
          {rows.map((l) => {
            const u = userById(l.userId);
            const wd = workingDays(l.start, l.end, u?.dept);
            return (
              <article className="card decision-card" key={l.id} data-detail={l.id}>
                <div className="dc-head">
                  <div className="who">
                    <Avatar name={u?.name || '?'} photo={u?.photo} size={38} fontSize={12} />
                    <div>
                      <strong>{u?.name || ''}</strong>
                      <small>{u?.title || ''} · {u?.dept || ''}</small>
                    </div>
                  </div>
                  <span className="sky-badge amber">{awaitingLabel(l)}</span>
                </div>

                <div className="dc-meta">
                  <div>
                    <span className="muted">Leave type</span>
                    <strong>{l.type}</strong>
                  </div>
                  <div>
                    <span className="muted">Period</span>
                    <strong>{period(l)} ({wd}d)</strong>
                  </div>
                  <div>
                    <span className="muted">Submitted</span>
                    <strong>{fmt(l.submit)}</strong>
                  </div>
                </div>

                <p className="dc-reason">{l.reason || 'No reason provided.'}</p>

                <div className="dc-foot">
                  <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                    {l.doc ? (
                      <button type="button" className="doc-pill" onClick={() => setModal({ name: 'doc', id: l.id })}>
                        📎 {l.doc}
                      </button>
                    ) : null}
                    <button className="mini" data-detail={l.id} onClick={() => setModal({ name: 'detail', id: l.id })}>Details</button>
                  </div>
                  <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                    <button
                      className="btn ghost"
                      data-reject={l.id}
                      onClick={() => setModal({ name: 'decide', id: l.id, action: 'Rejected', override: false })}
                    >
                      Reject
                    </button>
                    <button
                      className="btn primary"
                      data-approve={l.id}
                      onClick={() => setModal({ name: 'decide', id: l.id, action: 'Approved', override: false })}
                    >
                      Approve
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
