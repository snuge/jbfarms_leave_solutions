import { useRef, useState } from 'react';
import type { User } from '../types';
import { csvDownload } from '../lib/core';
import { audit, getDb, invokeManageStaff, notify, saveDb } from '../lib/db';
import {
  applyImportRows, downloadTemplateCsv, downloadTemplateXlsx, parseImportFile,
  validateRows, type ImportRow,
} from '../lib/importXlsx';
import { isSupabaseConfigured } from '../lib/supabase';
import { Dlg, DlgHead } from '../components/Dlg';
import { Badge, Button } from '../components/ui';
import { useUI } from '../state/ui';

export function ImportDialog({ user }: { user: User }) {
  const { modal, closeModal, toast, showView } = useUI();
  const [rows, setRows] = useState<ImportRow[]>([]);
  const [fileName, setFileName] = useState('');
  const [step, setStep] = useState(1);
  const [errOnly, setErrOnly] = useState(false);
  const [update, setUpdate] = useState(false);
  const [newDept, setNewDept] = useState(false);
  const [importing, setImporting] = useState(false);
  const [done, setDone] = useState('');
  const [serverErrors, setServerErrors] = useState<string[]>([]);
  const fileRef = useRef<HTMLInputElement>(null);

  if (modal.name !== 'import') return null;

  const closeAndReset = () => {
    setStep(1);
    setRows([]);
    setFileName('');
    setErrOnly(false);
    setDone('');
    setServerErrors([]);
    setImporting(false);
    closeModal();
  };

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
    <Dlg open onClose={closeAndReset} wide>
      <DlgHead title="Import employees" onClose={closeAndReset} />
      <p className="text-xs text-gray-500 dark:text-zinc-400 m-0 mb-4">
        Excel (.xlsx, .xls) or CSV, max 5 MB / 2,000 rows.
      </p>

      {step === 1 ? (
        <div className="flex flex-col gap-4">
          <div
            onClick={() => fileRef.current?.click()}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              void pick(e.dataTransfer?.files?.[0]);
            }}
            className="border-2 border-dashed border-emerald-600/35 hover:border-emerald-600 rounded-2xl p-7 text-center cursor-pointer bg-gray-50/70 dark:bg-zinc-900/50 transition-colors"
          >
            <div className="text-xs text-gray-600 dark:text-zinc-300 flex items-center justify-center gap-2 flex-wrap">
              <span>Drop a spreadsheet here, or</span>
              <Button variant="primary" size="sm" type="button" onClick={(e) => { e.stopPropagation(); fileRef.current?.click(); }}>Choose file</Button>
            </div>
            <input type="file" accept=".xlsx,.xls,.csv" hidden ref={fileRef} onChange={(e) => void pick(e.target.files?.[0])} />
            {fileName ? <p className="text-xs font-medium text-[#046a38] dark:text-emerald-400 mt-2 mb-0">{fileName}</p> : null}
          </div>

          <div className="flex flex-wrap gap-2">
            <Button variant="ghost" size="sm" type="button" onClick={() => downloadTemplateXlsx()}>Download template (xlsx)</Button>
            <Button variant="ghost" size="sm" type="button" onClick={() => downloadTemplateCsv()}>Download template (csv)</Button>
          </div>

          <div className="flex flex-col gap-2 text-xs text-gray-700 dark:text-zinc-300">
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" className="w-4 h-4 accent-[#046a38]" checked={update} onChange={(e) => setUpdate(e.target.checked)} />
              Update existing employees matched by registration number
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" className="w-4 h-4 accent-[#046a38]" checked={newDept} onChange={(e) => setNewDept(e.target.checked)} />
              Create missing departments automatically
            </label>
          </div>

          <div className="flex justify-end pt-3 border-t border-gray-100 dark:border-zinc-800">
            <Button
              variant="primary"
              type="button"
              disabled={!rows.length}
              onClick={() => {
                setRows(validateRows(getDb(), rows, { update, createDept: newDept }));
                setErrOnly(false);
                setStep(2);
              }}
            >
              Review →
            </Button>
          </div>
        </div>
      ) : null}

      {step === 2 ? (
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Badge tone="neutral">{rows.length} rows: {counts.ok} valid, {counts.warn} warnings, {counts.err} errors</Badge>
            <Button variant="ghost" size="sm" type="button" onClick={() => setErrOnly((v) => !v)}>{errOnly ? 'Show all rows' : 'Show errors only'}</Button>
          </div>
          <div className="max-h-[46vh] overflow-auto rounded-xl border border-gray-200 dark:border-zinc-800">
            <table className="w-full min-w-[700px] border-collapse text-xs">
              <thead>
                <tr className="border-b border-gray-200 dark:border-zinc-800 bg-gray-50 dark:bg-zinc-900 text-left text-[11px] font-medium text-gray-500">
                  <th className="py-2 px-2">Row</th><th className="py-2 px-2">Name</th><th className="py-2 px-2">Reg No.</th>
                  <th className="py-2 px-2">Email</th><th className="py-2 px-2">Dept</th><th className="py-2 px-2">Role</th>
                  <th className="py-2 px-2">Status</th><th className="py-2 px-2">Reason</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-zinc-800">
                {rows.filter((r) => !errOnly || r.errors.length).map((r, i) => {
                  const st = r.action === 'skip' ? 'Skipped' : r.errors.length ? 'Error' : r.warnings.length ? 'Warning' : 'Valid';
                  return (
                    <tr key={i}>
                      <td className="py-2 px-2">{r.line}</td><td className="py-2 px-2">{r.name || ''}</td>
                      <td className="py-2 px-2">{r.reg}</td><td className="py-2 px-2">{r.email || ''}</td>
                      <td className="py-2 px-2">{r.dept || ''}</td><td className="py-2 px-2">{r.role || ''}</td>
                      <td className="py-2 px-2 font-semibold">{st}</td><td className="py-2 px-2 text-gray-500">{r.errors.concat(r.warnings).join(' ')}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="flex justify-between pt-3 border-t border-gray-100 dark:border-zinc-800">
            <Button variant="ghost" type="button" disabled={importing} onClick={() => setStep(1)}>← Back</Button>
            <Button
              variant="primary"
              type="button"
              disabled={importing}
              onClick={async () => {
                if (isSupabaseConfigured) {
                  setImporting(true);
                  const payloadRows = rows.filter((r) => !r.errors.length && r.action !== 'skip').map((r) => ({
                    line: r.line,
                    action: r.action,
                    matchId: r.matchId,
                    name: r.name,
                    reg: r.reg,
                    email: r.email,
                    title: r.title,
                    dept: r.dept,
                    role: r.role,
                    staffId: r.staffId,
                    supId: r.supId,
                    gender: r.gender,
                    status: r.status,
                    joined: r.joined,
                    tier: r.tier,
                  }));
                  const res = await invokeManageStaff<{
                    ok: boolean;
                    message?: string;
                    created?: number;
                    updated?: number;
                    skipped?: number;
                    newDepts?: string[];
                    errors?: string[];
                  }>({
                    action: 'bulk_import',
                    createDept: newDept,
                    rows: payloadRows,
                  });
                  setImporting(false);
                  if (!res.ok) {
                    toast(res.message || 'Bulk import failed.');
                    return;
                  }
                  const skippedTotal = (res.skipped || 0) + rows.filter((r) => r.action === 'skip').length;
                  const errs = Array.isArray(res.errors) ? res.errors : [];
                  setServerErrors(errs);
                  const summary = `${res.created || 0} created, ${res.updated || 0} updated, ${skippedTotal} skipped.${res.newDepts?.length ? ' New departments: ' + res.newDepts.join(', ') : ''}${errs.length ? ` ${errs.length} row error(s).` : ''}`;
                  toast(errs.length ? `Import finished with ${errs.length} error(s).` : 'Import complete.');
                  setDone(summary);
                  setStep(3);
                  return;
                }

                const d = getDb();
                const r = applyImportRows(d, rows, newDept);
                audit(user, `Bulk import: ${r.created} created, ${r.updated} updated, ${r.skipped} skipped${r.newDepts.length ? ' (new departments: ' + r.newDepts.join(', ') + ')' : ''}`);
                notify(user.id, 'Import finished', `${r.created} created, ${r.updated} updated, ${r.skipped} skipped.`, { view: 'employees' }, { id: user.id, name: user.name, title: user.title });
                saveDb();
                toast(`Import done: ${r.created} created, ${r.updated} updated, ${r.skipped} skipped.`);
                setDone(`${r.created} created, ${r.updated} updated, ${r.skipped} skipped.${r.newDepts.length ? ' New departments: ' + r.newDepts.join(', ') : ''}`);
                setStep(3);
              }}
            >
              {importing ? 'Importing...' : 'Import'}
            </Button>
          </div>
        </div>
      ) : null}

      {step === 3 ? (
        <div className="flex flex-col gap-4">
          <p className="text-sm text-gray-800 dark:text-gray-100 m-0"><strong>Done.</strong> {done}</p>
          {serverErrors.length ? (
            <div className="rounded-xl border border-red-200 dark:border-red-500/30 bg-red-50 dark:bg-red-500/10 p-3 text-xs text-red-700 dark:text-red-300 max-h-40 overflow-y-auto">
              <div className="font-semibold mb-1">Server row errors ({serverErrors.length}):</div>
              {serverErrors.map((msg, idx) => <div key={idx}>{msg}</div>)}
            </div>
          ) : null}
          <div className="flex flex-wrap justify-end gap-2 pt-3 border-t border-gray-100 dark:border-zinc-800">
            <Button
              variant="ghost"
              type="button"
              onClick={() => csvDownload(
                [['Row', 'Full Name', 'Reg Number', 'Email', 'Job Title', 'Department', 'Role', 'Reason'],
                  ...rows.filter((r) => r.errors.length).map((r) => [String(r.line), r.name ?? '', r.reg, r.email ?? '', r.title ?? '', r.dept ?? '', r.role ?? '', r.errors.join(' | ')])],
                'import-errors.csv',
              )}
            >
              Download error report (csv)
            </Button>
            <Button variant="primary" type="button" onClick={() => { closeAndReset(); showView('employees'); }}>Done</Button>
          </div>
        </div>
      ) : null}
    </Dlg>
  );
}
