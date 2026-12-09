import { useState } from 'react';
import type { User } from '../types';
import { todayISO } from '../lib/core';
import { audit, getDb, saveDb, useDb } from '../lib/db';
import { useUI } from '../state/ui';

// Public holidays presented as calendar-badge cards.
export function Holidays({ user }: { user: User }) {
  const db = useDb();
  const { toast } = useUI();
  const [date, setDate] = useState('');
  const [name, setName] = useState('');
  const rows = [...db.holidays].sort((a, b) => a.date.localeCompare(b.date));
  const today = todayISO();

  return (
    <section className="view active" id="view-holidays">
      <div className="page-head">
        <div>
          <h2>Public holidays</h2>
          <p className="muted" style={{ margin: '2px 0 0' }}>Excluded automatically from working-day calculations</p>
        </div>
        <form
          id="holForm"
          className="inline-add"
          onSubmit={(e) => {
            e.preventDefault();
            const d = getDb();
            d.holidays.push({ date, name });
            audit(user, `Added holiday ${name} (${date})`);
            saveDb();
            setDate('');
            setName('');
            toast('Holiday added');
          }}
        >
          <input required type="date" name="date" value={date} onChange={(e) => setDate(e.target.value)} />
          <input required name="name" placeholder="Holiday name..." value={name} onChange={(e) => setName(e.target.value)} />
          <button className="btn primary">+ Add</button>
        </form>
      </div>

      <div className="bento-grid-3" id="holList">
        {rows.map((h) => {
          const dt = new Date(h.date + 'T00:00');
          const mon = dt.toLocaleDateString('en-GB', { month: 'short' }).toUpperCase();
          const day = String(dt.getDate()).padStart(2, '0');
          const weekday = dt.toLocaleDateString('en-GB', { weekday: 'long' });
          const isPast = h.date < today;
          return (
            <div className="card hol-card" key={h.date}>
              <div className="hol-badge">
                <span>{mon}</span>
                <strong>{day}</strong>
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <strong style={{ display: 'block', fontSize: 13.5, color: 'var(--ink)' }}>{h.name}</strong>
                <span className="muted">{weekday} · {dt.getFullYear()}</span>
                <div style={{ marginTop: 6 }}>
                  <span className={'sky-badge ' + (isPast ? 'neutral' : 'green')}>
                    {isPast ? 'Observed' : 'Upcoming'}
                  </span>
                </div>
              </div>
              <button
                className="xbtn"
                title="Remove holiday"
                data-holdel={h.date}
                onClick={() => {
                  const d = getDb();
                  d.holidays = d.holidays.filter((x) => x.date !== h.date);
                  audit(user, `Removed holiday ${h.name} (${h.date})`);
                  saveDb();
                }}
              >
                ✕
              </button>
            </div>
          );
        })}
      </div>
    </section>
  );
}
