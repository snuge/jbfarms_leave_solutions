import { useRef, useState } from 'react';
import { Dialog } from '../components/Modal.tsx';
import { hashPassword } from '../lib/hash.ts';
import { todayISO } from '../lib/dates.ts';
import { IMPORT_TEMPLATE_HEAD, importCounts, mapRows, parseCsv, validateRows, type CheckedRow } from '../lib/csvImport.ts';
import { entitlementDays } from '../store/balance.ts';
import { useDb } from '../store/DbContext.tsx';
import type { Database, Role, User } from '../store/types.ts';

const ROLES: Role[] = ['EMPLOYEE', 'SUPERVISOR', 'MANAGER', 'HR_MANAGER', 'HR_OFFICER'];

async function readMatrix(file: File): Promise<string[][]> {
  if (/\.csv$/i.test(file.name)) return parseCsv(await file.text());
  const { read, utils } = await import('xlsx');
  const buf = await file.arrayBuffer();
  const wb = read(buf, { type: 'array' });
  const ws = wb.Sheets[wb.SheetNames[0]];
  return utils.sheet_to_json<string[]>(ws, { header: 1, defval: '', raw: true }) as string[][];
}

/** Exact v13 employees table, add/edit dialog, 3-step import dialog. */
export function EmployeesPage({ db, onToast }: { db: Database; onToast: (m: string) => void }): JSX.Element {
  const api = useDb();
  const [editingId, setEditingId] = useState<number | null>(null);
  const [form, setForm] = useState({ name: '', email: '', title: '', dept: '', role: 'EMPLOYEE' as Role, supervisorId: '', gender: '', employmentStatus: 'Confirmed', dateJoined: '', annualTier: 10 });
  const [importOpen, setImportOpen] = useState(false);
  const [step, setStep] = useState(1);
  const [rows, setRows] = useState<CheckedRow[]>([]);
  const [fileName, setFileName] = useState('');
  const [updateExisting, setUpdateExisting] = useState(false);
  const [createDept, setCreateDept] = useState(false);
  const [errOnly, setErrOnly] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const openAdd = (): void => {
    setEditingId(0);
    setForm({ name: '', email: '', title: '', dept: db.departments[0] ?? 'Admin', role: 'EMPLOYEE', supervisorId: '', gender: '', employmentStatus: 'Confirmed', dateJoined: todayISO(), annualTier: 10 });
  };

  const openEdit = (u: User): void => {
    setEditingId(u.id);
    setForm({
      name: u.name, email: u.email, title: u.title, dept: u.dept, role: u.role,
      supervisorId: u.supervisorId != null ? String(u.supervisorId) : '',
      gender: u.gender || '', employmentStatus: u.employmentStatus || 'Confirmed',
      dateJoined: (u.dateJoined || '').slice(0, 10), annualTier: u.annualTier || 10,
    });
  };

  const saveEmp = (e: React.FormEvent): void => {
    e.preventDefault();
    if (editingId != null && editingId !== 0) {
      api.updateUser(editingId, {
        name: form.name, email: form.email, title: form.title, dept: form.dept, role: form.role,
        supervisorId: form.supervisorId ? Number(form.supervisorId) : null,
        gender: form.gender, employmentStatus: form.employmentStatus,
        dateJoined: form.dateJoined || todayISO(), annualTier: form.annualTier,
      });
      api.appendRecord('HR', `Edited employee ${form.name}`);
      onToast('Employee updated');
    } else {
      const nid = Math.max(...db.users.map((u) => u.id), 0) + 1;
      const year = new Date().getFullYear();
      api.update((d) => {
        d.users.push({
          id: nid, staffId: `EMP-${String(nid).padStart(4, '0')}`,
          reg_number: `JB${1000 + nid}`,
          name: form.name, email: form.email, title: form.title, dept: form.dept, role: form.role,
          supervisorId: form.supervisorId ? Number(form.supervisorId) : null,
          gender: form.gender || '', employmentStatus: form.employmentStatus || 'Confirmed',
          dateJoined: form.dateJoined || todayISO(), annualTier: form.annualTier || 10,
          photo: null, prefs: { sound: true }, active: true,
          passwordHash: hashPassword('password'), must_change_password: true,
        });
        d.types.forEach((t) => d.entitlements.push({ userId: nid, type: t.name, year, days: t.entitlement }));
        d.nextId = Math.max(d.nextId, nid + 1);
      });
      api.appendRecord('HR', `Created employee ${form.name}`);
      onToast('Employee created');
    }
    setEditingId(null);
  };

  const setTier = (uid: number, days: number): void => {
    const year = new Date().getFullYear();
    api.update((d) => {
      const e = d.entitlements.find((x) => x.userId === uid && x.type === 'Annual Leave' && x.year === year);
      if (e) e.days = days;
      else d.entitlements.push({ userId: uid, type: 'Annual Leave', year, days });
    });
    const u = db.users.find((x) => x.id === uid);
    api.updateUser(uid, { annualTier: days });
    api.appendRecord('HR', `Set annual tier for ${u?.name} to ${days} days`);
    onToast(`Annual tier set to ${days} days for ${u?.name}`);
  };

  const toggleActive = (u: User): void => {
    if (!u.active || !db.leaves.some((l) => l.userId === u.id) || window.confirm('This employee has leave records, so they will be deactivated, not deleted. Continue?')) {
      api.updateUser(u.id, { active: !u.active });
      api.appendRecord('HR', `${u.active ? 'Deactivated' : 'Activated'} employee ${u.name}`);
    }
  };

  const pickFile = async (f: File): Promise<void> => {
    if (!/\.(xlsx|xls|csv)$/i.test(f.name)) {
      onToast('Excel or CSV only.');
      return;
    }
    if (f.size > 5 * 1024 * 1024) {
      onToast('File too large (max 5 MB).');
      return;
    }
    try {
      const matrix = await readMatrix(f);
      if (matrix.length - 1 > 2000) {
        onToast('Too many rows (max 2,000).');
        return;
      }
      setRows(validateRows(mapRows(matrix), db.users, db.departments, { update: updateExisting, createDept }));
      setFileName(`${f.name} — ${Math.max(0, matrix.length - 1)} data rows`);
      setDone(null);
      setStep(1);
    } catch {
      onToast('Could not read that file.');
    }
  };

  const toReview = (): void => {
    if (!rows.length) return;
    setRows((prev) => validateRows(prev.map(({ errors, warnings, action, matchId, supId, ...rest }) => ({ ...rest })), db.users, db.departments, { update: updateExisting, createDept }));
    setErrOnly(false);
    setStep(2);
  };

  const runImport = (): void => {
    let created = 0;
    let updated = 0;
    let skipped = 0;
    const newDepts = new Set<string>();
    rows.forEach((r) => {
      if (r.action === 'skip') {
        skipped++;
        return;
      }
      if (r.errors.length) return;
      if (r.dept && !db.departments.includes(r.dept) && createDept) {
        api.update((d) => {
          if (r.dept && !d.departments.includes(r.dept)) d.departments.push(r.dept);
        });
        if (r.dept) newDepts.add(r.dept);
      }
      if (r.action === 'update' && r.matchId != null) {
        const id = r.matchId;
        api.updateUser(id, {
          name: String(r.name).trim(), email: r.email ?? '', title: String(r.title).trim(),
          dept: r.dept ?? '', role: (r.role ?? 'EMPLOYEE') as Role,
          gender: r.gender ?? '', employmentStatus: r.status ?? 'Confirmed',
          dateJoined: r.joined ?? todayISO(), annualTier: Number(r.tier ?? 10),
        });
        updated++;
      } else {
        const year = new Date().getFullYear();
        let nid = 0;
        api.update((d) => {
          nid = Math.max(...d.users.map((u) => u.id), 0) + 1;
          d.users.push({
            id: nid, staffId: r.staffId || `EMP-${String(nid).padStart(4, '0')}`,
            reg_number: r.reg ?? `JB${1000 + nid}`,
            name: String(r.name).trim(), email: r.email ?? '', title: String(r.title).trim(),
            dept: r.dept ?? '', role: (r.role ?? 'EMPLOYEE') as Role,
            supervisorId: r.supId, gender: r.gender ?? '', employmentStatus: r.status ?? 'Confirmed',
            dateJoined: r.joined ?? todayISO(), annualTier: Number(r.tier ?? 10),
            photo: null, prefs: { sound: true }, active: true,
            passwordHash: hashPassword('password'), must_change_password: true,
          });
          d.types.forEach((t) => d.entitlements.push({ userId: nid, type: t.name, year, days: t.entitlement }));
          d.nextId = Math.max(d.nextId, nid + 1);
        });
        void nid;
        created++;
      }
    });
    api.appendRecord('HR', `Bulk import: ${created} created, ${updated} updated, ${skipped} skipped${newDepts.size ? ` (new departments: ${[...newDepts].join(', ')})` : ''}`);
    api.notify({ userId: (db.users.find((u) => u.id === 1)?.id ?? 1), title: 'Import finished', body: `${created} created, ${updated} updated, ${skipped} skipped.`, actor: { id: 0, name: 'HR', title: '' }, link: { view: 'employees', leaveId: 0 } });
    setDone(`Done. ${created} created, ${updated} updated, ${skipped} skipped.${newDepts.size ? ` New departments: ${[...newDepts].join(', ')}` : ''}`);
    onToast(`Import done: ${created} created, ${updated} updated, ${skipped} skipped.`);
    setStep(3);
  };

  const errorCsv = (): void => {
    const bad = rows.filter((r) => r.errors.length);
    const lines = ['Row,Full Name,Reg Number,Email,Job Title,Department,Role,Reason']
      .concat(bad.map((r) => [r.line, r.name, r.reg, r.email, r.title, r.dept, r.role, r.errors.join(' | ')].map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')))
      .join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([lines], { type: 'text/csv' }));
    a.download = 'import-errors.csv';
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  };

  const templateCsv = (): void => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([`${IMPORT_TEMPLATE_HEAD}\n`], { type: 'text/csv' }));
    a.download = 'employee-import-template.csv';
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  };

  const templateXlsx = async (): Promise<void> => {
    const XLSX = await import('xlsx');
    const wb = XLSX.utils.book_new();
    const head = ['Full Name', 'Reg Number', 'Email', 'Job Title', 'Department', 'Role', 'Staff ID', 'Supervisor Reg', 'Gender', 'Employment Status', 'Date Joined', 'Annual Leave Days'];
    const ws = XLSX.utils.aoa_to_sheet([head, ['Adaeze Obi', 'JB1001', 'adaeze.obi@jbfarms.ng', 'Field Assistant', 'Plantations', 'Employee', '', 'JB1020', 'F', 'Confirmed', '15/03/2023', 15]]);
    ws['!cols'] = head.map(() => ({ wch: 22 }));
    XLSX.utils.book_append_sheet(wb, ws, 'Employees');
    const notes = [
      ['Allowed values'],
      ['Reg Number: JB plus digits (e.g. JB1001). Missing numbers are auto-assigned.'],
      ['Role: Employee, Supervisor, Manager, HR Officer, HR Manager'],
      ['Gender: M or F (Male/Female also accepted)'],
      ['Employment Status: Confirmed, Probation or Contract'],
      ['Annual Leave Days: 10, 15 or 20 (anything else becomes 10)'],
      ['Date Joined: DD/MM/YYYY, ISO dates, or Excel dates'],
      ['Supervisor Reg: must exist, ideally in the same department (email also accepted)'],
      ['Duplicate registration numbers in the file are rejected; existing accounts update only if the Update box is ticked.'],
      ['New accounts start with the default password and must change it on first login.'],
    ];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(notes), 'Notes');
    XLSX.writeFile(wb, 'employee-import-template.xlsx');
  };

  const counts = importCounts(rows);
  const visible = errOnly ? rows.filter((r) => r.errors.length) : rows;

  return (
    <div className="card" style={{ padding: '18px 14px' }}>
      <div className="row" style={{ padding: '0 6px 10px' }}>
        <h2 style={{ fontSize: 15 }}>Employees</h2>
        <div style={{ display: 'flex', gap: 8 }}>
          <button type="button" className="btn ghost" id="importEmpBtn" onClick={() => { setImportOpen(true); setStep(1); setRows([]); setFileName(''); setDone(null); }}>
            Import employees
          </button>
          <button type="button" className="btn primary" id="addEmpBtn" onClick={openAdd}>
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
                      {u.name.split(' ').map((p) => p[0]).slice(0, 2).join('').toUpperCase()}
                    </div>
                    <div>
                      <strong>{u.name}</strong>
                      <small>
                        {u.email} • {u.staffId}
                      </small>
                    </div>
                  </div>
                </td>
                <td>{u.dept}</td>
                <td>{u.role}</td>
                <td>{db.users.find((x) => x.id === u.supervisorId)?.name ?? '—'}</td>
                <td>
                  <select className="sel" data-tier={u.id} value={entitlementDays(db, u.id, 'Annual Leave')} onChange={(e) => setTier(u.id, Number(e.target.value))} title="Annual leave days per year">
                    {[10, 15, 20].map((d) => (
                      <option key={d} value={d}>
                        {d} days
                      </option>
                    ))}
                  </select>
                </td>
                <td>{u.active ? <span className="status Approved">Active</span> : <span className="status Cancelled">Inactive</span>}</td>
                <td>
                  <button type="button" className="mini" data-empedit={u.id} onClick={() => openEdit(u)}>
                    Edit
                  </button>
                  <button type="button" className="mini" data-empact={u.id} onClick={() => toggleActive(u)}>
                    {u.active ? 'Deactivate' : 'Activate'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Dialog id="empDlg" title={editingId ? 'Edit employee' : 'Add employee'} open={editingId != null} onClose={() => setEditingId(null)}>
        <form id="empForm" className="pad" onSubmit={saveEmp}>
          <div className="form-grid">
            <label className="f">
              Full name
              <input required name="name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </label>
            <label className="f">
              Email
              <input required type="email" name="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            </label>
            <label className="f">
              Job title
              <input required name="title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
            </label>
            <label className="f">
              Department
              <select className="sel" name="dept" id="empDeptSel" value={form.dept} onChange={(e) => setForm({ ...form, dept: e.target.value })}>
                {db.departments.map((d) => (
                  <option key={d}>{d}</option>
                ))}
              </select>
            </label>
            <label className="f">
              Role
              <select className="sel" name="role" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as Role })}>
                {ROLES.map((r) => (
                  <option key={r}>{r}</option>
                ))}
              </select>
            </label>
            <label className="f">
              Supervisor
              <select className="sel" name="supervisorId" id="empSupSel" value={form.supervisorId} onChange={(e) => setForm({ ...form, supervisorId: e.target.value })}>
                <option value="">— None (routes to HR) —</option>
                {db.users.filter((u) => u.active && u.id !== editingId).map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="f">
              Gender
              <select className="sel" name="gender" value={form.gender} onChange={(e) => setForm({ ...form, gender: e.target.value })}>
                <option value="">—</option>
                <option>Female</option>
                <option>Male</option>
              </select>
            </label>
            <label className="f">
              Employment status
              <select className="sel" name="employmentStatus" value={form.employmentStatus} onChange={(e) => setForm({ ...form, employmentStatus: e.target.value })}>
                <option>Confirmed</option>
                <option>Probation</option>
                <option>Contract</option>
              </select>
            </label>
            <label className="f">
              Date joined
              <input type="date" name="dateJoined" value={form.dateJoined} onChange={(e) => setForm({ ...form, dateJoined: e.target.value })} />
            </label>
            <label className="f">
              Annual tier (days)
              <select className="sel" name="annualTier" value={form.annualTier} onChange={(e) => setForm({ ...form, annualTier: Number(e.target.value) })}>
                <option value={10}>10</option>
                <option value={15}>15</option>
                <option value={20}>20</option>
              </select>
            </label>
          </div>
          <div className="row" style={{ justifyContent: 'flex-end', marginTop: 14 }}>
            <button type="button" className="btn ghost" onClick={() => setEditingId(null)}>
              Cancel
            </button>
            <button type="submit" className="btn primary">
              Save employee
            </button>
          </div>
        </form>
      </Dialog>

      <Dialog id="importDlg" title="Import employees" open={importOpen} onClose={() => { setImportOpen(false); setStep(1); }} wide>
        <p className="muted">Excel (.xlsx, .xls) or CSV, max 5 MB / 2,000 rows. Nothing leaves this device.</p>
        <div id="impStep1" style={{ display: step === 1 ? undefined : 'none' }}>
          <div id="impDrop" style={{ marginTop: 12, border: '2px dashed rgba(15,118,110,.4)', borderRadius: 14, padding: 26, textAlign: 'center', cursor: 'pointer' }} onClick={() => fileRef.current?.click()}>
            Drop a file here, or{' '}
            <button type="button" className="btn primary" id="impPick" onClick={(e) => { e.stopPropagation(); fileRef.current?.click(); }}>
              Choose file
            </button>
            <input ref={fileRef} type="file" id="impFile" accept=".xlsx,.xls,.csv" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void pickFile(f); }} />
            <p className="muted" id="impFileName" style={{ margin: '8px 0 0' }}>
              {fileName}
            </p>
          </div>
          <div className="row" style={{ marginTop: 12 }}>
            <button type="button" className="btn ghost" id="impTplXlsx" onClick={() => void templateXlsx()}>
              Download template (xlsx)
            </button>
            <button type="button" className="btn ghost" id="impTplCsv" onClick={templateCsv}>
              Download template (csv)
            </button>
          </div>
          <div style={{ display: 'grid', gap: 8, marginTop: 12 }}>
            <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13 }}>
              <input type="checkbox" id="impUpdate" checked={updateExisting} onChange={(e) => setUpdateExisting(e.target.checked)} style={{ width: 'auto' }} /> Update
              existing employees matched by registration number (otherwise duplicates are skipped)
            </label>
            <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13 }}>
              <input type="checkbox" id="impNewDept" checked={createDept} onChange={(e) => setCreateDept(e.target.checked)} style={{ width: 'auto' }} /> Create
              missing departments
            </label>
          </div>
          <div className="row" style={{ justifyContent: 'flex-end', marginTop: 14 }}>
            <button type="button" className="btn primary" id="impToReview" disabled={!rows.length} onClick={toReview}>
              Review →
            </button>
          </div>
        </div>
        <div id="impStep2" style={{ display: step === 2 ? undefined : 'none' }}>
          <div className="row" style={{ marginTop: 12, flexWrap: 'wrap' }}>
            <span className="chip" id="impCounts">
              {rows.length} rows: {counts.ok} valid, {counts.warn} warnings, {counts.err} errors
            </span>
            <button type="button" className="btn ghost" id="impErrOnly" onClick={() => setErrOnly((v) => !v)}>
              {errOnly ? 'Show all rows' : 'Show errors only'}
            </button>
          </div>
          <div className="tablewrap" style={{ marginTop: 10, maxHeight: '46vh', overflow: 'auto' }}>
            <table style={{ minWidth: 760 }}>
              <thead>
                <tr>
                  <th>Row</th>
                  <th>Name</th>
                  <th>Reg No.</th>
                  <th>Email</th>
                  <th>Dept</th>
                  <th>Role</th>
                  <th>Status</th>
                  <th>Reason</th>
                </tr>
              </thead>
              <tbody id="impTbody">
                {visible.map((r, i) => (
                  <tr key={i}>
                    <td>{r.line}</td>
                    <td>{r.name}</td>
                    <td>{r.reg}</td>
                    <td>{r.email}</td>
                    <td>{r.dept}</td>
                    <td>{r.role}</td>
                    <td>{r.action === 'skip' ? 'Skipped' : r.errors.length ? 'Error' : r.warnings.length ? 'Warning' : 'Valid'}</td>
                    <td>{[...r.errors, ...r.warnings].join(' ')}</td>
                  </tr>
                ))}
                {visible.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="muted">
                      No rows to show.
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
          <div className="row" style={{ justifyContent: 'space-between', marginTop: 14 }}>
            <button type="button" className="btn ghost" id="impBack1" onClick={() => setStep(1)}>
              ← Back
            </button>
            <button type="button" className="btn primary" id="impRun" onClick={runImport}>
              Import
            </button>
          </div>
        </div>
        <div id="impStep3" style={{ display: step === 3 ? undefined : 'none' }}>
          <div id="impDone" style={{ marginTop: 12 }}>
            {done ? (
              <p>
                <b>Done.</b> {done}
              </p>
            ) : null}
          </div>
          <div className="row" style={{ marginTop: 14, flexWrap: 'wrap' }}>
            <button type="button" className="btn ghost" id="impErrCsv" onClick={errorCsv} disabled={!rows.some((r) => r.errors.length)}>
              Download error report (csv)
            </button>
            <button type="button" className="btn primary" id="impDoneBtn" onClick={() => { setImportOpen(false); setStep(1); setRows([]); }}>
              Done
            </button>
          </div>
        </div>
      </Dialog>
    </div>
  );
}
