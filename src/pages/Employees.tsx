import type { User } from '../types';
import { audit, entitlementFor, getDb, saveDb, useDb, userById } from '../lib/db';
import { Avatar } from '../components/Avatar';
import { useUI } from '../state/ui';

// HR employee directory with annual-tier picker, add/edit, activate,
// and the spreadsheet import entry point.
export function Employees({ user }: { user: User }) {
  const db = useDb();
  const { setModal, toast } = useUI();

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

  return (
    <section className="view active" id="view-employees">
      <div className="card" style={{ padding: '18px 14px' }}>
        <div className="row" style={{ padding: '0 6px 10px' }}>
          <h2 style={{ fontSize: 15 }}>Employees</h2>
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn ghost" onClick={() => setModal({ name: 'import' })}>Import employees</button>
            <button className="btn primary" onClick={() => setModal({ name: 'emp', id: null })}>+ Add employee</button>
          </div>
        </div>
        <div className="tablewrap">
          <table style={{ minWidth: 860 }}>
            <thead><tr><th>Employee</th><th>Department</th><th>Role</th><th>Supervisor</th><th>Annual tier</th><th>Status</th><th /></tr></thead>
            <tbody id="empTbody">
              {db.users.map((u) => (
                <tr key={u.id}>
                  <td><div className="who"><Avatar name={u.name} photo={u.photo} size={34} fontSize={11} /><div><strong>{u.name}</strong><small>{u.reg_number || 'EMP-' + String(u.id).padStart(4, '0')} • {u.email}</small></div></div></td>
                  <td>{u.dept}</td>
                  <td>{u.role}</td>
                  <td>{userById(u.supervisorId)?.name || '—'}</td>
                  <td>
                    <select className="sel" data-tier={u.id} title="Annual leave days per year" value={entitlementFor(u.id, 'Annual Leave')} onChange={(e) => setTier(u.id, +e.target.value)}>
                      {[10, 15, 20].map((d) => <option key={d} value={d}>{d} days</option>)}
                    </select>
                  </td>
                  <td>{u.active ? <span className="status Approved">Active</span> : <span className="status Cancelled">Inactive</span>}</td>
                  <td>
                    <button className="mini" data-empedit={u.id} onClick={() => setModal({ name: 'emp', id: u.id })}>Edit</button>
                    <button
                      className="mini" data-empact={u.id}
                      onClick={() => {
                        if (!u.active || !db.leaves.some((l) => l.userId === u.id) || confirm('This employee has leave records, so they will be deactivated, not deleted. Continue?')) {
                          const d = getDb();
                          const t = d.users.find((x) => x.id === u.id);
                          if (t) {
                            t.active = !t.active;
                            audit(user, `${t.active ? 'Activated' : 'Deactivated'} employee ${t.name}`);
                            saveDb();
                          }
                        }
                      }}
                    >
                      {u.active ? 'Deactivate' : 'Activate'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
