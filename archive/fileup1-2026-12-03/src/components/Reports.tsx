// Port of js/pages/reports.js — reports view.
import { useState } from 'react';
import { useApp } from '../app/store';
import { balance } from '../lib/store';
import { userById, workingDays } from '../lib/utils';
import { csvExport, reportRows } from '../lib/reports';

export default function Reports() {
  const { db } = useApp();
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [ran, setRan] = useState(false);

  const rows = reportRows(db, ran ? from : '', ran ? to : '');
  const by = (fn: (l: (typeof rows)[number]) => string) => {
    const m: Record<string, number> = {};
    rows.forEach((l) => {
      const k = fn(l);
      m[k] = (m[k] || 0) + workingDays(db, l.start, l.end, userById(db, l.userId)?.dept);
    });
    return m;
  };

  const table = (title: string, m: Record<string, number>) => (
    <>
      <h3 style={{ margin: '16px 0 8px', fontSize: 13 }}>{title}</h3>
      <div className="tablewrap">
        <table style={{ minWidth: 400 }}>
          <thead>
            <tr>
              <th>{title}</th>
              <th>Working days</th>
            </tr>
          </thead>
          <tbody>
            {Object.entries(m)
              .sort((a, b) => b[1] - a[1])
              .map(([k, v]) => (
                <tr key={k}>
                  <td>{k}</td>
                  <td>{v}</td>
                </tr>
              ))}
            {!Object.keys(m).length && (
              <tr>
                <td colSpan={2} className="muted">
                  No approved leave in range.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </>
  );

  return (
    <>
      <div className="card">
        <div className="row" style={{ flexWrap: 'wrap' }}>
          <h2>Reports</h2>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <input type="date" id="repFrom" value={from} onChange={(e) => setFrom(e.target.value)} />
            <input type="date" id="repTo" value={to} onChange={(e) => setTo(e.target.value)} />
            <button className="btn primary" id="repRun" onClick={() => setRan(true)}>
              Run
            </button>
            <button className="btn ghost" id="repCsv" onClick={() => csvExport(db, reportRows(db, from, to), 'jbfarms-report.csv')}>
              Export CSV
            </button>
            <button className="btn ghost" id="printBtn" onClick={() => window.print()}>
              Print
            </button>
          </div>
        </div>
        <div id="reportOut" style={{ marginTop: 16 }}>
          {table('By employee', by((l) => userById(db, l.userId)?.name || ''))}
          {table('By department', by((l) => userById(db, l.userId)?.dept || ''))}
          {table('By type', by((l) => l.type))}
          {table('By month', by((l) => l.start.slice(0, 7)))}
          <h3 style={{ margin: '16px 0 8px', fontSize: 13 }}>Balance summary (all employees, {new Date().getFullYear()})</h3>
          <div className="tablewrap">
            <table style={{ minWidth: 600 }}>
              <thead>
                <tr>
                  <th>Employee</th>
                  {db.types
                    .filter((t) => t.active)
                    .map((t) => (
                      <th key={t.id}>{t.name}</th>
                    ))}
                </tr>
              </thead>
              <tbody>
                {db.users
                  .filter((u) => u.active)
                  .map((u) => (
                    <tr key={u.id}>
                      <td>{u.name}</td>
                      {db.types
                        .filter((t) => t.active)
                        .map((t) => {
                          const b = balance(db, u.id, t.name);
                          return (
                            <td key={t.id}>
                              {b.remaining}/{b.ent} (pend {b.pend})
                            </td>
                          );
                        })}
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </>
  );
}
