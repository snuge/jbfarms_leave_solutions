// Ports of departments / leave types / holidays / all-apps views.
import { useApp } from '../app/store';
import { statusLabel } from '../lib/icons';
import { csvExport } from '../lib/reports';
import { saveDB } from '../lib/store';
import { period, userById, workingDays } from '../lib/utils';

export function Departments() {
  const { db, commit, toast } = useApp();
  const add = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const n = new FormData(e.currentTarget).get('name');
    const name = String(n || '').trim();
    if (name && !db.departments.includes(name)) {
      commit((d) => {
        d.departments.push(name);
        saveDB(d);
      });
      toast('Department added');
      e.currentTarget.reset();
    }
  };
  return (
    <>
      <div className="grid2">
        <div className="card">
          <h2>Departments</h2>
          <div id="deptList" style={{ marginTop: 12 }}>
            {db.departments.map((d) => {
              const n = db.users.filter((u) => u.dept === d && u.active).length;
              return (
                <div className="trow" key={d}>
                  <span className="tn">{d}</span>
                  <span className="tc">{n} staff</span>
                  <button
                    className="mini"
                    onClick={() => {
                      if (db.users.some((u) => u.dept === d)) {
                        toast('Department has staff. Reassign them first.');
                        return;
                      }
                      commit((x) => {
                        x.departments = x.departments.filter((y) => y !== d);
                        saveDB(x);
                      });
                    }}
                  >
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
              <input required name="name" placeholder="e.g. Poultry" />
            </label>
            <button className="btn primary">Add department</button>
          </form>
        </div>
      </div>
    </>
  );
}

export function LeaveTypes() {
  const { db, commit, toast } = useApp();
  const submit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const idVal = String(fd.get('id') || '');
    const v = {
      name: String(fd.get('name') || ''),
      color: String(fd.get('color') || '#0b4d36'),
      entitlement: +String(fd.get('entitlement') || '20'),
      docRequired: fd.get('docRequired') === 'on',
    };
    commit((d) => {
      if (idVal) {
        const t = d.types.find((x) => x.id === +idVal);
        if (!t) return;
        const old = t.name;
        Object.assign(t, v);
        d.entitlements.forEach((en) => {
          if (en.type === old) en.type = v.name;
        });
        d.leaves.forEach((l) => {
          if (l.type === old) l.type = v.name;
        });
        toast('Leave type updated');
      } else {
        d.types.push({ id: Math.max(0, ...d.types.map((t) => t.id)) + 1, ...v, active: true });
        d.users.forEach((u) => d.entitlements.push({ userId: u.id, type: v.name, year: new Date().getFullYear(), days: v.entitlement }));
        toast('Leave type added');
      }
      saveDB(d);
    });
    e.currentTarget.reset();
  };
  return (
    <>
      <div className="grid2">
        <div className="card">
          <h2>Leave types</h2>
          <div id="typeList" style={{ marginTop: 12 }}>
            {db.types.map((t) => (
              <div className="trow" key={t.id}>
                <span className="tp" style={{ background: t.color }}>
                  {t.active ? 'On' : 'Off'}
                </span>
                <span className="tn">{t.name}</span>
                <span className="tc">
                  {t.entitlement}d/yr {t.docRequired ? '• supporting document required' : ''}
                </span>
                <button
                  className="mini"
                  onClick={() => {
                    const f = document.getElementById('typeForm') as HTMLFormElement | null;
                    if (!f) return;
                    (f.elements.namedItem('id') as HTMLInputElement).value = String(t.id);
                    (f.elements.namedItem('name') as HTMLInputElement).value = t.name;
                    (f.elements.namedItem('color') as HTMLInputElement).value = t.color;
                    (f.elements.namedItem('entitlement') as HTMLSelectElement).value = String(t.entitlement);
                    (f.elements.namedItem('docRequired') as HTMLInputElement).checked = t.docRequired;
                  }}
                >
                  Edit
                </button>
                <button
                  className="mini"
                  onClick={() => {
                    commit((d) => {
                      const x = d.types.find((y) => y.id === t.id);
                      if (x) x.active = !x.active;
                      saveDB(d);
                    });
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
          <form id="typeForm" style={{ display: 'grid', gap: 12, marginTop: 14 }} onSubmit={submit}>
            <input type="hidden" name="id" />
            <label className="f">
              Name
              <input required name="name" />
            </label>
            <label className="f">
              Colour
              <input type="color" name="color" defaultValue="#0b4d36" style={{ height: 42, padding: 4 }} />
            </label>
            <label className="f">
              Default annual entitlement (days)
              <select name="entitlement">
                <option>10</option>
                <option>15</option>
                <option selected>20</option>
              </select>
            </label>
            <label className="f" style={{ display: 'flex', gap: 8, alignItems: 'center', fontWeight: 500 }}>
              <input type="checkbox" name="docRequired" style={{ width: 'auto' }} /> Supporting document required
            </label>
            <div style={{ display: 'flex', gap: 8 }}>
              <button className="btn primary">Save type</button>
              <button
                className="btn ghost"
                type="button"
                id="applyDefaultBtn"
                onClick={() => {
                  const f = document.getElementById('typeForm') as HTMLFormElement | null;
                  if (!f) return;
                  const name = (f.elements.namedItem('name') as HTMLInputElement).value;
                  const t = db.types.find((x) => x.name === name);
                  if (!t) {
                    toast('Save or select a type first.');
                    return;
                  }
                  commit((d) => {
                    d.users
                      .filter((u) => u.active)
                      .forEach((u) => {
                        const en = d.entitlements.find((x) => x.userId === u.id && x.type === t.name && x.year === new Date().getFullYear());
                        if (en) en.days = t.entitlement;
                        else d.entitlements.push({ userId: u.id, type: t.name, year: new Date().getFullYear(), days: t.entitlement });
                      });
                    saveDB(d);
                  });
                  toast('Default entitlement applied to all for ' + t.name);
                }}
              >
                Apply default to all
              </button>
            </div>
          </form>
        </div>
      </div>
    </>
  );
}

export function Holidays() {
  const { db, commit, toast } = useApp();
  const submit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    commit((d) => {
      d.holidays.push({ date: String(fd.get('date') || ''), name: String(fd.get('name') || '') });
      saveDB(d);
    });
    toast('Holiday added');
    e.currentTarget.reset();
  };
  return (
    <>
      <div className="grid2">
        <div className="card">
          <h2>Public holidays</h2>
          <div id="holList" style={{ marginTop: 12 }}>
            {[...db.holidays]
              .sort((a, b) => a.date.localeCompare(b.date))
              .map((h) => (
                <div className="trow" key={h.date + h.name}>
                  <span className="tn">
                    {new Date(h.date + 'T00:00').toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}
                  </span>
                  <span>{h.name}</span>
                  <button
                    className="mini"
                    style={{ marginLeft: 'auto' }}
                    onClick={() => {
                      commit((d) => {
                        d.holidays = d.holidays.filter((x) => x.date !== h.date);
                        saveDB(d);
                      });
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
          <form id="holForm" style={{ display: 'grid', gap: 12, marginTop: 14 }} onSubmit={submit}>
            <label className="f">
              Date
              <input required type="date" name="date" />
            </label>
            <label className="f">
              Name
              <input required name="name" placeholder="e.g. Eid al-Fitr" />
            </label>
            <button className="btn primary">Add holiday</button>
          </form>
          <p className="muted">Holidays are used in working-day calculations and shown red on the calendar.</p>
        </div>
      </div>
    </>
  );
}

export function AllApps() {
  const { db, openDialog } = useApp();
  return (
    <>
      <div className="card" style={{ padding: '18px 14px' }}>
        <div className="row" style={{ padding: '0 6px 10px', flexWrap: 'wrap' }}>
          <h2 style={{ fontSize: 15 }}>All applications (organisation)</h2>
          <button className="btn ghost" id="allExportBtn" onClick={() => csvExport(db, db.leaves, 'jbfarms-all-applications.csv')}>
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
                  const u = userById(db, l.userId);
                  return (
                    <tr key={l.id}>
                      <td>{u?.name || ''}</td>
                      <td>{u?.dept || ''}</td>
                      <td>{l.type}</td>
                      <td>{period(l)}</td>
                      <td>{workingDays(db, l.start, l.end, userById(db, l.userId)?.dept)}</td>
                      <td>
                        <span className={'status ' + l.status}>{statusLabel(l.status)}</span>
                      </td>
                      <td>
                        <button className="mini" data-detail={l.id} onClick={() => openDialog({ name: 'detail', leaveId: l.id })}>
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
    </>
  );
}
