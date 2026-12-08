import { useState } from 'react';
import { iso, personColor } from '../lib/core';
import { approvedOn, isHoliday, useDb, userById } from '../lib/db';

export interface CalState {
  cursor: Date;
  setCursor: (d: Date) => void;
  selected: string;
  setSelected: (s: string) => void;
}

export function useCalState(): CalState {
  const now = new Date();
  const [cursor, setCursor] = useState(() => new Date(now.getFullYear(), now.getMonth(), 1));
  const [selected, setSelected] = useState(() => iso(now));
  return { cursor, setCursor, selected, setSelected };
}

// Month grid replicating the base calendar markup and classes.
export function MonthCal({ cal, idp, detailId }: { cal: CalState; idp: string; detailId: boolean }) {
  const db = useDb();
  const { cursor, setCursor, selected, setSelected } = cal;
  const y = cursor.getFullYear();
  const m = cursor.getMonth();
  const first = new Date(y, m, 1).getDay();
  const num = new Date(y, m + 1, 0).getDate();
  const prevNum = new Date(y, m, 0).getDate();
  const cells: { key: string; label: number; dim?: boolean; date?: string }[] = [];
  for (let i = first - 1; i >= 0; i--) cells.push({ key: `p${i}`, label: prevNum - i, dim: true });
  for (let d = 1; d <= num; d++) {
    const s = iso(new Date(y, m, d));
    cells.push({ key: s, label: d, date: s });
  }
  const trail = (7 - (cells.length % 7)) % 7;
  for (let d = 1; d <= trail; d++) cells.push({ key: `n${d}`, label: d, dim: true });
  const today = iso(new Date());

  const list = db.leaves.filter((l) => l.status !== 'Rejected' && l.status !== 'Cancelled' && l.start <= selected && l.end >= selected);
  const holName = db.holidays.find((h) => h.date === selected)?.name;

  return (
    <>
      <div className="row">
        <h2 id={idp + 'Title'}>
          {cursor.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })} <span style={{ color: '#8a9a91', fontSize: 12 }}>▾</span>
        </h2>
        <div className="calnav">
          <button aria-label="Previous month" onClick={() => setCursor(new Date(y, m - 1, 1))}>‹</button>
          <button aria-label="Next month" onClick={() => setCursor(new Date(y, m + 1, 1))}>›</button>
        </div>
      </div>
      <div className="cal-head"><span>S</span><span>M</span><span>T</span><span>W</span><span>T</span><span>F</span><span>S</span></div>
      <div className="cal" id={idp}>
        {cells.map((c) => {
          if (c.dim || !c.date) return <button key={c.key} className="day dim" disabled>{c.label}</button>;
          const s = c.date;
          const on = approvedOn(s);
          const hol = isHoliday(s);
          const ids: number[] = [];
          on.forEach((l) => {
            if (!ids.includes(l.userId)) ids.push(l.userId);
          });
          const names = ids.slice(0, 5).map((id) => userById(id)?.name || '').join(', ');
          return (
            <button
              key={c.key} data-day={s} title={names || undefined}
              className={'day' + (hol ? ' hol' : on.length ? ' leave' : '') + (s === selected ? ' sel' : '') + (s === today ? ' today' : '')}
              onClick={() => setSelected(s)}
            >
              {c.label}
              <span className="ddots">
                {ids.slice(0, 3).map((id) => <i key={id} className="ddot" style={{ background: personColor(id) }} />)}
                {ids.length > 3 ? <i className="ddot more" /> : null}
              </span>
            </button>
          );
        })}
      </div>
      <button
        className="todayjump"
        onClick={() => {
          const t = new Date();
          setCursor(new Date(t.getFullYear(), t.getMonth(), 1));
          setSelected(iso(t));
        }}
      >
        <span className="tcircle">{new Date().getDate()}</span><span>Today</span>
      </button>
      <div className="legend">
        <span><i className="dot" style={{ background: '#22bfa5' }} />Leave (dots are per person — hover a day for names)</span>
        <span><i className="dot" style={{ background: '#f04438' }} />Public Holiday</span>
        <span><i className="dot" style={{ background: '#fff', border: '1px solid #17b193' }} />Today</span>
      </div>
      {detailId ? (
        <p className="muted" id={idp + 'Detail'} style={{ marginTop: 10, lineHeight: 1.5 }}>
          <strong style={{ color: '#1c2a24' }}>
            {new Date(selected + 'T00:00').toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}
          </strong>
          {holName ? ' · ' + holName : ''}<br />
          {list.length
            ? list.map((l) => (
              <span key={l.id}>
                <span className="ddot" style={{ background: personColor(l.userId), display: 'inline-block', verticalAlign: -1, marginRight: 4 }} />
                {userById(l.userId)?.name || ''} — {l.type} ({l.status})<br />
              </span>
            ))
            : 'No leave on this day.'}
        </p>
      ) : null}
    </>
  );
}
