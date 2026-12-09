import { useState } from 'react';
import type { User } from '../types';
import { annualNotice, fmt } from '../lib/core';
import { typeKeyForName } from '../lib/config';
import { balance, leaveEnd, nextWorkday, useDb, usedDays, workingDays } from '../lib/db';
import { eligibleTypeKeys, eligibility } from '../lib/policy';
import { submitLeave } from '../lib/workflow';
import { useUI } from '../state/ui';

// Apply flow: start date + number of days → end date derived automatically,
// live preview, supporting-document upload, eligibility and balance checks.
export function Apply({ user }: { user: User }) {
  const db = useDb();
  const { toast, showView } = useUI();
  const eligKeys = eligibleTypeKeys(user);
  const applyTypes = db.types.filter((t) => t.active && eligKeys.indexOf(typeKeyForName(t.name) as never) >= 0);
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
  if (!elig.ok && elig.reason) extra += ' • Not eligible: ' + elig.reason;
  else if (elig.unpaid) extra += ' • Unpaid leave';
  const note = annualNotice(start, tk);
  if (note) extra += ' • ' + note;

  return (
    <section className="view active" id="view-apply">
      <div className="card" style={{ maxWidth: 760 }}>
        <h2 style={{ fontSize: 16 }}>Apply for Leave</h2>
        <p className="muted">Dates are inclusive. Working days exclude off-days and JB Farms public holidays (Security works Mon–Sat). Pending days deduct from your balance until decided; rejected or cancelled requests restore it.</p>
        <form
          id="applyForm" className="pad" style={{ padding: '16px 0 0' }}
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
          <div className="form-grid">
            <label className="f">Leave type
              <select className="sel" name="type" value={type} onChange={(e) => setType(e.target.value)}>
                {applyTypes.map((t) => <option key={t.id}>{t.name}</option>)}
              </select>
            </label>
            <label className="f">Supporting document (PDF/JPG/PNG, max 2 MB)
              <input type="file" name="doc" accept=".pdf,.jpg,.jpeg,.png" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
            </label>
            <div className="form-grid-3" style={{ gridColumn: '1/-1' }}>
              <label className="f"><span><span className="stepbadge">1</span> Start date</span><input required type="date" name="start" value={start} onChange={(e) => setStart(e.target.value)} /></label>
              <label className="f"><span><span className="stepbadge">2</span> Number of days</span><input required type="number" name="days" min={1} max={60} placeholder="e.g. 3 or 5" value={days} onChange={(e) => setDays(e.target.value)} /></label>
              <label className="f"><span><span className="stepbadge">3</span> End date (automatic)</span><input type="date" name="end" readOnly className="ro" aria-readonly="true" tabIndex={-1} value={end} /></label>
            </div>
            <label className="f" style={{ gridColumn: '1/-1' }}>Reason<textarea required name="reason" placeholder="e.g. Family trip" value={reason} onChange={(e) => setReason(e.target.value)} /></label>
          </div>
          <p className="muted" id="applyPreview" style={{ marginTop: 12 }}>
            {start && end ? `Duration: ${wd} working day(s) • Last day ${fmt(end)} • Back at work ${fmt(back)} • ${type} balance: ${b.remaining} remaining, ${b.used} used, ${b.pend} pending.${extra}` : ''}
          </p>
          <p id="applyErr" style={{ color: 'var(--red)', fontSize: 12.5, display: err ? 'block' : 'none' }}>{err}</p>
          <div className="row" style={{ justifyContent: 'flex-end', marginTop: 10 }}><button className="btn primary">Submit application</button></div>
        </form>
      </div>
    </section>
  );
}
