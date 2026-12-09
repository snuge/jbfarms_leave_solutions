import { useState } from 'react';
import type { User } from '../types';
import { audit, getDb, onLeaveToday, saveDb, useDb, userById } from '../lib/db';
import { useUI } from '../state/ui';

// Department management as rich bento cards with headcount, lead, and active leaves.
export function Departments({ user }: { user: User }) {
  const db = useDb();
  const { toast } = useUI();
  const [name, setName] = useState('');
  const onToday = onLeaveToday();

  return (
    <section className="view active" id="view-departments">
      <div className="page-head">
        <div>
          <h2>Departments</h2>
          <p className="muted" style={{ margin: '2px 0 0' }}>{db.departments.length} active departments across JB Farms</p>
        </div>
        <form
          id="deptForm"
          className="inline-add"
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
          <input required name="name" placeholder="New department name..." value={name} onChange={(e) => setName(e.target.value)} />
          <button className="btn primary">+ Add</button>
        </form>
      </div>

      <div className="bento-grid-3" id="deptList">
        {db.departments.map((d) => {
          const staff = db.users.filter((u) => u.dept === d && u.active);
          const mgr = staff.find((u) => u.role === 'MANAGER' && !u.isGM) ?? staff.find((u) => u.role === 'HR_MANAGER');
          const offCount = onToday.filter((l) => userById(l.userId)?.dept === d).length;
          return (
            <div className="card dept-card" key={d}>
              <div className="row" style={{ marginBottom: 12 }}>
                <strong style={{ fontSize: 15, color: 'var(--ink)' }}>{d}</strong>
                <span className="sky-badge green">{staff.length} staff</span>
              </div>
              <div className="dept-meta">
                <div>
                  <span className="muted">Department Lead</span>
                  <strong>{mgr ? mgr.name : 'Unassigned'}</strong>
                </div>
                <div>
                  <span className="muted">On Leave Today</span>
                  <strong>{offCount}</strong>
                </div>
              </div>
              <div className="row" style={{ marginTop: 14, paddingTop: 10, borderTop: '1px solid var(--line)' }}>
                <span className="muted" style={{ fontSize: 11.5 }}>{d === 'Security' ? 'Mon–Sat schedule' : 'Mon–Fri schedule'}</span>
                <button
                  className="mini"
                  data-deptdel={d}
                  style={{ color: staff.length ? 'var(--mut2)' : 'var(--red)' }}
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
            </div>
          );
        })}
      </div>
    </section>
  );
}
