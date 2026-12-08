import { useState } from 'react';
import { Dialog } from '../components/Modal.tsx';
import { countWorkingDays, periodLabel, todayISO } from '../lib/dates.ts';
import { stageApprover } from '../policy/approvalChain.ts';
import { statusLabel } from '../lib/status.ts';
import { useDb } from '../store/DbContext.tsx';
import type { Database, User } from '../store/types.ts';

/** Exact v13 My Applications table with Progress/View/Letter/Cancel actions. */
export function MyApplicationsPage({
  db,
  user,
  onDetail,
  onProgress,
  onToast,
}: {
  db: Database;
  user: User;
  onDetail: (id: number) => void;
  onProgress: (id: number) => void;
  onToast: (m: string) => void;
}): JSX.Element {
  const api = useDb();
  const [docId, setDocId] = useState<number | null>(null);
  const holidays = new Set(db.holidays.map((h) => h.date));
  const rows = db.leaves.filter((l) => l.userId === user.id).sort((a, b) => (a.submit < b.submit ? -1 : 1));
  const doc = docId != null ? (db.leaves.find((x) => x.id === docId) ?? null) : null;

  const cancelLeave = (id: number): void => {
    const l = db.leaves.find((x) => x.id === id);
    if (!l || !['Pending', 'Approved'].includes(l.status)) return;
    if (!window.confirm('Cancel this leave request? If approved, the balance will be restored.')) return;
    const was = l.status;
    api.update((d) => {
      const t = d.leaves.find((x) => x.id === id);
      if (t) t.status = 'Cancelled';
    });
    api.appendRecord(user.name, `Cancelled leave #${id} (${was} → Cancelled)`, `#${id}`);
    const ap = stageApprover({ ...l }, db.users);
    if (ap) {
      api.notify({
        userId: ap.id,
        title: 'Leave cancelled',
        body: `${user.name} cancelled ${l.type} ${periodLabel(l.start, l.end)}.`,
        actor: { id: user.id, name: user.name, title: user.title },
        link: { view: 'approvals', leaveId: l.id },
      });
    }
    onToast('Leave cancelled. Balance derived from records, so it is restored automatically.');
  };

  const openDoc = (id: number): void => {
    const l = db.leaves.find((x) => x.id === id);
    if (!l || !l.doc) return;
    api.appendRecord(user.name, `Viewed document on leave #${id} (${l.doc})`, `#${id}`);
    setDocId(id);
  };

  return (
    <div className="card" style={{ padding: '18px 14px' }}>
      <div className="row" style={{ padding: '0 6px 10px' }}>
        <h2 style={{ fontSize: 15 }}>My Applications</h2>
        <button type="button" className="btn primary" id="myNewBtn" onClick={() => onToast('Use Apply for Leave to start a new application.')}>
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
                <td>{periodLabel(l.start, l.end)}</td>
                <td>{countWorkingDays(l.start, l.end, user.dept, holidays)}</td>
                <td>
                  <span className="reason">{l.reason}</span>
                </td>
                <td>
                  <span className={`status ${l.status}`}>{statusLabel(l.status)}</span>
                </td>
                <td>{l.comment || '—'}</td>
                <td style={{ whiteSpace: 'nowrap' }}>
                  <button type="button" className="mini" data-progress={l.id} onClick={() => onProgress(l.id)}>
                    Progress
                  </button>
                  <button type="button" className="mini" data-detail={l.id} onClick={() => onDetail(l.id)}>
                    View
                  </button>
                  {l.doc ? (
                    <button type="button" className="mini" data-opendoc={l.id} onClick={() => openDoc(l.id)}>
                      Doc
                    </button>
                  ) : null}
                  {l.status === 'Approved' ? (
                    <button type="button" className="mini" data-letter={l.id} onClick={() => onDetail(l.id)}>
                      Letter
                    </button>
                  ) : null}
                  {l.status === 'Pending' || (l.status === 'Approved' && l.start > todayISO()) ? (
                    <button type="button" className="mini" data-cancel={l.id} onClick={() => cancelLeave(l.id)}>
                      Cancel
                    </button>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="muted" id="myEmpty" style={{ display: rows.length ? 'none' : 'block', padding: 14 }}>
        No applications yet.
      </p>
      <Dialog id="docDlg" title="Supporting document" open={docId != null} onClose={() => setDocId(null)}>
        <div id="docBody" style={{ marginTop: 12 }}>
          {doc && doc.docData ? (
            /\.pdf$/i.test(doc.doc) ? (
              <iframe src={doc.docData} title="Supporting document" style={{ width: '100%', height: '60vh', border: 0, borderRadius: 12 }} />
            ) : (
              <img src={doc.docData} alt="Supporting document" style={{ maxWidth: '100%', borderRadius: 12 }} />
            )
          ) : (
            <p className="muted">
              {doc?.doc ?? ''} — preview is available after the file is re-attached with a stored copy.
            </p>
          )}
        </div>
      </Dialog>
    </div>
  );
}
