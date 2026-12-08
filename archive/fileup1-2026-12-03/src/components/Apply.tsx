// Port of js/pages/apply.js + form preview (updApplyPreview) as a React view.
import { useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { useApp } from '../app/store';
import { buildChain, stageApprover } from '../lib/workflow';
import { email, notify, audit } from '../lib/notifications';
import { annualNotice, leaveEnd, nextWorkday, period, typeKeyOf, workingDays } from '../lib/utils';
import { eligibility, eligibleTypeKeys } from '../lib/policy';
import { balance, usedDays } from '../lib/store';
import { validateLeave } from '../lib/workflow';
import { fmt, todayISO } from '../lib/dates';

export default function Apply() {
  const { db, currentUser, showView, commit, toast, applyPrefill, setApplyPrefill } = useApp();
  const [type, setType] = useState(() => applyPrefill || '');
  const [start, setStart] = useState('');
  const [days, setDays] = useState('');
  const [reason, setReason] = useState('');
  const [err, setErr] = useState('');
  const [fileName, setFileName] = useState('');
  const [fileData, setFileData] = useState('');
  const [fileTooBig, setFileTooBig] = useState(false);

  if (!currentUser) return null;
  const eligKeys = eligibleTypeKeys(currentUser);
  const applyTypes = db.types.filter((t) => t.active && (!eligKeys || eligKeys.indexOf(typeKeyOf(t.name)) >= 0));
  const curType = type || applyTypes[0]?.name || '';

  const end = useMemo(() => {
    const n = Math.floor(+days || 0);
    if (start && n > 0) return leaveEnd(db, start, n, currentUser.dept);
    return '';
  }, [db, start, days, currentUser]);

  const preview = useMemo(() => {
    if (!start || !end) return '';
    const wd = workingDays(db, start, end, currentUser.dept);
    const back = nextWorkday(db, end, currentUser.dept);
    const b = balance(db, currentUser.id, curType);
    const tk = typeKeyOf(curType);
    let extra = '';
    const elig = eligibility(currentUser, tk, usedDays(db, currentUser.id, 'Annual Leave', 'Approved'));
    if (!elig.ok && elig.reason) extra += ' • Not eligible: ' + elig.reason;
    else if (elig.unpaid) extra += ' • Unpaid leave';
    const note = annualNotice(start, tk);
    if (note) extra += ' • ' + note;
    return `Duration: ${wd} working day(s) • Last day ${fmt(end)} • Back at work ${fmt(back)} • ${curType} balance: ${b.remaining} remaining, ${b.used} used, ${b.pend} pending.${extra}`;
  }, [db, start, end, currentUser, curType]);

  const onFile = (f: File | undefined) => {
    if (!f) {
      setFileName('');
      setFileData('');
      setFileTooBig(false);
      return;
    }
    setFileName(f.name);
    if (f.size > 1536 * 1024) {
      setFileTooBig(true);
      setFileData('');
      return;
    }
    setFileTooBig(false);
    const r = new FileReader();
    r.onload = () => setFileData(String(r.result || ''));
    r.onerror = () => setFileData('');
    r.readAsDataURL(f);
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const daysN = Math.floor(+days || 0);
    if (!start || !(daysN > 0)) {
      setErr('Enter a start date and the number of days.');
      return;
    }
    const computedEnd = leaveEnd(db, start, daysN, currentUser.dept);
    if (fileTooBig) toast('File is large; only its name was kept.');
    const t = db.types.find((x) => x.name === curType);
    if (t?.docRequired && !fileName) {
      setErr(curType + ' requires a supporting document.');
      return;
    }
    const vErr = validateLeave(db, currentUser.id, curType, start, computedEnd, null);
    if (vErr) {
      setErr(vErr);
      return;
    }
    setErr('');
    commit((d) => {
      const bc = buildChain(d, currentUser);
      const id = Math.max(0, ...d.leaves.map((l) => l.id)) + 1;
      const leave = {
        id,
        userId: currentUser.id,
        type: curType,
        start,
        end: computedEnd,
        reason,
        submit: todayISO(),
        status: 'Pending' as const,
        comment: '',
        decidedBy: null,
        decidedAt: null,
        doc: fileName,
        docData: fileData,
        createdAt: todayISO(),
        chain: bc.chain,
        stage: bc.stage,
        trail: bc.trail,
      };
      d.leaves.push(leave);
      const ap = stageApprover(d, leave);
      if (ap) {
        notify(d, ap.id, 'New leave request', `${currentUser.name} applied for ${curType} ${period(leave)}. Awaiting your approval.`, { view: 'approvals', leaveId: id }, { id: currentUser.id, name: currentUser.name, title: currentUser.title });
        email(d, ap.email, 'New leave request to review', `${currentUser.name} applied for ${curType} (${period(leave)}).`);
      }
      audit(d, currentUser, `Submitted leave #${id} (${curType})${fileName ? ' with document ' + fileName : ''}`);
    });
    setApplyPrefill(null);
    setStart('');
    setDays('');
    setReason('');
    setFileName('');
    setFileData('');
    toast('Application submitted as Pending. Your approver has been notified.');
    showView('myapps');
  };

  return (
    <>
      <div className="card" style={{ maxWidth: 760 }}>
        <h2 style={{ fontSize: 16 }}>Apply for Leave</h2>
        <p className="muted">
          Dates are inclusive. Working days exclude off-days and JB Farms public holidays (Security works Mon–Sat). Pending days deduct from your
          balance until decided; rejected or cancelled requests restore it.
        </p>
        <form className="pad" style={{ padding: '16px 0 0' }} onSubmit={submit}>
          <div className="form-grid">
            <label className="f">
              Leave type
              <select
                className="sel"
                name="type"
                id="applyType"
                value={curType}
                onChange={(e) => {
                  setType(e.target.value);
                  setApplyPrefill(null);
                }}
              >
                {applyTypes.map((t) => (
                  <option key={t.id}>{t.name}</option>
                ))}
              </select>
            </label>
            <label className="f">
              Supporting document (PDF/JPG/PNG, max 2 MB)
              <input
                type="file"
                name="doc"
                accept=".pdf,.jpg,.jpeg,.png"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f && !/\.(pdf|jpg|jpeg|png)$/i.test(f.name)) {
                    setErr('Document must be PDF/JPG/PNG and under 2 MB.');
                    return;
                  }
                  if (f && f.size > 2 * 1024 * 1024) {
                    setErr('Document must be PDF/JPG/PNG and under 2 MB.');
                    return;
                  }
                  onFile(f);
                }}
              />
            </label>
            <label className="f">
              <span>
                <span className="stepbadge">1</span> Start date
              </span>
              <input required type="date" name="start" value={start} onChange={(e) => setStart(e.target.value)} />
            </label>
            <label className="f">
              <span>
                <span className="stepbadge">2</span> Number of days
              </span>
              <input required type="number" name="days" min={1} max={60} placeholder="e.g. 3 or 5" value={days} onChange={(e) => setDays(e.target.value)} />
            </label>
            <label className="f">
              <span>
                <span className="stepbadge">3</span> End date (automatic)
              </span>
              <input type="date" name="end" readOnly className="ro" aria-readonly="true" tabIndex={-1} value={end} />
            </label>
            <label className="f" style={{ gridColumn: '1/-1' }}>
              Reason
              <textarea required name="reason" placeholder="e.g. Family trip" value={reason} onChange={(e) => setReason(e.target.value)} />
            </label>
          </div>
          <p className="muted" id="applyPreview" style={{ marginTop: 12 }}>
            {preview}
          </p>
          <p id="applyErr" style={{ color: 'var(--red)', fontSize: 12.5, display: err ? 'block' : 'none' }}>
            {err}
          </p>
          <div className="row" style={{ justifyContent: 'flex-end', marginTop: 10 }}>
            <button className="btn primary">Submit application</button>
          </div>
        </form>
      </div>
    </>
  );
}
