import { useState } from 'react';
import { countWorkingDays } from '../lib/dates.ts';
import { periodLabel } from '../lib/dates.ts';
import { statusLabel } from '../lib/status.ts';
import type { Database, User } from '../store/types.ts';

function scopeIds(user: User, users: Database['users']): number[] {
  if (user.isGM || user.role === 'HR_MANAGER' || user.role === 'HR_OFFICER') return users.map((u) => u.id);
  if (user.role === 'MANAGER') return users.filter((u) => u.dept === user.dept || u.id === user.id).map((u) => u.id);
  if (user.role === 'SUPERVISOR') return users.filter((u) => u.supervisorId === user.id || u.id === user.id).map((u) => u.id);
  return [user.id];
}

/** Exact v13 team history with employee/status/date filters. */
export function TeamPage({ db, user }: { db: Database; user: User }): JSX.Element {
  const ids = scopeIds(user, db.users);
  const [emp, setEmp] = useState('');
  const [sf, setSf] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');

  let rows = db.leaves.filter((l) => ids.includes(l.userId));
  if (emp) rows = rows.filter((l) => l.userId === Number(emp));
  if (sf) rows = rows.filter((l) => l.status === sf);
  if (from) rows = rows.filter((l) => l.end >= from);
  if (to) rows = rows.filter((l) => l.start <= to);

  return (
    <div className="card" style={{ padding: '18px 14px' }}>
      <div className="row" style={{ padding: '0 6px 10px', flexWrap: 'wrap' }}>
        <h2 style={{ fontSize: 15 }}>Team leave history</h2>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <select className="sel" id="teamEmpFilter" value={emp} onChange={(e) => setEmp(e.target.value)}>
            <option value="">All employees</option>
            {db.users.filter((u) => ids.includes(u.id)).map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
              </option>
            ))}
          </select>
          <select className="sel" id="teamStatusFilter" value={sf} onChange={(e) => setSf(e.target.value)}>
            <option value="">All status</option>
            <option>Approved</option>
            <option>Pending</option>
            <option>Rejected</option>
            <option>Cancelled</option>
          </select>
          <input type="date" id="teamFrom" value={from} onChange={(e) => setFrom(e.target.value)} style={{ border: '1px solid #dbe7e0', borderRadius: 8, padding: 6 }} />
          <input type="date" id="teamTo" value={to} onChange={(e) => setTo(e.target.value)} style={{ border: '1px solid #dbe7e0', borderRadius: 8, padding: 6 }} />
        </div>
      </div>
      <div className="tablewrap">
        <table style={{ minWidth: 820 }}>
          <thead>
            <tr>
              <th>Employee</th>
              <th>Type</th>
              <th>Period</th>
              <th>Days</th>
              <th>Status</th>
              <th>Comment</th>
            </tr>
          </thead>
          <tbody id="teamTbody">
            {rows.map((l) => (
              <tr key={l.id}>
                <td>{db.users.find((u) => u.id === l.userId)?.name}</td>
                <td>{l.type}</td>
                <td>{periodLabel(l.start, l.end)}</td>
                <td>{countWorkingDays(l.start, l.end, db.users.find((u) => u.id === l.userId)?.dept, new Set(db.holidays.map((h) => h.date)))}</td>
                <td>
                  <span className={`status ${l.status}`}>{statusLabel(l.status)}</span>
                </td>
                <td>{l.comment || '—'}</td>
              </tr>
            ))}
            {rows.length === 0 ? (
              <tr>
                <td colSpan={6} className="muted">
                  No team leave matches.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </div>
  );
}
