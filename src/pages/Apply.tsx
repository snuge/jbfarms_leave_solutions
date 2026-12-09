import { useState } from 'react';
import type { User } from '../types';
import { annualNotice, fmt } from '../lib/core';
import { typeKeyForName } from '../lib/config';
import { balance, leaveEnd, nextWorkday, useDb, usedDays, workingDays } from '../lib/db';
import { eligibleTypeKeys, eligibility } from '../lib/policy';
import { submitLeave } from '../lib/workflow';
import { Button, Card, INPUT_CLS, SELECT_CLS } from '../components/ui';
import { useUI } from '../state/ui';

export function Apply({ user }: { user: User }) {
  const db = useDb();
  const { toast, showView } = useUI();
  const eligKeys = eligibleTypeKeys(user);
  const applyTypes = db.types.filter((t) => t.active && eligKeys.includes(typeKeyForName(t.name) as never));
  const [type, setType] = useState(applyTypes[0]?.name ?? 'Annual Leave');
  const [start, setStart] = useState('');
  const [days, setDays] = useState('');
  const [reason, setReason] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [err, setErr] = useState('');

  const daysN = Math.floor(+days || 0);
  const end = start && daysN > 0 ? leaveEnd(start, daysN, user.dept) : '';
  const wd = start && end ? workingDays(start, end, user.dept) : 0;
  const back = start && end ? nextWorkday(end, user.dept) : '';
  const b = balance(user.id, type);
  const tk = typeKeyForName(type);
  let extra = '';
  const elig = eligibility(user, tk, usedDays(user.id, 'Annual Leave', 'Approved'));
  if (!elig.ok && elig.reason) extra += ' · Not eligible: ' + elig.reason;
  else if (elig.unpaid) extra += ' · Unpaid leave';
  const note = annualNotice(start, tk);
  if (note) extra += ' · ' + note;

  return (
    <section id="view-apply" className="max-w-3xl mx-auto">
      <Card>
        <h2 className="text-base font-semibold text-gray-900 dark:text-gray-100 m-0">Apply for Leave</h2>
        <p className="text-xs text-gray-500 dark:text-zinc-400 mt-1 mb-5 leading-relaxed">
          Dates are inclusive. Working days exclude off-days and JB Farms public holidays (Security works Mon–Sat). Pending days deduct from your balance until decided; rejected or cancelled requests restore it.
        </p>
        <form
          id="applyForm"
          className="flex flex-col gap-5"
          onSubmit={(e) => {
            e.preventDefault();
            if (!start || !(daysN > 0)) {
              setErr('Enter a start date and the number of days.');
              return;
            }
            const endDate = leaveEnd(start, daysN, user.dept);
            if (file) {
              const ok = /\.(pdf|jpg|jpeg|png)$/i.test(file.name);
              if (!ok || file.size > 2 * 1024 * 1024) {
                setErr('Document must be PDF/JPG/PNG and under 2 MB.');
                return;
              }
            }
            const t = db.types.find((x) => x.name === type);
            if (t?.docRequired && !file) {
              setErr(type + ' requires a supporting document.');
              return;
            }
            const finish = (dataUrl: string) => {
              const r = submitLeave({ userId: user.id, type, start, end: endDate, reason, doc: file?.name || '', docData: dataUrl });
              if (!r.ok) {
                setErr(r.message);
                return;
              }
              setErr('');
              setReason('');
              setFile(null);
              toast(r.message);
              showView('myapps');
            };
            if (file && file.size <= 1536 * 1024) {
              const r = new FileReader();
              r.onload = () => finish(String(r.result || ''));
              r.onerror = () => finish('');
              r.readAsDataURL(file);
            } else {
              if (file) toast('File is large; only its name was kept.');
              finish('');
            }
          }}
        >
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <label className="grid gap-1.5 text-xs font-semibold text-gray-700 dark:text-zinc-300">
              Leave type
              <select className={SELECT_CLS + ' w-full py-2.5!'} name="type" value={type} onChange={(e) => setType(e.target.value)}>
                {applyTypes.map((t) => <option key={t.id}>{t.name}</option>)}
              </select>
            </label>
            <label className="grid gap-1.5 text-xs font-semibold text-gray-700 dark:text-zinc-300">
              Supporting document (PDF/JPG/PNG, max 2 MB)
              <input type="file" name="doc" accept=".pdf,.jpg,.jpeg,.png" className={INPUT_CLS + ' py-1.5! text-xs!'} onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
            </label>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <label className="grid gap-1.5 text-xs font-semibold text-gray-700 dark:text-zinc-300">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-5 h-5 rounded-full bg-[#046a38] text-white text-[11px] font-bold grid place-items-center">1</span>
                Start date
              </span>
              <input required type="date" name="start" className={INPUT_CLS} value={start} onChange={(e) => setStart(e.target.value)} />
            </label>
            <label className="grid gap-1.5 text-xs font-semibold text-gray-700 dark:text-zinc-300">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-5 h-5 rounded-full bg-[#046a38] text-white text-[11px] font-bold grid place-items-center">2</span>
                Number of days
              </span>
              <input required type="number" name="days" min={1} max={60} placeholder="e.g. 3 or 5" className={INPUT_CLS} value={days} onChange={(e) => setDays(e.target.value)} />
            </label>
            <label className="grid gap-1.5 text-xs font-semibold text-gray-700 dark:text-zinc-300">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-5 h-5 rounded-full bg-gray-400 text-white text-[11px] font-bold grid place-items-center">3</span>
                End date (automatic)
              </span>
              <input type="date" name="end" readOnly tabIndex={-1} className={INPUT_CLS + ' bg-gray-100! dark:bg-zinc-800! text-gray-500! cursor-not-allowed!'} value={end} />
            </label>
          </div>

          <label className="grid gap-1.5 text-xs font-semibold text-gray-700 dark:text-zinc-300">
            Reason
            <textarea required name="reason" rows={3} placeholder="e.g. Family trip" className={INPUT_CLS} value={reason} onChange={(e) => setReason(e.target.value)} />
          </label>

          {start && end ? (
            <div className="rounded-xl bg-emerald-50/70 dark:bg-emerald-500/10 border border-emerald-200/70 dark:border-emerald-500/20 px-4 py-3 text-xs text-emerald-900 dark:text-emerald-200">
              Duration: <strong>{wd} working day(s)</strong> · Last day <strong>{fmt(end)}</strong> · Back at work <strong>{fmt(back)}</strong> · {type} balance: <strong>{b.remaining} remaining</strong> ({b.used} used, {b.pend} pending){extra}
            </div>
          ) : null}

          {err ? <p id="applyErr" className="text-xs font-medium text-red-600 m-0">{err}</p> : null}

          <div className="flex justify-end">
            <Button type="submit" variant="primary" className="px-5 py-2.5">Submit application</Button>
          </div>
        </form>
      </Card>
    </section>
  );
}
