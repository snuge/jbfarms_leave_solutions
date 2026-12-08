import type { User } from '../types';
import { period, statusLabel, todayISO } from '../lib/core';
import { useDb, userById, workingDays } from '../lib/db';
import { cancelLeave } from '../lib/workflow';
import { useHighlight } from '../components/highlight';
import { useUI } from '../state/ui';

// My applications with progress, detail, letter and cancel actions.
export function MyApps({ user }: { user: User }) {
  const db = useDb();
  const { setModal, showView, toast } = useUI();
  useHighlight('myapps');
  const rows = db.leaves.filter((l) => l.userId === user.id).sort((a, b) => b.submit.localeCompare(a.submit));
  return (
    <section className="view active" id="view-myapps">
      <div className="card" style={{ padding: '18px 14px' }}>
        <div className="row" style={{ padding: '0 6px 10px' }}>
          <h2 style={{ fontSize: 15 }}>My Applications</h2>
          <button className="btn primary" onClick={() => showView('apply')}>+ New application</button>
        </div>
        <div className="tablewrap">
          <table style={{ minWidth: 820 }}>
            <thead><tr><th>Type</th><th>Period</th><th>Days</th><th>Reason</th><th>Status</th><th>Supervisor comment</th><th /></tr></thead>
            <tbody id="myTbody">
              {rows.map((l) => (
                <tr key={l.id} data-detail={l.id}>
                  <td>{l.type}</td>
                  <td>{period(l)}</td>
                  <td>{workingDays(l.start, l.end, userById(l.userId)?.dept)}</td>
                  <td><span className="reason">{l.reason}</span></td>
                  <td><span className={'status ' + l.status}>{statusLabel(l.status)}</span></td>
                  <td>{l.comment || '—'}</td>
                  <td style={{ whiteSpace: 'nowrap' }}>
                    <button className="mini" data-progress={l.id} onClick={() => setModal({ name: 'progress', id: l.id })}>Progress</button>
                    <button className="mini" data-detail={l.id} onClick={() => setModal({ name: 'detail', id: l.id })}>View</button>
                    {l.status === 'Approved' ? <button className="mini" data-letter={l.id} onClick={() => setModal({ name: 'letter', id: l.id })}>Letter</button> : null}
                    {l.status === 'Pending' ? <button className="mini" data-cancel={l.id} onClick={() => {
                      if (confirm('Cancel this leave request? If approved, the balance will be restored.')) toast(cancelLeave(l.id, user).message);
                    }}>Cancel</button> : null}
                    {l.status === 'Approved' && l.start > todayISO() ? <button className="mini" data-cancel={l.id} onClick={() => {
                      if (confirm('Cancel this leave request? If approved, the balance will be restored.')) toast(cancelLeave(l.id, user).message);
                    }}>Cancel</button> : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="muted" id="myEmpty" style={{ display: rows.length ? 'none' : 'block', padding: 14 }}>No applications yet.</p>
      </div>
    </section>
  );
}
