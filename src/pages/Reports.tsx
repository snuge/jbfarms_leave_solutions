import { useState } from 'react';
import { typeKeyForName } from '../lib/config';
import { csvDownload, esc } from '../lib/core';
import { balance, useDb, userById, workingDays } from '../lib/db';
import { eligibleTypeKeys } from '../lib/policy';

// Reports over approved leave with date range, export and print.
export function Reports() {
  const db = useDb();
  const today = new Date().toISOString().slice(0, 10);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState(today);
  const [applied, setApplied] = useState({ from: '', to: today });

  let rows = db.leaves.filter((l) => l.status === 'Approved');
  if (applied.from) rows = rows.filter((l) => l.end >= applied.from);
  if (applied.to) rows = rows.filter((l) => l.start <= applied.to);

  const by = (fn: (id: number, type: string, start: string) => string) => {
    const m: Record<string, number> = {};
    rows.forEach((l) => {
      const k = fn(l.userId, l.type, l.start);
      m[k] = (m[k] || 0) + workingDays(l.start, l.end, userById(l.userId)?.dept);
    });
    return m;
  };
  const byEmp = by((id) => userById(id)?.name || '');
  const byDept = by((id) => userById(id)?.dept || '');
  const byType = by((_id, type) => type);
  const byMonth = by((_id, _type, start) => start.slice(0, 7));

  const table = (title: string, m: Record<string, number>) => (
    <>
      <h3 style={{ margin: '16px 0 8px', fontSize: 13 }}>{title}</h3>
      <div className="tablewrap">
        <table style={{ minWidth: 400 }}>
          <thead><tr><th>{title}</th><th>Working days</th></tr></thead>
          <tbody>
            {Object.entries(m).sort((a, b) => b[1] - a[1]).map(([k, v]) => <tr key={k}><td>{k}</td><td>{v}</td></tr>)}
            {!Object.keys(m).length ? <tr><td colSpan={2} className="muted">No approved leave in range.</td></tr> : null}
          </tbody>
        </table>
      </div>
    </>
  );

  return (
    <section className="view active" id="view-reports">
      <div className="card">
        <div className="row" style={{ flexWrap: 'wrap' }}>
          <h2>Reports</h2>
          <div className="report-controls" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <label className="f report-date"><span>From</span><input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
            <label className="f report-date"><span>To</span><input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></label>
            <button className="btn primary" onClick={() => setApplied({ from, to })}>Run</button>
            <button
              className="btn ghost"
              onClick={() => csvDownload(
                [['Employee', 'Email', 'Department', 'Type', 'Start', 'End', 'WorkingDays', 'Status', 'Reason', 'Comment'],
                  ...rows.map((l) => {
                    const u = userById(l.userId);
                    return [u?.name ?? '', u?.email ?? '', u?.dept ?? '', l.type, l.start, l.end, String(workingDays(l.start, l.end, u?.dept)), l.status, l.reason, l.comment];
                  })],
                'jbfarms-report.csv',
              )}
            >
              Export CSV
            </button>
            <button className="btn ghost" onClick={() => window.print()}>Print</button>
          </div>
        </div>
        <div id="reportOut" style={{ marginTop: 16 }}>
          {table('By employee', byEmp)}
          {table('By department', byDept)}
          {table('By type', byType)}
          {table('By month', byMonth)}
          <h3 style={{ margin: '16px 0 8px', fontSize: 13 }}>Balance summary (all employees, {new Date().getFullYear()})</h3>
          <div className="tablewrap">
            <table style={{ minWidth: 600 }}>
              <thead><tr><th>Employee</th>{db.types.filter((t) => t.active).map((t) => <th key={t.id}>{esc(t.name)}</th>)}</tr></thead>
              <tbody>
                {db.users.filter((u) => u.active).map((u) => {
                  const elig = eligibleTypeKeys(u);
                  return (
                    <tr key={u.id}>
                      <td>{u.name}</td>
                      {db.types.filter((t) => t.active).map((t) => {
                        if (!elig.includes(typeKeyForName(t.name) as never)) return <td key={t.id} className="muted">—</td>;
                        const b = balance(u.id, t.name);
                        return <td key={t.id}>{b.remaining}/{b.ent} (pend {b.pend})</td>;
                      })}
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
