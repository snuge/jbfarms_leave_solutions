import { useEffect, useMemo, useState } from 'react';
import { countWorkingDays, leaveEnd, todayISO } from '../lib/dates.ts';
import { DOC_ACCEPT, docError, readDocInline } from '../lib/docs.ts';
import { eligibleTypeKeys, TYPE_NAMES, type LeaveTypeKey } from '../policy/leavePolicy.ts';
import { buildChain, stageApprover } from '../policy/approvalChain.ts';
import { validateLeave } from '../store/balance.ts';
import { useDb } from '../store/DbContext.tsx';
import type { Database, User } from '../store/types.ts';

/** Exact v13 apply form: type, doc, 3 numbered steps, reason, live preview. */
export function ApplyPage({
  db,
  user,
  prefillType,
  onToast,
  onDone,
}: {
  db: Database;
  user: User;
  prefillType?: string | null;
  onToast: (m: string) => void;
  onDone: () => void;
}): JSX.Element {
  const api = useDb();
  const keys = eligibleTypeKeys(user);
  const names = keys.map((k) => TYPE_NAMES[k as LeaveTypeKey] ?? k);
  const [type, setType] = useState(prefillType && names.includes(prefillType) ? prefillType : (names[0] ?? 'Annual Leave'));
  const [start, setStart] = useState('');
  const [days, setDays] = useState('');
  const [reason, setReason] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const holidays = useMemo(() => new Set(db.holidays.map((h) => h.date)), [db.holidays]);

  useEffect(() => {
    if (prefillType && names.includes(prefillType)) setType(prefillType);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefillType]);

  const daysN = Math.floor(Number(days) || 0);
  const end = start && daysN > 0 ? leaveEnd(start, daysN, user.dept, holidays) : '';
  const preview =
    start && daysN > 0 && end
      ? `${countWorkingDays(start, end, user.dept, holidays)} working day(s): ${start} → ${end}`
      : '';

  const submit = (e: React.FormEvent): void => {
    e.preventDefault();
    void (async () => {
      if (!start || daysN <= 0) {
        setError('Enter a start date and the number of days.');
        return;
      }
      const computedEnd = leaveEnd(start, daysN, user.dept, holidays);
      let docName = '';
      let docData = '';
      const f = file;
      if (f) {
        const ferr = docError(f);
        if (ferr) {
          setError(ferr);
          return;
        }
        docName = f.name;
        docData = await readDocInline(f);
      }
      const t = db.types.find((x) => x.name === type);
      if (t?.docRequired && !docName) {
        setError(`${type} requires a supporting document.`);
        return;
      }
      const err = validateLeave(db, user.id, type, start, computedEnd, undefined);
      if (err) {
        setError(err);
        return;
      }
      setError(null);
      setBusy(true);
      const bc = buildChain(user, db.users, todayISO());
      const id = Math.max(0, ...db.leaves.map((l) => l.id)) + 1;
      const leave = {
        id, userId: user.id, type, start, end: computedEnd, reason: reason || '—',
        submit: todayISO(), status: 'Pending' as const, comment: '', decidedBy: null, decidedAt: null,
        doc: docName, docData, createdAt: todayISO(), chain: bc.chain, stage: bc.stage, trail: bc.trail,
      };
      api.upsertLeave(leave);
      const ap = stageApprover({ ...leave }, db.users);
      if (ap) {
        api.notify({
          userId: ap.id,
          title: 'New leave request',
          body: `${user.name} applied for ${type} (${start} to ${computedEnd}). Awaiting your approval.`,
          actor: { id: user.id, name: user.name, title: user.title },
          link: { view: 'approvals', leaveId: id },
        });
        if (api.emailOn && ap.email) {
          api.logEmail(ap.email, 'New leave request to review', `${user.name} applied for ${type} (${start} to ${computedEnd}).`);
        }
      }
      api.appendRecord(user.name, `Submitted leave #${id} (${type})${docName ? ` with document ${docName}` : ''}`, `#${id}`);
      if (f && f.size > 1536 * 1024) onToast('File is large; only its name was kept.');
      setBusy(false);
      onToast('Application submitted as Pending. Your approver has been notified.');
      onDone();
    })();
  };

  return (
    <div className="card" style={{ maxWidth: 760 }}>
      <h2 style={{ fontSize: 16 }}>Apply for Leave</h2>
      <p className="muted">
        Dates are inclusive. Working days exclude off-days and JB Farms public holidays (Security works Mon–Sat). Pending days deduct from your balance
        until decided; rejected or cancelled requests restore it.
      </p>
      <form id="applyForm" className="pad" style={{ padding: '16px 0 0' }} onSubmit={submit}>
        <div className="form-grid">
          <label className="f">
            Leave type
            <select className="sel" name="type" id="applyType" value={type} onChange={(e) => setType(e.target.value)}>
              {names.map((n) => (
                <option key={n}>{n}</option>
              ))}
            </select>
          </label>
          <label className="f">
            Supporting document (PDF/JPG/PNG, max 2 MB)
            <input type="file" name="doc" accept={DOC_ACCEPT} onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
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
        <p id="applyErr" style={{ color: 'var(--red)', fontSize: 12.5, display: error ? 'block' : 'none' }}>
          {error ?? ''}
        </p>
        <div className="row" style={{ justifyContent: 'flex-end', marginTop: 10 }}>
          <button type="submit" className="btn primary" disabled={busy}>
            {busy ? 'Submitting…' : 'Submit application'}
          </button>
        </div>
      </form>
    </div>
  );
}
