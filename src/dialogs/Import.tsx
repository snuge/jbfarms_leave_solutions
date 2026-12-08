import { useRef, useState } from 'react';
import type { User } from '../types';
import { csvDownload } from '../lib/core';
import { audit, getDb, notify, saveDb } from '../lib/db';
import {
  applyImportRows, downloadTemplateCsv, downloadTemplateXlsx, parseImportFile,
  validateRows, type ImportRow,
} from '../lib/importXlsx';
import { Dlg, DlgHead } from '../components/Dlg';
import { useUI } from '../state/ui';

// Spreadsheet employee import: pick → review → import. Nothing leaves the device.
export function ImportDialog({ user }: { user: User }) {
  const { modal, closeModal, toast, showView } = useUI();
  const [rows, setRows] = useState<ImportRow[]>([]);
  const [fileName, setFileName] = useState('');
  const [step, setStep] = useState(1);
  const [errOnly, setErrOnly] = useState(false);
  const [update, setUpdate] = useState(false);
  const [newDept, setNewDept] = useState(false);
  const [done, setDone] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const open = modal.name === 'import';
  if (!open) return null;

  const counts = (() => {
    const c = { ok: 0, warn: 0, err: 0 };
    rows.forEach((r) => {
      if (r.action === 'skip') c.warn++;
      else if (r.errors.length) c.err++;
      else if (r.warnings.length) c.warn++;
      else c.ok++;
    });
    return c;
  })();

  async function pick(f: File | undefined) {
    if (!f) return;
    if (!/\.(xlsx|xls|csv)$/i.test(f.name)) {
      toast('Excel or CSV only.');
      return;
    }
    if (f.size > 5 * 1024 * 1024) {
      toast('File too large (max 5 MB).');
      return;
    }
    try {
      const { rows: r, fileName: fn } = await parseImportFile(f);
      setRows(r);
      setFileName(fn + ' — ' + r.length + ' data rows');
    } catch {
      toast('Could not read that file.');
    }
  }

  return (
    <Dlg open onClose={() => { setStep(1); setRows([]); closeModal(); }} wide>
      <DlgHead title="Import employees" onClose={closeModal} />
      <p className="muted">Excel (.xlsx, .xls) or CSV, max 5 MB / 2,000 rows. Nothing leaves this device.</p>
      {step === 1 ? (
        <div id="impStep1">
          <div
            id="impDrop" style={{ marginTop: 12, border: '2px dashed rgba(15,118,110,.4)', borderRadius: 14, padding: 26, textAlign: 'center', cursor: 'pointer' }}
            onClick={() => fileRef.current?.click()}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              void pick(e.dataTransfer?.files?.[0]);
            }}
          >
            Drop a file here, or <button className="btn primary" type="button" onClick={(e) => { e.stopPropagation(); fileRef.current?.click(); }}>Choose file</button>
            <input type="file" accept=".xlsx,.xls,.csv" hidden ref={fileRef} onChange={(e) => void pick(e.target.files?.[0])} />
            <p className="muted" id="impFileName" style={{ margin: '8px 0 0' }}>{fileName}</p>
          </div>
          <div className="row" style={{ marginTop: 12, flexWrap: 'wrap' }}>
            <button className="btn ghost" type="button" onClick={() => downloadTemplateXlsx()}>Download template (xlsx)</button>
            <button className="btn ghost" type="button" onClick={() => downloadTemplateCsv()}>Download template (csv)</button>
          </div>
          <div style={{ display: 'grid', gap: 8, marginTop: 12 }}>
            <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13 }}><input type="checkbox" style={{ width: 'auto' }} checked={update} onChange={(e) => setUpdate(e.target.checked)} /> Update existing employees matched by registration number (otherwise duplicates are skipped)</label>
            <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13 }}><input type="checkbox" style={{ width: 'auto' }} checked={newDept} onChange={(e) => setNewDept(e.target.checked)} /> Create missing departments</label>
          </div>
          <div className="row" style={{ justifyContent: 'flex-end', marginTop: 14 }}>
            <button
              className="btn primary" type="button" disabled={!rows.length}
              onClick={() => {
                setRows(validateRows(getDb(), rows, { update, createDept: newDept }));
                setErrOnly(false);
                setStep(2);
              }}
            >
              Review →
            </button>
          </div>
        </div>
      ) : null}
      {step === 2 ? (
        <div id="impStep2">
          <div className="row" style={{ marginTop: 12, flexWrap: 'wrap' }}>
            <span className="chip" id="impCounts">{rows.length} rows: {counts.ok} valid, {counts.warn} warnings, {counts.err} errors</span>
            <button className="btn ghost" type="button" onClick={() => setErrOnly((v) => !v)}>{errOnly ? 'Show all rows' : 'Show errors only'}</button>
          </div>
          <div className="tablewrap" style={{ marginTop: 10, maxHeight: '46vh', overflow: 'auto' }}>
            <table style={{ minWidth: 760 }}>
              <thead><tr><th>Row</th><th>Name</th><th>Reg No.</th><th>Email</th><th>Dept</th><th>Role</th><th>Status</th><th>Reason</th></tr></thead>
              <tbody id="impTbody">
                {rows.filter((r) => !errOnly || r.errors.length).map((r, i) => {
                  const st = r.action === 'skip' ? 'Skipped' : r.errors.length ? 'Error' : r.warnings.length ? 'Warning' : 'Valid';
                  return <tr key={i}><td>{r.line}</td><td>{r.name || ''}</td><td>{r.reg}</td><td>{r.email || ''}</td><td>{r.dept || ''}</td><td>{r.role || ''}</td><td>{st}</td><td>{r.errors.concat(r.warnings).join(' ')}</td></tr>;
                })}
              </tbody>
            </table>
          </div>
          <div className="row" style={{ justifyContent: 'space-between', marginTop: 14 }}>
            <button className="btn ghost" type="button" onClick={() => setStep(1)}>← Back</button>
            <button
              className="btn primary" type="button"
              onClick={() => {
                const d = getDb();
                const r = applyImportRows(d, rows, newDept);
                audit(user, `Bulk import: ${r.created} created, ${r.updated} updated, ${r.skipped} skipped${r.newDepts.length ? ' (new departments: ' + r.newDepts.join(', ') + ')' : ''}`);
                notify(user.id, 'Import finished', `${r.created} created, ${r.updated} updated, ${r.skipped} skipped.`, { view: 'employees' }, { id: user.id, name: user.name, title: user.title });
                saveDb();
                toast(`Import done: ${r.created} created, ${r.updated} updated, ${r.skipped} skipped.`);
                setDone(`Done. ${r.created} created, ${r.updated} updated, ${r.skipped} skipped.${r.newDepts.length ? ' New departments: ' + r.newDepts.join(', ') : ''}`);
                setStep(3);
              }}
            >
              Import
            </button>
          </div>
        </div>
      ) : null}
      {step === 3 ? (
        <div id="impStep3">
          <div id="impDone" style={{ marginTop: 12 }}><p><b>Done.</b> {done}</p></div>
          <div className="row" style={{ marginTop: 14, flexWrap: 'wrap' }}>
            <button
              className="btn ghost" type="button"
              onClick={() => csvDownload(
                [['Row', 'Full Name', 'Reg Number', 'Email', 'Job Title', 'Department', 'Role', 'Reason'],
                  ...rows.filter((r) => r.errors.length).map((r) => [String(r.line), r.name ?? '', r.reg, r.email ?? '', r.title ?? '', r.dept ?? '', r.role ?? '', r.errors.join(' | ')])],
                'import-errors.csv',
              )}
            >
              Download error report (csv)
            </button>
            <button className="btn primary" type="button" onClick={() => { setStep(1); setRows([]); closeModal(); showView('employees'); }}>Done</button>
          </div>
        </div>
      ) : null}
    </Dlg>
  );
}
