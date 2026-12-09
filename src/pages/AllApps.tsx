import { csvDownload, period, statusLabel } from '../lib/core';
import { useDb, userById, workingDays } from '../lib/db';
import { useHighlight } from '../components/highlight';
import { useUI } from '../state/ui';

// Organisation-wide application register with CSV export.
export function AllApps() {
  const db = useDb();
  const { setModal } = useUI();
  useHighlight('allapps');
  return (
    <section className="view active" id="view-allapps">
      <div className="card" style={{ padding: '18px 14px' }}>
        <div className="row" style={{ padding: '0 6px 10px', flexWrap: 'wrap' }}>
          <h2 style={{ fontSize: 15 }}>All applications (organisation)</h2>
          <button
            className="btn ghost"
            onClick={() => csvDownload(
              [['Employee', 'Email', 'Department', 'Type', 'Start', 'End', 'WorkingDays', 'Status', 'Reason', 'Comment'],
                ...db.leaves.map((l) => {
                  const u = userById(l.userId);
                  return [u?.name ?? '', u?.email ?? '', u?.dept ?? '', l.type, l.start, l.end, String(workingDays(l.start, l.end, u?.dept)), statusLabel(l.status), l.reason, l.comment];
                })],
              'jbfarms-all-applications.csv',
            )}
          >
            Export CSV
          </button>
        </div>
        <div id="allAppsMount">
          <div className="tablewrap">
            <table>
              <thead><tr><th>Employee</th><th>Dept</th><th>Type</th><th>Period</th><th>Days</th><th>Status</th><th /></tr></thead>
              <tbody>
                {db.leaves.map((l) => {
                  const u = userById(l.userId);
                  return (
                    <tr key={l.id} data-detail={l.id}>
                      <td>{u?.name || ''}</td>
                      <td>{u?.dept || ''}</td>
                      <td>{l.type}</td>
                      <td>{period(l)}</td>
                      <td>{workingDays(l.start, l.end, userById(l.userId)?.dept)}</td>
                      <td><span className={'status ' + l.status}>{statusLabel(l.status)}</span></td>
                      <td style={{ whiteSpace: 'nowrap' }}>
                        <button className="mini" data-detail={l.id} onClick={() => setModal({ name: 'detail', id: l.id })}>View</button>
                        {l.status === 'Approved' ? <button className="mini" data-letter={l.id} onClick={() => setModal({ name: 'letter', id: l.id })}>Letter</button> : null}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </section>
  );
}
