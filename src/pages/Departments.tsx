import { useState } from 'react';
import type { User } from '../types';
import { audit, getDb, saveDb, useDb } from '../lib/db';
import { useUI } from '../state/ui';

// Department management: staff counts, add, and guarded remove.
export function Departments({ user }: { user: User }) {
  const db = useDb();
  const { toast } = useUI();
  const [name, setName] = useState('');
  return (
    <section className="view active" id="view-departments">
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
                    className="mini" data-deptdel={d}
                    onClick={() => {
                      const dd = getDb();
                      if (dd.users.some((u) => u.dept === d)) {
                        toast('Department has staff. Reassign them first.');
                        return;
                      }
                      dd.departments = dd.departments.filter((x) => x !== d);
                      audit(user, `Removed department ${d}`);
                      saveDb();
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
          <form
            id="deptForm" style={{ display: 'grid', gap: 12, marginTop: 14 }}
            onSubmit={(e) => {
              e.preventDefault();
              const n = name.trim();
              if (n && !getDb().departments.includes(n)) {
                const d = getDb();
                d.departments.push(n);
                audit(user, `Added department ${n}`);
                saveDb();
                setName('');
                toast('Department added');
              }
            }}
          >
            <label className="f">Name<input required name="name" placeholder="e.g. Poultry" value={name} onChange={(e) => setName(e.target.value)} /></label>
            <button className="btn primary">Add department</button>
          </form>
        </div>
      </div>
    </section>
  );
}
