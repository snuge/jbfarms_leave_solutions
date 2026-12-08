// Port of the calendar page section — team calendar + overlap warnings.
import { useState } from 'react';
import { useApp } from '../app/store';
import { initials } from '../lib/avatar';
import { todayISO } from '../lib/dates';
import { period, userById } from '../lib/utils';
import CalendarGrid, { dayDetailHTML } from './Calendar';
import { pulseDay } from '../lib/motion';

export default function CalendarView() {
  const { db } = useApp();
  const [cursor, setCursor] = useState(() => {
    const t = new Date();
    return new Date(t.getFullYear(), t.getMonth(), 1);
  });
  const [selected, setSelected] = useState(todayISO());

  const rows = db.leaves.filter((l) => l.status === 'Approved').sort((a, b) => a.start.localeCompare(b.start));
  const warns: string[] = [];
  for (let i = 0; i < rows.length; i++)
    for (let j = i + 1; j < rows.length; j++) {
      const a = rows[i];
      const b = rows[j];
      const ua = userById(db, a.userId);
      const ub = userById(db, b.userId);
      if (ua && ub && ua.dept === ub.dept && !(a.end < b.start || b.end < a.start))
        warns.push(`${ua.name} and ${ub.name} (${ua.dept}) overlap ${period(a)} / ${period(b)}`);
    }

  const goToday = () => {
    const t = new Date();
    setCursor(new Date(t.getFullYear(), t.getMonth(), 1));
    setSelected(todayISO());
    pulseDay(todayISO());
  };

  return (
    <>
      <div className="grid2">
        <div className="card">
          <CalendarGrid db={db} cursor={cursor} selected={selected} onCursor={setCursor} onSelect={setSelected} titleId="calTitle2" calId="cal2" />
          <button className="todayjump" id="todayJump2" onClick={goToday}>
            <span className="tcircle" id="todayJumpNum2">
              {new Date().getDate()}
            </span>
            <span>Today</span>
          </button>
          <div className="legend">
            <span>
              <i className="dot" style={{ background: '#22bfa5' }} />
              Leave (dots are per person — hover a day for names)
            </span>
            <span>
              <i className="dot" style={{ background: '#f04438' }} />
              Public Holiday
            </span>
          </div>
          <p className="muted" id="dayDetail2" style={{ marginTop: 10, lineHeight: 1.5 }} dangerouslySetInnerHTML={{ __html: dayDetailHTML(db, selected) }} />
        </div>
        <div className="card">
          <h2>Team calendar — who is off</h2>
          <div id="teamCalList" style={{ marginTop: 12 }}>
            {rows.slice(0, 12).map((l) => (
              <div className="emp" key={l.id}>
                <div className="avatar">{initials(userById(db, l.userId)?.name || '?')}</div>
                <div>
                  <strong>{userById(db, l.userId)?.name || ''}</strong>
                  <small>
                    {l.type} · {period(l)}
                  </small>
                </div>
              </div>
            ))}
            {!rows.length && <p className="muted">No approved leave.</p>}
          </div>
          <div id="overlapWarn" style={{ marginTop: 12 }}>
            {warns.length ? (
              <div style={{ background: '#fef3c7', border: '1px solid #f59e0b', borderRadius: 10, padding: 12 }}>
                <b>Overlap warnings</b>
                <br />
                {warns.slice(0, 5).map((w, i) => (
                  <span key={i}>
                    {w}
                    <br />
                  </span>
                ))}
              </div>
            ) : (
              <p className="muted">No department overlaps in approved leave.</p>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
