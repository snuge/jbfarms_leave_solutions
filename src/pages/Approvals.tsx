import type { User } from '../types';
import { period } from '../lib/core';
import { canDecide, useDb, userById, workingDays } from '../lib/db';
import { awaitingLabel } from '../lib/workflow';
import { Avatar } from '../components/Avatar';
import { useHighlight } from '../components/highlight';
import { useUI } from '../state/ui';

// Pending approvals queue for the signed-in approver.
export function Approvals({ user }: { user: User }) {
  const db = useDb();
  const { setModal } = useUI();
  useHighlight('approvals');
  const rows = db.leaves.filter((l) => l.status === 'Pending' && canDecide(l, user));
  return (
    <section className="view active" id="view-approvals">
      <div className="card" style={{ padding: '18px 14px' }}>
        <h2 style={{ fontSize: 15, padding: '0 6px 10px' }}>Pending approvals</h2>
        <div className="tablewrap">
          <table style={{ minWidth: 860 }}>
            <thead><tr><th>Employee</th><th>Type</th><th>Period</th><th>Days</th><th>Reason</th><th>Document</th><th /></tr></thead>
            <tbody id="apprTbody">
              {rows.map((l) => {
                const u = userById(l.userId);
                return (
                  <tr key={l.id} data-detail={l.id}>
                    <td><div className="who"><Avatar name={u?.name || '?'} photo={u?.photo} size={34} fontSize={11} /><div><strong>{u?.name || ''}</strong><small>{u?.dept || ''}</small></div></div></td>
                    <td>{l.type}<br /><span className="chip">{awaitingLabel(l)}</span></td>
                    <td>{period(l)}</td>
                    <td>{workingDays(l.start, l.end, userById(l.userId)?.dept)}</td>
                    <td><span className="reason">{l.reason}</span></td>
                    <td>{l.doc ? <button type="button" className="mini" onClick={() => setModal({ name: 'doc', id: l.id })}>{l.doc}</button> : '—'}</td>
                    <td>
                      <button className="approveBtn" data-approve={l.id} onClick={() => setModal({ name: 'decide', id: l.id, action: 'Approved', override: false })}>Approve</button>
                      <button className="xbtn" data-reject={l.id} onClick={() => setModal({ name: 'decide', id: l.id, action: 'Rejected', override: false })}>✕</button>{' '}
                      <button className="mini" data-detail={l.id} onClick={() => setModal({ name: 'detail', id: l.id })}>View</button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="muted" id="apprEmpty" style={{ display: rows.length ? 'none' : 'block', padding: 14 }}>No pending requests for your team.</p>
      </div>
    </section>
  );
}
