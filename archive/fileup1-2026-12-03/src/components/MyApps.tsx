// Port of js/pages/myapps.js (list) — progress dialog content lives in Dialogs.
import { useApp } from '../app/store';
import { statusLabel } from '../lib/icons';
import { cancelLeaveRecord } from '../lib/store';
import { period, userById, workingDays } from '../lib/utils';
import { todayISO } from '../lib/dates';

export default function MyApps() {
  const { db, currentUser, openDialog, commit, toast, showView } = useApp();
  if (!currentUser) return null;
  const rows = db.leaves.filter((l) => l.userId === currentUser.id).sort((a, b) => b.submit.localeCompare(a.submit));
  return (
    <>
      <div className="card" style={{ padding: '18px 14px' }}>
        <div className="row" style={{ padding: '0 6px 10px' }}>
          <h2 style={{ fontSize: 15 }}>My Applications</h2>
          <button className="btn primary" id="myNewBtn" onClick={() => showView('apply')}>
            + New application
          </button>
        </div>
        <div className="tablewrap">
          <table style={{ minWidth: 820 }}>
            <thead>
              <tr>
                <th>Type</th>
                <th>Period</th>
                <th>Days</th>
                <th>Reason</th>
                <th>Status</th>
                <th>Supervisor comment</th>
                <th />
              </tr>
            </thead>
            <tbody id="myTbody">
              {rows.map((l) => (
                <tr key={l.id}>
                  <td>{l.type}</td>
                  <td>{period(l)}</td>
                  <td>{workingDays(db, l.start, l.end, userById(db, l.userId)?.dept)}</td>
                  <td>
                    <span className="reason">{l.reason}</span>
                  </td>
                  <td>
                    <span className={'status ' + l.status}>{statusLabel(l.status)}</span>
                  </td>
                  <td>{l.comment || '—'}</td>
                  <td style={{ whiteSpace: 'nowrap' }}>
                    <button className="mini" onClick={() => openDialog({ name: 'progress', leaveId: l.id })}>
                      Progress
                    </button>
                    <button className="mini" data-detail={l.id} onClick={() => openDialog({ name: 'detail', leaveId: l.id })}>
                      View
                    </button>
                    {l.status === 'Approved' ? (
                      <button className="mini" onClick={() => openDialog({ name: 'letter', leaveId: l.id })}>
                        Letter
                      </button>
                    ) : null}
                    {l.status === 'Pending' ? (
                      <button
                        className="mini"
                        onClick={() => {
                          if (!window.confirm('Cancel this leave request? If approved, the balance will be restored.')) return;
                          commit((d) => {
                            cancelLeaveRecord(d, currentUser.name, l.id);
                          });
                          toast('Leave cancelled. Balance derived from records, so it is restored automatically.');
                        }}
                      >
                        Cancel
                      </button>
                    ) : null}
                    {l.status === 'Approved' && l.start > todayISO() ? (
                      <button
                        className="mini"
                        onClick={() => {
                          if (!window.confirm('Cancel this leave request? If approved, the balance will be restored.')) return;
                          commit((d) => {
                            cancelLeaveRecord(d, currentUser.name, l.id);
                          });
                          toast('Leave cancelled. Balance derived from records, so it is restored automatically.');
                        }}
                      >
                        Cancel
                      </button>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="muted" id="myEmpty" style={{ display: rows.length ? 'none' : 'block', padding: '14px' }}>
          No applications yet.
        </p>
      </div>
    </>
  );
}
