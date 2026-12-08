import { initials, period } from '../lib/core';
import { useDb, userById } from '../lib/db';
import { MonthCal, useCalState } from '../components/Cal';
import { useHighlight } from '../components/highlight';

// Calendar page: big month grid plus team calendar and overlap warnings.
export function CalendarPage() {
  const db = useDb();
  const cal = useCalState();
  useHighlight('calendar');
  const rows = db.leaves.filter((l) => l.status === 'Approved').sort((a, b) => a.start.localeCompare(b.start));
  const warns: string[] = [];
  for (let i = 0; i < rows.length; i++) {
    for (let j = i + 1; j < rows.length; j++) {
      const a = rows[i];
      const b = rows[j];
      const ua = userById(a.userId);
      const ub = userById(b.userId);
      if (ua && ub && ua.dept === ub.dept && !(a.end < b.start || b.end < a.start)) {
        warns.push(`${ua.name} and ${ub.name} (${ua.dept}) overlap ${period(a)} / ${period(b)}`);
      }
    }
  }
  return (
    <section className="view active" id="view-calendar">
      <div className="grid2">
        <div className="card">
          <MonthCal cal={cal} idp="cal2" detailId />
          <p className="muted" id="dayDetail2" style={{ marginTop: 10, lineHeight: 1.5 }} />
        </div>
        <div className="card">
          <h2>Team calendar — who is off</h2>
          <div id="teamCalList" style={{ marginTop: 12 }}>
            {rows.slice(0, 12).map((l) => (
              <div className="emp" key={l.id}>
                <div className="avatar">{initials(userById(l.userId)?.name || '?')}</div>
                <div><strong>{userById(l.userId)?.name || ''}</strong><small>{l.type} · {period(l)}</small></div>
              </div>
            ))}
            {!rows.length ? <p className="muted">No approved leave.</p> : null}
          </div>
          <div id="overlapWarn" style={{ marginTop: 12 }}>
            {warns.length ? (
              <div style={{ background: '#fef3c7', border: '1px solid #f59e0b', borderRadius: 10, padding: 12 }}>
                <b>Overlap warnings</b><br />{warns.slice(0, 5).join('\n')}
              </div>
            ) : <p className="muted">No department overlaps in approved leave.</p>}
          </div>
        </div>
      </div>
    </section>
  );
}
