import { useState } from 'react';
import type { User } from '../types';
import { period, statusLabel } from '../lib/core';
import { scopeFor, useDb, userById, workingDays } from '../lib/db';
import { useHighlight } from '../components/highlight';

// Team leave history with employee, status and date filters.
export function Team({ user }: { user: User }) {
  const db = useDb();
  useHighlight('team');
  const teamIds = scopeFor(user);
  const [emp, setEmp] = useState('');
  const [sf, setSf] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  let rows = db.leaves.filter((l) => teamIds.includes(l.userId));
  if (emp) rows = rows.filter((l) => l.userId === +emp);
  if (sf) rows = rows.filter((l) => l.status === sf);
  if (from) rows = rows.filter((l) => l.end >= from);
  if (to) rows = rows.filter((l) => l.start <= to);
  return (
    <section className="view active" id="view-team">
      <div className="card" style={{ padding: '18px 14px' }}>
        <div className="row" style={{ padding: '0 6px 10px', flexWrap: 'wrap' }}>
          <h2 style={{ fontSize: 15 }}>Team leave history</h2>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <select className="sel" id="teamEmpFilter" value={emp} onChange={(e) => setEmp(e.target.value)}>
              <option value="">All employees</option>
              {db.users.filter((u) => teamIds.includes(u.id)).map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select>
            <select className="sel" id="teamStatusFilter" value={sf} onChange={(e) => setSf(e.target.value)}>
              <option value="">All status</option><option>Approved</option><option>Pending</option><option>Rejected</option><option>Cancelled</option>
            </select>
            <input type="date" id="teamFrom" value={from} onChange={(e) => setFrom(e.target.value)} style={{ border: '1px solid #dbe7e0', borderRadius: 8, padding: 6 }} />
            <input type="date" id="teamTo" value={to} onChange={(e) => setTo(e.target.value)} style={{ border: '1px solid #dbe7e0', borderRadius: 8, padding: 6 }} />
          </div>
        </div>
        <div className="tablewrap">
          <table style={{ minWidth: 820 }}>
            <thead><tr><th>Employee</th><th>Type</th><th>Period</th><th>Days</th><th>Status</th><th>Comment</th></tr></thead>
            <tbody id="teamTbody">
              {rows.map((l) => (
                <tr key={l.id} data-detail={l.id}>
                  <td>{userById(l.userId)?.name || ''}</td>
                  <td>{l.type}</td>
                  <td>{period(l)}</td>
                  <td>{workingDays(l.start, l.end, userById(l.userId)?.dept)}</td>
                  <td><span className={'status ' + l.status}>{statusLabel(l.status)}</span></td>
                  <td>{l.comment || '—'}</td>
                </tr>
              ))}
              {!rows.length ? <tr><td colSpan={6} className="muted">No team leave matches.</td></tr> : null}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
