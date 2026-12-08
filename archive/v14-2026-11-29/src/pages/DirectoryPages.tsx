import { useState } from 'react';
import { formatDate } from '../lib/dates.ts';
import { useDb } from '../store/DbContext.tsx';
import type { Database } from '../store/types.ts';

/** Exact v13 HR directory pages: departments, leave types, holidays. */
export function DepartmentsPage({ db, onToast }: { db: Database; onToast: (m: string) => void }): JSX.Element {
  const api = useDb();
  const [name, setName] = useState('');

  const add = (e: React.FormEvent): void => {
    e.preventDefault();
    const n = name.trim();
    if (n && !db.departments.includes(n)) {
      api.update((d) => {
        d.departments.push(n);
      });
      setName('');
      onToast('Department added');
    }
  };

  const remove = (d: string): void => {
    if (db.users.some((u) => u.dept === d)) {
      onToast('Department has staff. Reassign them first.');
      return;
    }
    api.update((x) => {
      x.departments = x.departments.filter((y) => y !== d);
    });
  };

  return (
    <div className="grid2">
      <div className="card">
        <h2>Departments</h2>
        <div id="deptList" style={{ marginTop: 12 }}>
          {db.departments.map((d) => {
            const n = db.users.filter((u) => u.dept === d && u.active).length;
            return (
              <div key={d} className="trow">
                <span className="tn">{d}</span>
                <span className="tc">{n} staff</span>
                <button type="button" className="mini" data-deptdel={d} onClick={() => remove(d)}>
                  Remove
                </button>
              </div>
            );
          })}
        </div>
      </div>
      <div className="card">
        <h2>Add department</h2>
        <form id="deptForm" style={{ display: 'grid', gap: 12, marginTop: 14 }} onSubmit={add}>
          <label className="f">
            Name
            <input required name="name" placeholder="e.g. Poultry" value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <button type="submit" className="btn primary">
            Add department
          </button>
        </form>
      </div>
    </div>
  );
}

export function LeaveTypesPage({ db, onToast }: { db: Database; onToast: (m: string) => void }): JSX.Element {
  const api = useDb();
  const [id, setId] = useState<number | null>(null);
  const [name, setName] = useState('');
  const [color, setColor] = useState('#0b4d36');
  const [entitlement, setEntitlement] = useState(20);
  const [docRequired, setDocRequired] = useState(false);

  const edit = (tid: number): void => {
    const t = db.types.find((x) => x.id === tid);
    if (!t) return;
    setId(t.id);
    setName(t.name);
    setColor(t.color);
    setEntitlement(t.entitlement);
    setDocRequired(t.docRequired);
  };

  const toggle = (tid: number): void => {
    api.update((d) => {
      const t = d.types.find((x) => x.id === tid);
      if (t) t.active = !t.active;
    });
  };

  const save = (e: React.FormEvent): void => {
    e.preventDefault();
    if (id != null) {
      const t = db.types.find((x) => x.id === id);
      const old = t?.name;
      api.update((d) => {
        const x = d.types.find((y) => y.id === id);
        if (x) Object.assign(x, { name, color, entitlement, docRequired });
        if (old && old !== name) {
          d.entitlements.forEach((en) => {
            if (en.type === old) en.type = name;
          });
          d.leaves.forEach((l) => {
            if (l.type === old) l.type = name;
          });
        }
      });
      onToast('Leave type updated');
    } else {
      const nid = Math.max(0, ...db.types.map((t) => t.id)) + 1;
      const year = new Date().getFullYear();
      api.update((d) => {
        d.types.push({ id: nid, key: name.toLowerCase(), name, color, entitlement, docRequired, active: true });
        d.users.forEach((u) => d.entitlements.push({ userId: u.id, type: name, year, days: entitlement }));
      });
      onToast('Leave type added');
    }
    setId(null);
    setName('');
    setColor('#0b4d36');
    setEntitlement(20);
    setDocRequired(false);
  };

  const applyDefault = (): void => {
    const t = db.types.find((x) => x.name === name);
    if (!t) {
      onToast('Save or select a type first.');
      return;
    }
    const year = new Date().getFullYear();
    api.update((d) => {
      d.users.filter((u) => u.active).forEach((u) => {
        const en = d.entitlements.find((x) => x.userId === u.id && x.type === t.name && x.year === year);
        if (en) en.days = t.entitlement;
        else d.entitlements.push({ userId: u.id, type: t.name, year, days: t.entitlement });
      });
    });
    onToast(`Default entitlement applied to all for ${t.name}`);
  };

  return (
    <div className="grid2">
      <div className="card">
        <h2>Leave types</h2>
        <div id="typeList" style={{ marginTop: 12 }}>
          {db.types.map((t) => (
            <div key={t.id} className="trow">
              <span className="tp" style={{ background: t.color }}>
                {t.active ? 'On' : 'Off'}
              </span>
              <span className="tn">{t.name}</span>
              <span className="tc">
                {t.entitlement}d/yr {t.docRequired ? '• supporting document required' : ''}
              </span>
              <button type="button" className="mini" data-typeedit={t.id} onClick={() => edit(t.id)}>
                Edit
              </button>
              <button type="button" className="mini" data-typetoggle={t.id} onClick={() => toggle(t.id)}>
                {t.active ? 'Disable' : 'Enable'}
              </button>
            </div>
          ))}
        </div>
      </div>
      <div className="card">
        <h2>Add / edit leave type</h2>
        <form id="typeForm" style={{ display: 'grid', gap: 12, marginTop: 14 }} onSubmit={save}>
          <label className="f">
            Name
            <input required name="name" value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <label className="f">
            Colour
            <input type="color" name="color" value={color} onChange={(e) => setColor(e.target.value)} style={{ height: 42, padding: 4 }} />
          </label>
          <label className="f">
            Default annual entitlement (days)
            <select name="entitlement" value={entitlement} onChange={(e) => setEntitlement(Number(e.target.value))}>
              <option value={10}>10</option>
              <option value={15}>15</option>
              <option value={20}>20</option>
            </select>
          </label>
          <label className="f" style={{ display: 'flex', gap: 8, alignItems: 'center', fontWeight: 500 }}>
            <input type="checkbox" name="docRequired" style={{ width: 'auto' }} checked={docRequired} onChange={(e) => setDocRequired(e.target.checked)} /> Supporting
            document required
          </label>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="submit" className="btn primary">
              Save type
            </button>
            <button type="button" className="btn ghost" id="applyDefaultBtn" onClick={applyDefault}>
              Apply default to all
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function HolidaysPage({ db, onToast }: { db: Database; onToast: (m: string) => void }): JSX.Element {
  const api = useDb();
  const [date, setDate] = useState('');
  const [name, setName] = useState('');

  const add = (e: React.FormEvent): void => {
    e.preventDefault();
    if (!date || !name.trim()) return;
    api.update((d) => {
      d.holidays.push({ date, name: name.trim() });
    });
    setDate('');
    setName('');
    onToast('Holiday added');
  };

  return (
    <div className="grid2">
      <div className="card">
        <h2>Public holidays</h2>
        <div id="holList" style={{ marginTop: 12 }}>
          {[...db.holidays].sort((a, b) => (a.date < b.date ? -1 : 1)).map((h) => (
            <div key={h.date} className="trow">
              <span className="tn">{formatDate(h.date)}</span>
              <span>{h.name}</span>
              <button
                type="button"
                className="mini"
                data-holdel={h.date}
                style={{ marginLeft: 'auto' }}
                onClick={() =>
                  api.update((d) => {
                    d.holidays = d.holidays.filter((x) => x.date !== h.date);
                  })
                }
              >
                Remove
              </button>
            </div>
          ))}
        </div>
      </div>
      <div className="card">
        <h2>Add holiday</h2>
        <form id="holForm" style={{ display: 'grid', gap: 12, marginTop: 14 }} onSubmit={add}>
          <label className="f">
            Date
            <input required type="date" name="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
          <label className="f">
            Name
            <input required name="name" placeholder="e.g. Eid al-Fitr" value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <button type="submit" className="btn primary">
            Add holiday
          </button>
        </form>
        <p className="muted">Holidays are used in working-day calculations and shown red on the calendar.</p>
      </div>
    </div>
  );
}
