// Ports of js/ui/dialogs.js + progress + decide + letter + doc + leave form.
import { useMemo, useState } from 'react';
import { useApp } from '../app/store';
import { useEffect } from 'react';
import { fmt, todayISO } from '../lib/dates';
import { statusLabel, stepLabel } from '../lib/icons';
import { letterFor } from '../lib/letters';
import { audit, email, notify } from '../lib/notifications';
import { awaitingLabel, buildChain, decideLeave, ensureChain, resolveStep, stageApprover, validateLeave } from '../lib/workflow';
import { nextWorkday, period, userById, workingDays } from '../lib/utils';
import Modal from './Modal';
import logoFull from '../assets/logo-full.png';

function canViewDoc(db: ReturnType<typeof useApp>['db'], l: { userId: number; doc?: string; chain?: string[] | null }, uId: number): boolean {
  if (!l || !l.doc) return false;
  const u = userById(db, uId);
  if (!u) return false;
  if (l.userId === u.id) return true;
  ensureChain(db, l as never);
  if (u.role === 'HR_MANAGER' || u.isGM || u.role === 'HR_OFFICER') return true;
  for (const s of (l.chain || []) as string[]) {
    const a = resolveStep(db, userById(db, (l as { userId: number }).userId), s);
    if (a && a.id === u.id) return true;
  }
  return false;
}

export function DetailDialog() {
  const { db, currentUser, dialog, closeDialog, openDialog } = useApp();
  const open = dialog?.name === 'detail';
  const l = open && dialog.leaveId != null ? db.leaves.find((x) => x.id === dialog.leaveId) : undefined;
  if (!currentUser) return null;

  let body: React.ReactNode = null;
  if (l) {
    ensureChain(db, l);
    const u = userById(db, l.userId);
    const decider = l.decidedBy ? userById(db, l.decidedBy) : undefined;
    body = (
      <>
        <div style={{ display: 'grid', gap: 14, marginTop: 14, lineHeight: 1.6 }}>
          <span>
            <b>{u?.name || ''}</b> •{' '}
            <button
              className="mini"
              style={{ cursor: 'pointer', fontWeight: 700 }}
              onClick={() => {
                closeDialog();
              }}
            >
              {l.type}
            </button>{' '}
            <span className={'status ' + l.status}>{statusLabel(l.status)}</span>
          </span>
          <span className="muted">
            {period(l)} • {workingDays(db, l.start, l.end, u?.dept)} working day(s) • Submitted {fmt(l.submit)}
          </span>
          <span>Reason: {l.reason}</span>
          {l.doc && canViewDoc(db, l, currentUser.id) ? (
            <span>
              Document:{' '}
              <button className="mini" style={{ cursor: 'pointer' }} onClick={() => openDialog({ name: 'doc', leaveId: l.id })}>
                {l.doc}
              </button>
            </span>
          ) : null}
          {l.comment ? <span>Decision comment: {l.comment}</span> : null}
          {decider ? (
            <span className="muted">
              Decided by {decider.name} on {l.decidedAt ? fmt(l.decidedAt) : ''}
            </span>
          ) : null}
        </div>
        <div className="timeline">
          <div>
            <b>Submitted</b> — {fmt(l.submit)} by {u?.name || ''}
          </div>
          <div>
            <b>Routed to</b> — {(stageApprover(db, l) || {} as { name?: string }).name || '—'}
          </div>
          <div>
            <b>{l.status === 'Pending' ? awaitingLabel(db, l) : statusLabel(l.status)}</b>
            {l.decidedAt ? ' — ' + fmt(l.decidedAt) : ''}
            {l.comment ? ' • ' + l.comment : ''}
          </div>
          <div>
            <b>Progress</b> —{' '}
            {(l.trail || []).map((t) => stepLabel(t.step) + ': ' + t.action + ' by ' + t.name).join(' → ') || 'Submitted, awaiting first approver'}
          </div>
        </div>
        {(currentUser.role === 'HR_MANAGER' || currentUser.isGM) && l.status === 'Pending' ? (
          <div style={{ marginTop: 14, display: 'flex', gap: 8 }}>
            <button
              className="btn ghost"
              onClick={() => {
                closeDialog();
                openDialog({ name: 'decide', leaveId: l.id, action: 'Approved', isOverride: true });
              }}
            >
              HR override decision
            </button>
          </div>
        ) : null}
        {l.status === 'Approved' ? (
          <button
            className="btn primary"
            style={{ marginTop: 12, cursor: 'pointer' }}
            onClick={() => {
              closeDialog();
              openDialog({ name: 'letter', leaveId: l.id });
            }}
          >
            Leave letter
          </button>
        ) : null}
      </>
    );
  }

  return (
    <Modal id="detailDlg" open={!!open} onClose={closeDialog}>
      <div className="pad" style={{ padding: 22 }}>
        <div className="row">
          <h2 style={{ fontSize: 16 }}>Application detail</h2>
          <button className="x" aria-label="Close" onClick={closeDialog}>
            ×
          </button>
        </div>
        <div id="detailBody">{body}</div>
      </div>
    </Modal>
  );
}

export function ProgressDialog() {
  const { db, dialog, closeDialog } = useApp();
  const open = dialog?.name === 'progress';
  const l = open && dialog.leaveId != null ? db.leaves.find((x) => x.id === dialog.leaveId) : undefined;

  let body: React.ReactNode = null;
  if (l) {
    ensureChain(db, l);
    const u = userById(db, l.userId);
    const steps = ['Submitted'].concat((l.chain || []).map(stepLabel));
    const stateAt = (i: number): string => {
      if (l.status === 'Cancelled') return i === 0 ? 'done' : 'skipped';
      if (l.status === 'Rejected') {
        const rej = l.trail.slice().reverse().find((t) => t.action === 'Rejected');
        const rStep = rej ? (l.chain || []).indexOf(rej.step) : -1;
        if (i === 0) return 'done';
        if (rStep >= 0) {
          if (i - 1 < rStep) return 'done';
          if (i - 1 === rStep) return 'rejected';
          return 'skipped';
        }
        return i === 1 ? 'rejected' : 'skipped';
      }
      if (l.status === 'Approved') return 'done';
      if (i === 0) return 'done';
      if (i - 1 < l.stage) return 'done';
      if (i - 1 === l.stage) return 'current';
      return 'waiting';
    };
    const doneCount = steps.filter((_, i) => stateAt(i) === 'done').length;
    const pct = l.status === 'Approved' ? 100 : Math.round((doneCount / Math.max(1, steps.length)) * 100);
    const holder =
      l.status === 'Pending'
        ? (() => {
            const h = stageApprover(db, l);
            return h ? h.name + ' (' + (h.title || stepLabel((l.chain || [])[Math.min(l.stage, (l.chain || []).length - 1)])) + ')' : '—';
          })()
        : l.status === 'Approved'
          ? 'Fully approved'
          : l.status === 'Rejected'
            ? 'Rejected'
            : '—';
    const rej = l.trail.slice().reverse().find((t) => t.action === 'Rejected');
    body = (
      <>
        <p className="muted">
          {u?.name || ''} • {l.type} • {period(l)}
        </p>
        <div className="balbar" style={{ margin: '12px 0' }}>
          <i style={{ width: pct + '%' }} />
        </div>
        <p style={{ fontSize: 13, margin: '0 0 12px' }}>
          <b>Currently with:</b> {holder}
        </p>
        <div className="ptrack">
          {steps.map((s, i) => {
            const st = stateAt(i);
            return (
              <div key={i} className={'pstep ' + st}>
                <span className="pdot">{st === 'done' ? '✓' : i + 1}</span>
                <span>{s}</span>
              </div>
            );
          })}
        </div>
        {rej ? (
          <p style={{ fontSize: 12.5, marginTop: 12 }}>
            <b>Rejected by {rej.name}</b>
            {rej.comment ? ' — ' + rej.comment : ''}
          </p>
        ) : null}
        <div className="timeline">
          {(l.trail || []).map((t, i) => (
            <div key={i}>
              <b>{stepLabel(t.step)}</b> — {t.action} by {t.name}
              {t.at ? ' • ' + fmt(t.at) : ''}
              {t.comment ? ' • ' + t.comment : ''}
            </div>
          ))}
          {!(l.trail || []).length && <div>Submitted, awaiting first approver.</div>}
        </div>
      </>
    );
  }

  return (
    <Modal id="progressDlg" open={!!open} onClose={closeDialog}>
      <div className="pad" style={{ padding: 22 }}>
        <div className="row">
          <h2 style={{ fontSize: 16 }}>Approval progress</h2>
          <button className="x" aria-label="Close" onClick={closeDialog}>
            ×
          </button>
        </div>
        <div id="progressBody">{body}</div>
      </div>
    </Modal>
  );
}

export function DecideDialog() {
  const { db, currentUser, dialog, closeDialog, commit, toast } = useApp();
  const [comment, setComment] = useState('');
  const [err, setErr] = useState('');
  const open = dialog?.name === 'decide';
  const action = dialog?.action || 'Approved';
  const isOverride = !!dialog?.isOverride;
  const l = open && dialog.leaveId != null ? db.leaves.find((x) => x.id === dialog.leaveId) : undefined;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!l || !currentUser) return;
    if (action === 'Rejected' && !comment.trim()) {
      setErr('A comment is required to reject.');
      return;
    }
    let res = { ok: false, message: '' };
    commit((d) => {
      res = decideLeave(d, currentUser, l.id, action, comment, isOverride);
    });
    if (!res.ok) {
      setErr(res.message);
      return;
    }
    setErr('');
    setComment('');
    closeDialog();
    toast(res.message);
  };

  return (
    <Modal id="decideDlg" open={!!open} onClose={() => { setErr(''); setComment(''); closeDialog(); }}>
      <form method="dialog" id="decideForm" className="pad" onSubmit={submit}>
        <h2 style={{ fontSize: 16 }}>
          {isOverride ? 'HR override: ' : ''}
          {action === 'Approved' ? 'Approve leave' : 'Reject leave'}
        </h2>
        <label className="f" style={{ marginTop: 14 }}>
          Comment{' '}
          <span className="muted" id="decideHint">
            {action === 'Rejected' ? '— required for rejection' : '(optional for approval)'}
          </span>
          <textarea name="comment" placeholder="Add a comment" value={comment} onChange={(e) => setComment(e.target.value)} />
        </label>
        <p id="decideErr" style={{ color: 'var(--red)', fontSize: 12.5, display: err ? 'block' : 'none' }}>
          {err}
        </p>
        <div className="row" style={{ justifyContent: 'flex-end', marginTop: 14 }}>
          <button className="btn ghost" type="button" onClick={() => { setErr(''); setComment(''); closeDialog(); }}>
            Cancel
          </button>
          <button className="btn primary" type="submit">
            Confirm
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function LetterDialog() {
  const { db, dialog, closeDialog, toast } = useApp();
  const open = dialog?.name === 'letter';
  const l = open && dialog.leaveId != null ? db.leaves.find((x) => x.id === dialog.leaveId) : undefined;

  if (!l || l.status !== 'Approved') {
    return (
      <Modal id="letterDlg" open={!!open && !!l} onClose={closeDialog}>
        <div className="pad" style={{ padding: 22 }}>
          <div className="row">
            <h2 style={{ fontSize: 16 }}>Leave letter</h2>
            <button className="x" aria-label="Close" onClick={closeDialog}>
              ×
            </button>
          </div>
          <p className="muted">Letters are available for approved leave only.</p>
        </div>
      </Modal>
    );
  }
  const { html } = letterFor(db, l, logoFull);

  return (
    <Modal id="letterDlg" open={!!open} onClose={closeDialog}>
      <div className="pad" style={{ padding: 22 }}>
        <div className="row">
          <h2 style={{ fontSize: 16 }}>Leave letter</h2>
          <button className="x" aria-label="Close" onClick={closeDialog}>
            ×
          </button>
        </div>
        <div id="letterBody" dangerouslySetInnerHTML={{ __html: html }} />
        <div className="row" style={{ justifyContent: 'flex-end', marginTop: 14, gap: 8 }}>
          <button
            className="btn ghost"
            onClick={() => {
              const t = document.createElement('div');
              t.innerHTML = html;
              const txt = t.innerText;
              if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(txt).then(
                () => toast('Letter copied.'),
                () => toast('Copy unavailable here.'),
              );
              else toast('Copy unavailable here.');
            }}
          >
            Copy text
          </button>
          <button
            className="btn primary"
            onClick={() => {
              const pr = document.getElementById('printRoot');
              if (pr) pr.innerHTML = html;
              window.print();
            }}
          >
            Print / Save PDF
          </button>
        </div>
      </div>
    </Modal>
  );
}

export function DocDialog() {
  const { db, currentUser, dialog, closeDialog } = useApp();
  const open = dialog?.name === 'doc';
  const l = open && dialog.leaveId != null ? db.leaves.find((x) => x.id === dialog.leaveId) : undefined;

  let body: React.ReactNode = null;
  if (l && currentUser) {
    if (!canViewDoc(db, l, currentUser.id)) {
      body = <p className="muted">You cannot view this document.</p>;
    } else {
      const isImg = /\.(png|jpe?g)$/i.test(l.doc || '');
      const isPdf = /\.pdf$/i.test(l.doc || '');
      body =
        isImg && l.docData ? (
          <img src={l.docData} alt="Supporting document" style={{ maxWidth: '100%', borderRadius: 12 }} />
        ) : isPdf && l.docData ? (
          <iframe src={l.docData} title="Supporting document" style={{ width: '100%', height: '60vh', border: 0, borderRadius: 12 }} />
        ) : (
          <p className="muted">
            {l.doc} — preview is available after the file is re-attached with a stored copy.
          </p>
        );
    }
  }

  return (
    <Modal id="docDlg" open={!!open} onClose={closeDialog}>
      <div className="pad" style={{ padding: 22 }}>
        <div className="row">
          <h2 style={{ fontSize: 16 }}>Supporting document</h2>
          <button className="x" aria-label="Close" onClick={closeDialog}>
            ×
          </button>
        </div>
        <div id="docBody" style={{ marginTop: 12 }}>
          {body}
        </div>
      </div>
    </Modal>
  );
}

export function LeaveDialog() {
  const { db, currentUser, dialog, closeDialog, commit, toast } = useApp();
  const open = dialog?.name === 'leave';
  const editing = open && dialog.leaveId != null ? db.leaves.find((x) => x.id === dialog.leaveId) : undefined;
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [userId, setUserId] = useState('');
  const [type, setType] = useState('');
  const [reason, setReason] = useState('');
  const [err, setErr] = useState('');

  const dept = useMemo(() => {
    const u = userId ? userById(db, +userId) : currentUser;
    return u?.dept;
  }, [db, userId, currentUser]);

  const wd = start && end && dept ? workingDays(db, start, end, dept) : 0;
  const back = start && end && dept ? nextWorkday(db, end, dept) : '';

  const editKey = open ? (dialog?.leaveId ?? 'new') : 'closed';
  useEffect(() => {
    if (!open) return;
    if (dialog?.leaveId != null) {
      const ex = db.leaves.find((x) => x.id === dialog.leaveId);
      if (ex) {
        setUserId(String(ex.userId));
        setType(ex.type);
        setStart(ex.start);
        setEnd(ex.end);
        setReason(ex.reason);
        setErr('');
        return;
      }
    }
    setUserId(currentUser && currentUser.role === 'EMPLOYEE' ? String(currentUser.id) : '');
    setType(db.types.find((t) => t.active)?.name || '');
    setStart('');
    setEnd('');
    setReason('');
    setErr('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editKey]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) return;
    const v = {
      userId: +(userId || (currentUser.role === 'EMPLOYEE' ? currentUser.id : 0)),
      type,
      start,
      end,
      reason,
    };
    const verr = validateLeave(db, v.userId, v.type, v.start, v.end, editing ? editing.id : null);
    if (verr) {
      setErr(verr);
      return;
    }
    commit((d) => {
      if (editing) {
        const t = d.leaves.find((x) => x.id === editing.id);
        if (t) Object.assign(t, v);
        audit(d, currentUser, `Edited leave #${editing.id}`);
      } else {
        const id = Math.max(0, ...d.leaves.map((x) => x.id)) + 1;
        const bc = buildChain(d, userById(d, v.userId) || currentUser);
        d.leaves.push({
          id,
          ...v,
          submit: todayISO(),
          status: 'Pending',
          comment: '',
          decidedBy: null,
          decidedAt: null,
          doc: '',
          createdAt: todayISO(),
          chain: bc.chain,
          stage: bc.stage,
          trail: bc.trail,
        });
        const ap = stageApprover(d, d.leaves[d.leaves.length - 1]);
        if (ap) {
          notify(d, ap.id, 'New leave request', `${userById(d, v.userId)?.name} applied for ${v.type} ${period({ start: v.start, end: v.end })}. Awaiting your approval.`, { view: 'approvals', leaveId: id }, { id: v.userId, name: userById(d, v.userId)?.name || '', title: userById(d, v.userId)?.title || '' });
          email(d, ap.email, 'New leave request to review', `${userById(d, v.userId)?.name} applied for ${v.type} (${period({ start: v.start, end: v.end })}). Please review in JB Farms Leave Management.`);
        }
        audit(d, currentUser, `Created leave #${id} for ${userById(d, v.userId)?.name}`);
      }
    });
    toast(editing ? 'Request updated' : 'Request added as Pending');
    closeDialog();
  };

  if (!currentUser) return null;
  return (
    <Modal id="dlg" open={!!open} onClose={closeDialog}>
      <form method="dialog" id="leaveForm" className="pad" onSubmit={submit}>
        <div className="row">
          <h2 id="dlgTitle" style={{ fontSize: 16 }}>
            {editing ? 'Edit Leave Request' : 'New Leave Request'}
          </h2>
          <button className="x" aria-label="Close" type="button" onClick={closeDialog}>
            ×
          </button>
        </div>
        <p className="muted">Dates are inclusive. Duration excludes off-days and public holidays. New requests start as Pending.</p>
        <div className="form-grid">
          <label className="f">
            Employee
            <select
              className="sel"
              name="userId"
              id="dlgUser"
              value={userId}
              disabled={currentUser.role === 'EMPLOYEE'}
              onChange={(e) => setUserId(e.target.value)}
            >
              {db.users
                .filter((u) => u.active)
                .map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
            </select>
          </label>
          <label className="f">
            Leave type
            <select className="sel" name="type" id="dlgType" value={type} onChange={(e) => setType(e.target.value)}>
              {db.types
                .filter((t) => t.active)
                .map((t) => (
                  <option key={t.id}>{t.name}</option>
                ))}
            </select>
          </label>
          <label className="f">
            Start date
            <input required type="date" name="start" value={start} onChange={(e) => setStart(e.target.value)} />
          </label>
          <label className="f">
            End date
            <input required type="date" name="end" value={end} onChange={(e) => setEnd(e.target.value)} />
          </label>
          <label className="f" style={{ gridColumn: '1/-1' }}>
            Reason
            <input required name="reason" placeholder="e.g. Family trip" value={reason} onChange={(e) => setReason(e.target.value)} />
          </label>
        </div>
        <p className="muted" id="durPreview">
          {wd ? `Duration: ${wd} working day(s) • Back at work: ${back ? fmt(back) : ''} (excludes off-days & holidays)` : ''}
        </p>
        <p id="dlgErr" style={{ color: 'var(--red)', fontSize: 12.5, display: err ? 'block' : 'none' }}>
          {err}
        </p>
        <div className="row" style={{ justifyContent: 'flex-end', marginTop: 14 }}>
          <button className="btn ghost" type="button" onClick={closeDialog}>
            Cancel
          </button>
          <button className="btn primary" id="saveBtn" type="submit">
            Save request
          </button>
        </div>
      </form>
    </Modal>
  );
}
