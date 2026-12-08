// Port of js/pages/approvals.js — approvals queue.
import { useApp } from '../app/store';
import { initials } from '../lib/avatar';
import { awaitingLabel, canDecide } from '../lib/workflow';
import { period, userById, workingDays } from '../lib/utils';

export default function Approvals() {
  const { db, currentUser, openDialog } = useApp();
  if (!currentUser) return null;
  const rows = db.leaves.filter((l) => l.status === 'Pending' && canDecide(db, l, currentUser));
  return (
    <>
      <div className="card" style={{ padding: '18px 14px' }}>
        <h2 style={{ fontSize: 15, padding: '0 6px 10px' }}>Pending approvals</h2>
        <div className="tablewrap">
          <table style={{ minWidth: 860 }}>
            <thead>
              <tr>
                <th>Employee</th>
                <th>Type</th>
                <th>Period</th>
                <th>Days</th>
                <th>Reason</th>
                <th>Document</th>
                <th />
              </tr>
            </thead>
            <tbody id="apprTbody">
              {rows.map((l) => {
                const u = userById(db, l.userId);
                return (
                  <tr key={l.id}>
                    <td>
                      <div className="who">
                        <div className="avatar" style={{ width: 34, height: 34, fontSize: 11 }}>
                          {initials(u?.name || '?')}
                        </div>
                        <div>
                          <strong>{u?.name || ''}</strong>
                          <small>{u?.dept || ''}</small>
                        </div>
                      </div>
                    </td>
                    <td>
                      {l.type}
                      <br />
                      <span className="chip">{awaitingLabel(db, l)}</span>
                    </td>
                    <td>{period(l)}</td>
                    <td>{workingDays(db, l.start, l.end, userById(db, l.userId)?.dept)}</td>
                    <td>
                      <span className="reason">{l.reason}</span>
                    </td>
                    <td>{l.doc ? <span className="chip">{l.doc}</span> : '—'}</td>
                    <td>
                      <button className="approveBtn" onClick={() => openDialog({ name: 'decide', leaveId: l.id, action: 'Approved' })}>
                        Approve
                      </button>
                      <button className="xbtn" onClick={() => openDialog({ name: 'decide', leaveId: l.id, action: 'Rejected' })}>
                        ✕
                      </button>{' '}
                      <button className="mini" data-detail={l.id} onClick={() => openDialog({ name: 'detail', leaveId: l.id })}>
                        View
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="muted" id="apprEmpty" style={{ display: rows.length ? 'none' : 'block', padding: 14 }}>
          No pending requests for your team.
        </p>
      </div>
    </>
  );
}
