import { useState } from 'react';
import type { User } from '../types';
import { audit, getDb, saveDb, useDb } from '../lib/db';
import { useUI } from '../state/ui';

// Leave-type management: add/edit, enable toggle, entitlement defaults.
export function LeaveTypes({ user }: { user: User }) {
  const db = useDb();
  const { toast } = useUI();
  const [id, setId] = useState('');
  const [name, setName] = useState('');
  const [color, setColor] = useState('#0b4d36');
  const [entitlement, setEntitlement] = useState('20');
  const [docRequired, setDocRequired] = useState(false);

  function save(e: React.FormEvent) {
    e.preventDefault();
    const d = getDb();
    const v = { name, color, entitlement: +entitlement, docRequired };
    if (id) {
      const t = d.types.find((x) => x.id === +id);
      if (!t) return;
      const old = t.name;
      Object.assign(t, v);
      d.entitlements.forEach((en) => {
        if (en.type === old) en.type = v.name;
      });
      d.leaves.forEach((l) => {
        if (l.type === old) l.type = v.name;
      });
      audit(user, `Updated leave type ${v.name}`);
      toast('Leave type updated');
    } else {
      d.types.push({ id: Math.max(0, ...d.types.map((t) => t.id)) + 1, ...v, active: true });
      d.users.forEach((u) => d.entitlements.push({ userId: u.id, type: v.name, year: new Date().getFullYear(), days: v.entitlement }));
      audit(user, `Added leave type ${v.name}`);
      toast('Leave type added');
    }
    saveDb();
    setId('');
    setName('');
  }

  return (
    <section className="view active" id="view-leavetypes">
      <div className="grid2">
        <div className="card">
          <h2>Leave types</h2>
          <div id="typeList" style={{ marginTop: 12 }}>
            {db.types.map((t) => (
              <div className="trow" key={t.id}>
                <span className="tp" style={{ background: t.color }}>{t.active ? 'On' : 'Off'}</span>
                <span className="tn">{t.name}</span>
                <span className="tc">{t.entitlement}d/yr {t.docRequired ? '• supporting document required' : ''}</span>
                <button
                  className="mini" data-typeedit={t.id}
                  onClick={() => {
                    setId(String(t.id));
                    setName(t.name);
                    setColor(t.color);
                    setEntitlement(String(t.entitlement));
                    setDocRequired(t.docRequired);
                  }}
                >
                  Edit
                </button>
                <button
                  className="mini" data-typetoggle={t.id}
                  onClick={() => {
                    const d = getDb();
                    const x = d.types.find((y) => y.id === t.id);
                    if (x) {
                      x.active = !x.active;
                      audit(user, `${x.active ? 'Enabled' : 'Disabled'} leave type ${x.name}`);
                      saveDb();
                    }
                  }}
                >
                  {t.active ? 'Disable' : 'Enable'}
                </button>
              </div>
            ))}
          </div>
        </div>
        <div className="card">
          <h2>Add / edit leave type</h2>
          <form id="typeForm" style={{ display: 'grid', gap: 12, marginTop: 14 }} onSubmit={save}>
            <input type="hidden" name="id" value={id} readOnly />
            <label className="f">Name<input required name="name" value={name} onChange={(e) => setName(e.target.value)} /></label>
            <label className="f">Colour<input type="color" name="color" value={color} onChange={(e) => setColor(e.target.value)} style={{ height: 42, padding: 4 }} /></label>
            <label className="f">Default annual entitlement (days)
              <select name="entitlement" value={entitlement} onChange={(e) => setEntitlement(e.target.value)}>
                <option>10</option><option>15</option><option>20</option>
              </select>
            </label>
            <label className="f" style={{ display: 'flex', gap: 8, alignItems: 'center', fontWeight: 500 }}>
              <input type="checkbox" name="docRequired" style={{ width: 'auto' }} checked={docRequired} onChange={(e) => setDocRequired(e.target.checked)} /> Supporting document required
            </label>
            <div style={{ display: 'flex', gap: 8 }}>
              <button className="btn primary">Save type</button>
              <button
                className="btn ghost" type="button"
                onClick={() => {
                  const d = getDb();
                  const t = d.types.find((x) => x.name === name);
                  if (!t) {
                    toast('Save or select a type first.');
                    return;
                  }
                  d.users.filter((u) => u.active).forEach((u) => {
                    const en = d.entitlements.find((x) => x.userId === u.id && x.type === t.name && x.year === new Date().getFullYear());
                    if (en) en.days = t.entitlement;
                    else d.entitlements.push({ userId: u.id, type: t.name, year: new Date().getFullYear(), days: t.entitlement });
                  });
                  audit(user, `Applied default entitlement for ${t.name}`);
                  saveDb();
                  toast('Default entitlement applied to all for ' + t.name);
                }}
              >
                Apply default to all
              </button>
            </div>
          </form>
        </div>
      </div>
    </section>
  );
}
