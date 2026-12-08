// Port of js/pages/employees.js — employees table + add/edit dialog.
import { useApp } from '../app/store';
import { initials } from '../lib/avatar';
import { audit } from '../lib/notifications';
import { entitlementFor, hashPw, regFor, saveDB } from '../lib/store';
import type { User } from '../lib/types';
import { userById } from '../lib/utils';
import { todayISO } from '../lib/dates';
import Modal from './Modal';

export function tierSelect(u: User, cur: number): string {
  void u;
  return String(cur);
}

export default function Employees() {
  const { db, currentUser, commit, toast, dialog, openDialog, closeDialog } = useApp();
  if (!currentUser) return null;

  const setTier = (uid: number, days: number) => {
    commit((d) => {
      const y = new Date().getFullYear();
      const e = d.entitlements.find((x) => x.userId === +uid && x.type === 'Annual Leave' && x.year === y);
      if (!e) d.entitlements.push({ userId: +uid, type: 'Annual Leave', year: y, days: +days });
      else e.days = +days;
      audit(d, currentUser, `Set annual tier for ${userById(d, uid)?.name} to ${days} days`);
    });
    toast(`Annual tier set to ${days} days for ${userById(db, uid)?.name}`);
  };

  const toggleActive = (id: number) => {
    const u = userById(db, id);
    if (!u) return;
    if (u.active && db.leaves.some((l) => l.userId === u.id)) {
      if (!window.confirm('This employee has leave records, so they will be deactivated, not deleted. Continue?')) return;
    }
    commit((d) => {
      const x = userById(d, id);
      if (!x) return;
      x.active = !x.active;
      audit(d, currentUser, `${x.active ? 'Activated' : 'Deactivated'} employee ${x.name}`);
    });
  };

  return (
    <>
      <div className="card" style={{ padding: '18px 14px' }}>
        <div className="row" style={{ padding: '0 6px 10px' }}>
          <h2 style={{ fontSize: 15 }}>Employees</h2>
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn ghost" id="importEmpBtn" onClick={() => openDialog({ name: 'import' })}>
              Import employees
            </button>
            <button className="btn primary" id="addEmpBtn" onClick={() => openDialog({ name: 'employee' })}>
              + Add employee
            </button>
          </div>
        </div>
        <div className="tablewrap">
          <table style={{ minWidth: 860 }}>
            <thead>
              <tr>
                <th>Employee</th>
                <th>Department</th>
                <th>Role</th>
                <th>Supervisor</th>
                <th>Annual tier</th>
                <th>Status</th>
                <th />
              </tr>
            </thead>
            <tbody id="empTbody">
              {db.users.map((u) => (
                <tr key={u.id}>
                  <td>
                    <div className="who">
                      <div className="avatar" style={{ width: 34, height: 34, fontSize: 11 }}>
                        {initials(u.name)}
                      </div>
                      <div>
                        <strong>{u.name}</strong>
                        <small>
                          {u.email} • EMP-{String(u.id).padStart(4, '0')}
                        </small>
                      </div>
                    </div>
                  </td>
                  <td>{u.dept}</td>
                  <td>{u.role}</td>
                  <td>{userById(db, u.supervisorId)?.name || '—'}</td>
                  <td>
                    <select className="sel" value={entitlementFor(db, u.id, 'Annual Leave')} onChange={(e) => setTier(u.id, +e.target.value)} title="Annual leave days per year">
                      {[10, 15, 20].map((d) => (
                        <option key={d} value={d}>
                          {d} days
                        </option>
                      ))}
                    </select>
                  </td>
                  <td>{u.active ? <span className="status Approved">Active</span> : <span className="status Cancelled">Inactive</span>}</td>
                  <td>
                    <button className="mini" onClick={() => openDialog({ name: 'employee', userId: u.id })}>
                      Edit
                    </button>
                    <button className="mini" onClick={() => toggleActive(u.id)}>
                      {u.active ? 'Deactivate' : 'Activate'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <Modal id="empDlg" open={dialog?.name === 'employee'} onClose={closeDialog}>
        <EmpForm
          key={dialog?.userId ?? 'new'}
          editId={dialog?.name === 'employee' ? dialog.userId : undefined}
          onDone={closeDialog}
        />
      </Modal>
    </>
  );
}

export function EmpForm({ editId, onDone }: { editId?: number; onDone: () => void }) {
  const { db, currentUser, commit, toast } = useApp();
  const editing = editId != null ? userById(db, editId) : undefined;

  const submit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = e.currentTarget;
    const fd = new FormData(f);
    const v = {
      name: String(fd.get('name') || ''),
      email: String(fd.get('email') || ''),
      title: String(fd.get('title') || ''),
      dept: String(fd.get('dept') || ''),
      role: String(fd.get('role') || 'EMPLOYEE'),
      supervisorId: fd.get('supervisorId') ? +String(fd.get('supervisorId')) : null,
      gender: String(fd.get('gender') || ''),
      employmentStatus: String(fd.get('employmentStatus') || 'Confirmed'),
      dateJoined: String(fd.get('dateJoined') || '') || todayISO(),
      annualTier: +(String(fd.get('annualTier') || '10') || '10'),
    };
    const idVal = String(fd.get('id') || '');
    commit((d) => {
      if (idVal) {
        const u = userById(d, +idVal);
        if (!u) return;
        Object.assign(u, v);
        if (u.prefs === undefined) u.prefs = { sound: true };
        if (!u.staffId) u.staffId = 'EMP-' + String(u.id).padStart(4, '0');
        audit(d, currentUser!, `Edited employee ${u.name}`);
      } else {
        const id = Math.max(0, ...d.users.map((x) => x.id)) + 1;
        d.users.push({
          id,
          ...v,
          role: v.role as User['role'],
          staffId: 'EMP-' + String(id).padStart(4, '0'),
          reg_number: regFor(id),
          gender: v.gender || '',
          employmentStatus: v.employmentStatus || 'Confirmed',
          dateJoined: v.dateJoined || todayISO(),
          annualTier: v.annualTier || 10,
          photo: null,
          prefs: { sound: true },
          active: true,
          passwordHash: hashPw('password'),
          must_change_password: true,
        });
        d.types.forEach((t) => d.entitlements.push({ userId: id, type: t.name, year: new Date().getFullYear(), days: t.entitlement }));
        audit(d, currentUser!, `Created employee ${v.name}`);
      }
      saveDB(d);
    });
    toast(editId != null ? 'Employee updated' : 'Employee created');
    onDone();
  };

  return (
    <form method="dialog" id="empForm" className="pad" onSubmit={submit}>
      <div className="row">
        <h2 style={{ fontSize: 16 }} id="empDlgTitle">
          {editing ? 'Edit employee' : 'Add employee'}
        </h2>
        <button className="x" aria-label="Close" onClick={onDone} type="button">
          ×
        </button>
      </div>
      <div className="form-grid">
        <input type="hidden" name="id" defaultValue={editing?.id || ''} />
        <label className="f">
          Full name
          <input required name="name" defaultValue={editing?.name || ''} />
        </label>
        <label className="f">
          Email
          <input required type="email" name="email" defaultValue={editing?.email || ''} />
        </label>
        <label className="f">
          Job title
          <input required name="title" defaultValue={editing?.title || ''} />
        </label>
        <label className="f">
          Department
          <select className="sel" name="dept" id="empDeptSel" defaultValue={editing?.dept || db.departments[0]}>
            {db.departments.map((d) => (
              <option key={d}>{d}</option>
            ))}
          </select>
        </label>
        <label className="f">
          Role
          <select className="sel" name="role" defaultValue={editing?.role || 'EMPLOYEE'}>
            <option>EMPLOYEE</option>
            <option>SUPERVISOR</option>
            <option>MANAGER</option>
            <option>HR_MANAGER</option>
            <option>HR_OFFICER</option>
          </select>
        </label>
        <label className="f">
          Supervisor
          <select className="sel" name="supervisorId" id="empSupSel" defaultValue={editing?.supervisorId || ''}>
            <option value="">— None (routes to HR) —</option>
            {db.users
              .filter((u) => u.active && u.id !== editId)
              .map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
          </select>
        </label>
        <label className="f">
          Gender
          <select className="sel" name="gender" defaultValue={editing?.gender || ''}>
            <option value="">—</option>
            <option>Female</option>
            <option>Male</option>
          </select>
        </label>
        <label className="f">
          Employment status
          <select className="sel" name="employmentStatus" defaultValue={editing?.employmentStatus || 'Confirmed'}>
            <option>Confirmed</option>
            <option>Probation</option>
            <option>Contract</option>
          </select>
        </label>
        <label className="f">
          Date joined
          <input type="date" name="dateJoined" defaultValue={(editing?.dateJoined || '').slice(0, 10)} />
        </label>
        <label className="f">
          Annual tier (days)
          <select className="sel" name="annualTier" defaultValue={String(editing?.annualTier || 10)}>
            <option>10</option>
            <option>15</option>
            <option>20</option>
          </select>
        </label>
      </div>
      <div className="row" style={{ justifyContent: 'flex-end', marginTop: 14 }}>
        <button className="btn ghost" type="button" onClick={onDone}>
          Cancel
        </button>
        <button className="btn primary" type="submit">
          Save employee
        </button>
      </div>
    </form>
  );
}
