import { useState } from 'react';
import type { User } from '../types';
import { audit, entitlementFor, getDb, saveDb, useDb, userById } from '../lib/db';
import { Avatar } from '../components/Avatar';
import { useUI } from '../state/ui';

// HR employee directory with profile cards (default) and optional table view.
export function Employees({ user }: { user: User }) {
  const db = useDb();
  const { setModal, toast } = useUI();
  const [q, setQ] = useState('');
  const [deptF, setDeptF] = useState('');
  const [mode, setMode] = useState<'grid' | 'table'>('grid');

  function setTier(uid: number, days: number) {
    const d = getDb();
    const target = d.users.find((x) => x.id === uid);
    if (target) target.annualTier = days as 10 | 15 | 20;
    const y = new Date().getFullYear();
    const e = d.entitlements.find((x) => x.userId === uid && x.type === 'Annual Leave' && x.year === y);
    if (!e) d.entitlements.push({ userId: uid, type: 'Annual Leave', year: y, days });
    else e.days = days;
    audit(user, `Set annual tier for ${userById(uid)?.name} to ${days} days`);
    saveDb();
    toast(`Annual tier set to ${days} days for ${userById(uid)?.name}`);
  }

  function toggleActive(u: User) {
    if (!u.active || !db.leaves.some((l) => l.userId === u.id) || confirm('This employee has leave records, so they will be deactivated, not deleted. Continue?')) {
      const d = getDb();
      const t = d.users.find((x) => x.id === u.id);
      if (t) {
        t.active = !t.active;
        audit(user, `${t.active ? 'Activated' : 'Deactivated'} employee ${t.name}`);
        saveDb();
      }
    }
  }

  const qq = q.toLowerCase().trim();
  const list = db.users.filter((u) =>
    (!deptF || u.dept === deptF) &&
    (!qq || `${u.name} ${u.email} ${u.title} ${u.dept} ${u.reg_number || ''}`.toLowerCase().includes(qq)),
  );

  return (
    <section className="view active" id="view-employees">
      <div className="page-head">
        <div>
          <h2>Employees</h2>
          <p className="muted" style={{ margin: '2px 0 0' }}>{list.length} of {db.users.length} staff shown</p>
        </div>
        <div className="toolbar">
          <label className="tsearch">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
            <input type="search" placeholder="Search staff..." value={q} onChange={(e) => setQ(e.target.value)} />
          </label>
          <select className="sel" value={deptF} onChange={(e) => setDeptF(e.target.value)} aria-label="Filter by department">
            <option value="">All departments</option>
            {db.departments.map((d) => <option key={d}>{d}</option>)}
          </select>
          <div className="view-switch" role="group" aria-label="Layout view">
            <button type="button" className={mode === 'grid' ? 'on' : ''} onClick={() => setMode('grid')}>Cards</button>
            <button type="button" className={mode === 'table' ? 'on' : ''} onClick={() => setMode('table')}>List</button>
          </div>
          <button className="btn ghost" onClick={() => setModal({ name: 'import' })}>Import</button>
          <button className="btn primary" onClick={() => setModal({ name: 'emp', id: null })}>+ Add employee</button>
        </div>
      </div>

      {mode === 'grid' ? (
        <div className="bento-grid-3" id="empTbody">
          {list.map((u) => (
            <article className="card staff-card" key={u.id}>
              <div className="dc-head">
                <div className="who" style={{ cursor: 'pointer' }} onClick={() => setModal({ name: 'staff', id: u.id })}>
                  <Avatar name={u.name} photo={u.photo} size={40} fontSize={13} />
                  <div>
                    <strong>{u.name}</strong>
                    <small>{u.title}</small>
                  </div>
                </div>
                <span className={'sky-badge ' + (u.active ? 'green' : 'neutral')}>{u.active ? 'Active' : 'Inactive'}</span>
              </div>

              <div className="staff-meta">
                <div><span className="muted">Department</span><strong>{u.dept}</strong></div>
                <div><span className="muted">Reg No.</span><strong>{u.reg_number || 'EMP-' + String(u.id).padStart(4, '0')}</strong></div>
                <div><span className="muted">Role</span><strong>{u.role.replace('_', ' ')}</strong></div>
                <div><span className="muted">Supervisor</span><strong>{userById(u.supervisorId)?.name || '—'}</strong></div>
              </div>

              <div className="dc-foot">
                <select
                  className="sel"
                  data-tier={u.id}
                  title="Annual leave days per year"
                  value={entitlementFor(u.id, 'Annual Leave')}
                  onChange={(e) => setTier(u.id, +e.target.value)}
                >
                  {[10, 15, 20].map((d) => <option key={d} value={d}>{d}d annual</option>)}
                </select>
                <div style={{ display: 'flex', gap: 4 }}>
                  <button className="mini" data-empedit={u.id} onClick={() => setModal({ name: 'emp', id: u.id })}>Edit</button>
                  <button className="mini" data-empact={u.id} onClick={() => toggleActive(u)}>{u.active ? 'Deactivate' : 'Activate'}</button>
                </div>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <div className="card">
          <div className="tablewrap">
            <table style={{ minWidth: 820 }}>
              <thead><tr><th>Employee</th><th>Department</th><th>Role</th><th>Supervisor</th><th>Annual tier</th><th>Status</th><th /></tr></thead>
              <tbody id="empTbody">
                {list.map((u) => (
                  <tr key={u.id}>
                    <td><div className="who"><Avatar name={u.name} photo={u.photo} size={32} fontSize={11} /><div><strong>{u.name}</strong><small>{u.reg_number || 'EMP-' + String(u.id).padStart(4, '0')} · {u.email}</small></div></div></td>
                    <td>{u.dept}</td>
                    <td>{u.role}</td>
                    <td>{userById(u.supervisorId)?.name || '—'}</td>
                    <td>
                      <select className="sel" data-tier={u.id} value={entitlementFor(u.id, 'Annual Leave')} onChange={(e) => setTier(u.id, +e.target.value)}>
                        {[10, 15, 20].map((d) => <option key={d} value={d}>{d} days</option>)}
                      </select>
                    </td>
                    <td>{u.active ? <span className="status Approved">Active</span> : <span className="status Cancelled">Inactive</span>}</td>
                    <td style={{ textAlign: 'right' }}>
                      <button className="mini" data-empedit={u.id} onClick={() => setModal({ name: 'emp', id: u.id })}>Edit</button>
                      <button className="mini" data-empact={u.id} onClick={() => toggleActive(u)}>{u.active ? 'Deactivate' : 'Activate'}</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}
