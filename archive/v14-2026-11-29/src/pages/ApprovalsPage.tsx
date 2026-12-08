import { useState } from 'react';
import { DecideDialog } from '../components/DecideDialog.tsx';
import { countWorkingDays } from '../lib/dates.ts';
import { periodLabel } from '../lib/dates.ts';
import { canDecide, awaitingLabel } from '../policy/approvalChain.ts';
import type { Database, User } from '../store/types.ts';

function initials(name: string): string {
  return name.split(/\s+/).map((p) => p[0]).filter(Boolean).slice(0, 2).join('').toUpperCase();
}

/** Exact v13 approvals queue. */
export function ApprovalsPage({
  db,
  user,
  onDetail,
  onToast,
}: {
  db: Database;
  user: User;
  onDetail: (id: number) => void;
  onToast: (m: string) => void;
}): JSX.Element {
  const holidays = new Set(db.holidays.map((h) => h.date));
  const [decide, setDecide] = useState<{ id: number; action: 'Approved' | 'Rejected' } | null>(null);
  const rows = db.leaves.filter((l) => l.status === 'Pending' && canDecide({ ...l }, user, db.users));

  return (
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
              const u = db.users.find((x) => x.id === l.userId);
              return (
                <tr key={l.id}>
                  <td>
                    <div className="who">
                      <div className="avatar" style={{ width: 34, height: 34, fontSize: 11 }}>
                        {initials(u?.name ?? '?')}
                      </div>
                      <div>
                        <strong>{u?.name}</strong>
                        <small>{u?.dept}</small>
                      </div>
                    </div>
                  </td>
                  <td>
                    {l.type}
                    <br />
                    <span className="chip">{awaitingLabel(l)}</span>
                  </td>
                  <td>{periodLabel(l.start, l.end)}</td>
                  <td>{countWorkingDays(l.start, l.end, u?.dept, holidays)}</td>
                  <td>
                    <span className="reason">{l.reason}</span>
                  </td>
                  <td>{l.doc ? <span className="chip">{l.doc}</span> : '—'}</td>
                  <td>
                    <button type="button" className="approveBtn" data-approve={l.id} onClick={() => setDecide({ id: l.id, action: 'Approved' })}>
                      Approve
                    </button>
                    <button type="button" className="xbtn" data-reject={l.id} title="Reject" onClick={() => setDecide({ id: l.id, action: 'Rejected' })}>
                      ✕
                    </button>{' '}
                    <button type="button" className="mini" data-detail={l.id} onClick={() => onDetail(l.id)}>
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
      {decide ? (
        <DecideDialog
          user={user}
          leaveId={decide.id}
          initialAction={decide.action}
          onClose={() => setDecide(null)}
          onToast={onToast}
        />
      ) : null}
    </div>
  );
}

