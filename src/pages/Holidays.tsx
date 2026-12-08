import { useState } from 'react';
import type { User } from '../types';
import { fmt } from '../lib/core';
import { audit, getDb, saveDb, useDb } from '../lib/db';
import { useUI } from '../state/ui';

// Public-holiday management. Holidays feed working-day calculations.
export function Holidays({ user }: { user: User }) {
  const db = useDb();
  const { toast } = useUI();
  const [date, setDate] = useState('');
  const [name, setName] = useState('');
  const rows = [...db.holidays].sort((a, b) => a.date.localeCompare(b.date));
  return (
    <section className="view active" id="view-holidays">
      <div className="grid2">
        <div className="card">
          <h2>Public holidays</h2>
          <div id="holList" style={{ marginTop: 12 }}>
            {rows.map((h) => (
              <div className="trow" key={h.date}>
                <span className="tn">{fmt(h.date)}</span>
                <span>{h.name}</span>
                <button
                  className="mini" data-holdel={h.date} style={{ marginLeft: 'auto' }}
                  onClick={() => {
                    const d = getDb();
                    d.holidays = d.holidays.filter((x) => x.date !== h.date);
                    audit(user, `Removed holiday ${h.name} (${h.date})`);
                    saveDb();
                  }}
                >
                  Remove
                </button>
              </div>
            ))}
          </div>
        </div>
        <div className="card">
          <h2>Add holiday</h2>
          <form
            id="holForm" style={{ display: 'grid', gap: 12, marginTop: 14 }}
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
            <label className="f">Date<input required type="date" name="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
            <label className="f">Name<input required name="name" placeholder="e.g. Eid al-Fitr" value={name} onChange={(e) => setName(e.target.value)} /></label>
            <button className="btn primary">Add holiday</button>
          </form>
          <p className="muted">Holidays are used in working-day calculations and shown red on the calendar.</p>
        </div>
      </div>
    </section>
  );
}
