// Port of the import dialog (js/pages + js/import.js UI) using the xlsx npm package.
import { useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import { useApp } from '../app/store';
import { audit, notify } from '../lib/notifications';
import { applyImport, importCounts, mapRows, validateRows, TEMPLATE_HEAD } from '../lib/importer';
import type { ImportRow } from '../lib/importer';
import Modal from './Modal';

export default function ImportDialog() {
  const { db, currentUser, dialog, closeDialog, commit, toast } = useApp();
  const open = dialog?.name === 'import';
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [rows, setRows] = useState<ImportRow[]>([]);
  const [fileName, setFileName] = useState('');
  const [errOnly, setErrOnly] = useState(false);
  const [update, setUpdate] = useState(false);
  const [newDept, setNewDept] = useState(false);
  const [done, setDone] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  if (!currentUser) return null;
  const allowed = currentUser.role === 'HR_MANAGER' || currentUser.role === 'HR_OFFICER';

  const reset = () => {
    setStep(1);
    setRows([]);
    setFileName('');
    setErrOnly(false);
    setDone('');
    if (fileRef.current) fileRef.current.value = '';
  };

  const checkFile = (f: File) => {
    if (!/\.(xlsx|xls|csv)$/i.test(f.name)) {
      toast('Excel or CSV only.');
      return;
    }
    if (f.size > 5 * 1024 * 1024) {
      toast('File too large (max 5 MB).');
      return;
    }
    const rd = new FileReader();
    rd.onload = () => {
      try {
        const wb = XLSX.read(rd.result, { type: 'array' });
        const ws = wb.Sheets[wb.SheetNames[0]];
        const matrix = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: null, raw: true }) as unknown[][];
        if (!matrix.length) throw new Error('empty');
        if (matrix.length - 1 > 2000) {
          toast('Too many rows (max 2,000).');
          return;
        }
        const mapped = mapRows(matrix).map((r) => ({ ...r, _rawTier: r.tier, _rawStatus: r.status, joinedRaw: r.joined }));
        setRows(mapped);
        setFileName(f.name + ' — ' + mapped.length + ' data rows');
      } catch {
        toast('Could not read that file.');
      }
    };
    rd.readAsArrayBuffer(f);
  };

  const toReview = () => {
    if (!rows.length) return;
    const next = rows.map((r) => ({ ...r }));
    validateRows(db, next, { update, createDept: newDept });
    setRows(next);
    setErrOnly(false);
    setStep(2);
  };

  const run = () => {
    const next = rows.map((r) => ({ ...r, errors: [...r.errors], warnings: [...r.warnings] }));
    let created = 0;
    let updated = 0;
    let skipped = 0;
    let newDepts: string[] = [];
    commit((d) => {
      const res = applyImport(d, next, { update, createDept: newDept });
      created = res.created;
      updated = res.updated;
      skipped = res.skipped;
      newDepts = res.newDepts;
      audit(d, currentUser, `Bulk import: ${created} created, ${updated} updated, ${skipped} skipped${newDepts.length ? ' (new departments: ' + newDepts.join(', ') + ')' : ''}`);
      notify(d, currentUser.id, 'Import finished', `${created} created, ${updated} updated, ${skipped} skipped.`, { view: 'employees' }, { id: currentUser.id, name: currentUser.name, title: currentUser.title });
    });
    setDone(
      `<p><b>Done.</b> ${created} created, ${updated} updated, ${skipped} skipped.</p>` +
        (newDepts.length ? `<p class="muted">New departments: ${newDepts.join(', ')}</p>` : ''),
    );
    toast(`Import done: ${created} created, ${updated} updated, ${skipped} skipped.`);
    setStep(3);
  };

  const errorCsv = () => {
    const bad = rows.filter((r) => r.errors.length);
    const head = ['Row', 'Full Name', 'Reg Number', 'Email', 'Job Title', 'Department', 'Role', 'Reason'];
    const lines = [head.join(',')].concat(
      bad.map((r) =>
        [r.line, r.name, r.reg, r.email, r.title, r.dept, r.role, r.errors.join(' | ')]
          .map((v) => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"')
          .join(','),
      ),
    );
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/csv' }));
    a.download = 'import-errors.csv';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  };

  const templateXlsx = () => {
    const wb = XLSX.utils.book_new();
    const head = TEMPLATE_HEAD;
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

  const templateCsv = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([TEMPLATE_HEAD.join(',') + '\n'], { type: 'text/csv' }));
    a.download = 'employee-import-template.csv';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  };

  const c = importCounts(rows);
  const shown = rows.filter((r) => !errOnly || r.errors.length);

  return (
    <Modal id="importDlg" open={!!open} wide onClose={() => { reset(); closeDialog(); }}>
      <div className="pad" style={{ padding: 22, minWidth: 'min(880px,94vw)' }}>
        <div className="row">
          <h2 style={{ fontSize: 16 }}>Import employees</h2>
          <button className="x" aria-label="Close" onClick={() => { reset(); closeDialog(); }}>
            ×
          </button>
        </div>
        {!allowed ? (
          <p className="muted">Import is for HR roles.</p>
        ) : (
          <>
            <p className="muted">Excel (.xlsx, .xls) or CSV, max 5 MB / 2,000 rows. Nothing leaves this device.</p>
            {step === 1 && (
              <div id="impStep1">
                <div
                  id="impDrop"
                  style={{ marginTop: 12, border: '2px dashed rgba(15,118,110,.4)', borderRadius: 14, padding: 26, textAlign: 'center', cursor: 'pointer' }}
                  onClick={() => fileRef.current?.click()}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    const f = e.dataTransfer?.files?.[0];
                    if (f) checkFile(f);
                  }}
                >
                  Drop a file here, or{' '}
                  <button className="btn primary" type="button" onClick={(e) => { e.stopPropagation(); fileRef.current?.click(); }}>
                    Choose file
                  </button>
                  <input ref={fileRef} type="file" id="impFile" accept=".xlsx,.xls,.csv" hidden onChange={(e) => { if (e.target.files?.[0]) checkFile(e.target.files[0]); }} />
                  <p className="muted" id="impFileName" style={{ margin: '8px 0 0' }}>
                    {fileName}
                  </p>
                </div>
                <div className="row" style={{ marginTop: 12, flexWrap: 'wrap' }}>
                  <button className="btn ghost" type="button" onClick={templateXlsx}>
                    Download template (xlsx)
                  </button>
                  <button className="btn ghost" type="button" onClick={templateCsv}>
                    Download template (csv)
                  </button>
                </div>
                <div style={{ display: 'grid', gap: 8, marginTop: 12 }}>
                  <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13 }}>
                    <input type="checkbox" id="impUpdate" checked={update} onChange={(e) => setUpdate(e.target.checked)} style={{ width: 'auto' }} /> Update existing
                    employees matched by registration number (otherwise duplicates are skipped)
                  </label>
                  <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13 }}>
                    <input type="checkbox" id="impNewDept" checked={newDept} onChange={(e) => setNewDept(e.target.checked)} style={{ width: 'auto' }} /> Create missing
                    departments
                  </label>
                </div>
                <div className="row" style={{ justifyContent: 'flex-end', marginTop: 14 }}>
                  <button className="btn primary" type="button" disabled={!rows.length} onClick={toReview}>
                    Review →
                  </button>
                </div>
              </div>
            )}
            {step === 2 && (
              <div id="impStep2">
                <div className="row" style={{ marginTop: 12, flexWrap: 'wrap' }}>
                  <span className="chip" id="impCounts">
                    {rows.length} rows: {c.ok} valid, {c.warn} warnings, {c.err} errors
                  </span>
                  <button className="btn ghost" type="button" onClick={() => setErrOnly((v) => !v)}>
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
                      {shown.map((r, i) => {
                        const st = r.action === 'skip' ? 'Skipped' : r.errors.length ? 'Error' : r.warnings.length ? 'Warning' : 'Valid';
                        return (
                          <tr key={i}>
                            <td>{r.line}</td>
                            <td>{String(r.name || '')}</td>
                            <td>{r.reg}</td>
                            <td>{r.email}</td>
                            <td>{r.dept}</td>
                            <td>{r.role}</td>
                            <td>{st}</td>
                            <td>{r.errors.concat(r.warnings).join(' ')}</td>
                          </tr>
                        );
                      })}
                      {!shown.length && (
                        <tr>
                          <td colSpan={8} className="muted">
                            No rows to show.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
                <div className="row" style={{ justifyContent: 'space-between', marginTop: 14 }}>
                  <button className="btn ghost" type="button" onClick={() => setStep(1)}>
                    ← Back
                  </button>
                  <button className="btn primary" type="button" onClick={run}>
                    Import
                  </button>
                </div>
              </div>
            )}
            {step === 3 && (
              <div id="impStep3">
                <div id="impDone" style={{ marginTop: 12 }} dangerouslySetInnerHTML={{ __html: done }} />
                <div className="row" style={{ marginTop: 14, flexWrap: 'wrap' }}>
                  <button className="btn ghost" type="button" onClick={errorCsv}>
                    Download error report (csv)
                  </button>
                  <button className="btn primary" type="button" onClick={() => { reset(); closeDialog(); }}>
                    Done
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}
