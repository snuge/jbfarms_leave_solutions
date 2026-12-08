import { useEffect, useState } from 'react';
import { formatDate, todayISO, toISO } from '../lib/dates.ts';
import { personColor } from '../lib/colors.ts';
import type { Database } from '../store/types.ts';

export interface CalState {
  cursor: Date;
  selected: string;
}

/** Exact v13 month calendar: dim pads, leave/holiday/today states, dots, today-jump, detail. */
export function MonthCalendar({
  db,
  ids,
  cal,
  setCal,
}: {
  db: Database;
  ids: { title: string; grid: string; detail: string; jump: string; jumpNum: string; prev: string; next: string };
  cal: CalState;
  setCal: (c: CalState) => void;
}): JSX.Element {
  const [pulse, setPulse] = useState(false);
  const today = todayISO();
  const y = cal.cursor.getFullYear();
  const m = cal.cursor.getMonth();
  const first = new Date(y, m, 1).getDay();
  const num = new Date(y, m + 1, 0).getDate();
  const prevNum = new Date(y, m, 0).getDate();
  const totalCells = first + num;
  const trail = (7 - (totalCells % 7)) % 7;

  useEffect(() => {
    document.querySelectorAll(`#${ids.jumpNum}`).forEach((el) => {
      el.textContent = String(new Date().getDate());
    });
  });

  const dayList = (s: string): Database['leaves'] =>
    db.leaves.filter((l) => l.status !== 'Rejected' && l.status !== 'Cancelled' && l.start <= s && l.end >= s);

  const goToday = (): void => {
    setCal({ cursor: new Date(), selected: today });
    setPulse(true);
    window.setTimeout(() => setPulse(false), 1200);
  };

  const pick = (s: string): void => setCal({ ...cal, selected: s });

  const cells: JSX.Element[] = [];
  for (let i = first - 1; i >= 0; i--) {
    cells.push(
      <button key={`p${i}`} type="button" className="day dim" disabled>
        {prevNum - i}
      </button>,
    );
  }
  for (let d = 1; d <= num; d++) {
    const s = toISO(new Date(y, m, d));
    const list = dayList(s);
    const hol = db.holidays.some((h) => h.date === s);
    const idsSeen: number[] = [];
    list.forEach((l) => {
      if (!idsSeen.includes(l.userId)) idsSeen.push(l.userId);
    });
    const dots = idsSeen.slice(0, 3).map((id) => <i key={id} className="ddot" style={{ background: personColor(id) }} />);
    const more = idsSeen.length > 3 ? <i className="ddot more" /> : null;
    const names = idsSeen
      .slice(0, 5)
      .map((id) => db.users.find((u) => u.id === id)?.name ?? '')
      .join(', ');
    cells.push(
      <button
        key={d}
        type="button"
        className={`day ${hol ? 'hol' : list.length ? 'leave' : ''} ${s === cal.selected ? 'sel' : ''} ${s === today ? `today${pulse && s === today ? ' pulse' : ''}` : ''}`}
        data-day={s}
        {...(names ? { title: names } : {})}
        onClick={() => pick(s)}
      >
        {d}
        <span className="ddots">
          {dots}
          {more}
        </span>
      </button>,
    );
  }
  for (let d = 1; d <= trail; d++) {
    cells.push(
      <button key={`n${d}`} type="button" className="day dim" disabled>
        {d}
      </button>,
    );
  }

  const selList = dayList(cal.selected);
  const holName = db.holidays.find((h) => h.date === cal.selected)?.name;

  return (
    <>
      <div className="row">
        <h2 id={ids.title}>
          {cal.cursor.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })} <span style={{ color: '#8a9a91', fontSize: 12 }}>▾</span>
        </h2>
        <div className="calnav">
          <button
            type="button"
            id={ids.prev}
            aria-label="Previous month"
            onClick={() => setCal({ ...cal, cursor: new Date(y, m - 1, 1) })}
          >
            ‹
          </button>
          <button type="button" id={ids.next} aria-label="Next month" onClick={() => setCal({ ...cal, cursor: new Date(y, m + 1, 1) })}>
            ›
          </button>
        </div>
      </div>
      <div className="cal-head">
        <span>S</span>
        <span>M</span>
        <span>T</span>
        <span>W</span>
        <span>T</span>
        <span>F</span>
        <span>S</span>
      </div>
      <div className="cal" id={ids.grid}>
        {cells}
      </div>
      <button type="button" className="todayjump" id={ids.jump} onClick={goToday}>
        <span className="tcircle" id={ids.jumpNum} />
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
        <span>
          <i className="dot" style={{ background: '#fff', border: '1px solid #17b193' }} />
          Today
        </span>
      </div>
      <p className="muted" id={ids.detail} style={{ margin: '10px 0 0', lineHeight: 1.5 }}>
        <strong style={{ color: '#1c2a24' }}>{formatDate(cal.selected)}</strong>
        {holName ? ` · ${holName}` : ''}
        <br />
        {selList.length
          ? selList.map((l, i) => (
              <span key={l.id}>
                {i > 0 ? <br /> : null}
                <span className="ddot" style={{ background: personColor(l.userId), display: 'inline-block', verticalAlign: -1, marginRight: 4 }} />
                {db.users.find((u) => u.id === l.userId)?.name} — {l.type} ({l.status})
              </span>
            ))
          : 'No leave on this day.'}
      </p>
    </>
  );
}
