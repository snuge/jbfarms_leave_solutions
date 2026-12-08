import { useState } from 'react';
import { MonthCalendar, type CalState } from '../components/LeaveCalendar.tsx';
import { todayISO } from '../lib/dates.ts';
import { countWorkingDays, formatDate, periodLabel } from '../lib/dates.ts';
import { statusLabel } from '../lib/status.ts';
import type { Database } from '../store/types.ts';

function initials(name: string): string {
  return name.split(/\s+/).map((p) => p[0]).filter(Boolean).slice(0, 2).join('').toUpperCase();
}

function csvExport(leaves: Database['leaves'], users: Database['users'], filename: string): void {
  const lines = ['id,staff,type,start,end,status,submit']
    .concat(
      leaves.map((l) => {
        const u = users.find((x) => x.id === l.userId);
        return [l.id, u?.name ?? '', l.type, l.start, l.end, l.status, l.submit]
          .map((v) => `"${String(v).replace(/"/g, '""')}"`)
          .join(',');
      }),
    )
    .join('\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([lines], { type: 'text/csv' }));
  a.download = filename;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

/** Exact v13 all-applications table. */
export function AllApplicationsPage({ db, onDetail, onToast }: { db: Database; onDetail: (id: number) => void; onToast: (m: string) => void }): JSX.Element {
  const holidays = new Set(db.holidays.map((h) => h.date));
  return (
    <div className="card" style={{ padding: '18px 14px' }}>
      <div className="row" style={{ padding: '0 6px 10px', flexWrap: 'wrap' }}>
        <h2 style={{ fontSize: 15 }}>All applications (organisation)</h2>
        <button type="button" className="btn ghost" id="allExportBtn" onClick={() => { csvExport(db.leaves, db.users, 'jbfarms-all-applications.csv'); onToast('Exported.'); }}>
          Export CSV
        </button>
      </div>
      <div id="allAppsMount">
        <div className="tablewrap">
          <table>
            <thead>
              <tr>
                <th>Employee</th>
                <th>Dept</th>
                <th>Type</th>
                <th>Period</th>
                <th>Days</th>
                <th>Status</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {db.leaves.map((l) => {
                const u = db.users.find((x) => x.id === l.userId);
                return (
                  <tr key={l.id}>
                    <td>{u?.name}</td>
                    <td>{u?.dept}</td>
                    <td>{l.type}</td>
                    <td>{periodLabel(l.start, l.end)}</td>
                    <td>{countWorkingDays(l.start, l.end, u?.dept, holidays)}</td>
                    <td>
                      <span className={`status ${l.status}`}>{statusLabel(l.status)}</span>
                    </td>
                    <td>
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
      </div>
    </div>
  );
}

/** Exact v13 calendar page: second calendar, team list, overlap warnings. */
export function CalendarPage({ db, user, active }: { db: Database; user: Database['users'][number]; active: boolean }): JSX.Element {
  const [cal, setCal] = useState<CalState>({ cursor: new Date(), selected: todayISO() });
  void active;
  const rows = db.leaves.filter((l) => l.status === 'Approved').sort((a, b) => (a.start < b.start ? -1 : 1));
  const warns: string[] = [];
  for (let i = 0; i < rows.length; i++) {
    for (let j = i + 1; j < rows.length; j++) {
      const a = rows[i];
      const b = rows[j];
      const ua = db.users.find((u) => u.id === a.userId);
      const ub = db.users.find((u) => u.id === b.userId);
      if (ua && ub && ua.dept === ub.dept && !(a.end < b.start || b.end < a.start)) {
        warns.push(`${ua.name} and ${ub.name} (${ua.dept}) overlap ${periodLabel(a.start, a.end)} / ${periodLabel(b.start, b.end)}`);
      }
    }
  }
  void user;
  return (
    <div className="grid2">
      <div className="card">
        <MonthCalendar
          db={db}
          ids={{ title: 'calTitle2', grid: 'cal2', detail: 'dayDetail2', jump: 'todayJump2', jumpNum: 'todayJumpNum2', prev: 'prevM2', next: 'nextM2' }}
          cal={cal}
          setCal={setCal}
        />
      </div>
      <div className="card">
        <h2>Team calendar — who is off</h2>
        <div id="teamCalList" style={{ marginTop: 12 }}>
          {rows.slice(0, 12).map((l) => (
            <div key={l.id} className="emp">
              <div className="avatar">{initials(db.users.find((u) => u.id === l.userId)?.name ?? '?')}</div>
              <div>
                <strong>{db.users.find((u) => u.id === l.userId)?.name}</strong>
                <small>
                  {l.type} · {periodLabel(l.start, l.end)}
                </small>
              </div>
            </div>
          ))}
          {rows.length === 0 ? <p className="muted">No approved leave.</p> : null}
        </div>
        <div id="overlapWarn" style={{ marginTop: 12 }}>
          {warns.length ? (
            <div style={{ background: '#fef3c7', border: '1px solid #f59e0b', borderRadius: 10, padding: 12 }}>
              <b>Overlap warnings</b>
              <br />
              {warns.slice(0, 5).join('\n')}
            </div>
          ) : (
            <p className="muted">No department overlaps in approved leave.</p>
          )}
        </div>
      </div>
    </div>
  );
}

/** v13 reports: date range, run, CSV, print. */
export function ReportsPage({ db }: { db: Database }): JSX.Element {
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [out, setOut] = useState<Database['leaves'] | null>(null);

  const run = (): void => {
    let rows = [...db.leaves];
    if (from) rows = rows.filter((l) => l.end >= from);
    if (to) rows = rows.filter((l) => l.start <= to);
    setOut(rows);
  };

  const rows = out ?? db.leaves;
  const byType = db.types.map((t) => ({ name: t.name, count: rows.filter((l) => l.type === t.name && l.status === 'Approved').length }));

  return (
    <div className="card">
      <div className="row" style={{ flexWrap: 'wrap' }}>
        <h2>Reports</h2>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <input type="date" id="repFrom" value={from} onChange={(e) => setFrom(e.target.value)} />
          <input type="date" id="repTo" value={to} onChange={(e) => setTo(e.target.value)} />
          <button type="button" className="btn primary" id="repRun" onClick={run}>
            Run
          </button>
          <button type="button" className="btn ghost" id="repCsv" onClick={() => csvExport(rows, db.users, 'leave-report.csv')}>
            Export CSV
          </button>
          <button type="button" className="btn ghost" id="printBtn" onClick={() => window.print()}>
            Print
          </button>
        </div>
      </div>
      <div id="reportOut" style={{ marginTop: 16 }}>
        <p className="muted">
          {rows.length} record(s){from || to ? ` in range ${from || '…'} to ${to || '…'}` : ''} as of {formatDate(todayISO())}.
        </p>
        <ul className="plain">
          {byType.map((r) => (
            <li key={r.name}>
              {r.name}: <strong>{r.count}</strong> approved
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
