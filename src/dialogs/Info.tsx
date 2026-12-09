import type { Leave, User } from '../types';
import { fmt, period, stepLabel, whoLabel } from '../lib/core';
import { ensureChain, resolveStep, stageApprover, useDb, userById, workingDays } from '../lib/db';
import { awaitingLabel } from '../lib/workflow';
import { Avatar } from '../components/Avatar';
import { Dlg, DlgHead } from '../components/Dlg';
import { useUI } from '../state/ui';

export function canViewDoc(l: Leave, u: User | null): boolean {
  if (!l || !l.doc || !u) return false;
  if (l.userId === u.id) return true;
  ensureChain(l);
  if (u.role === 'HR_MANAGER' || u.isGM || u.role === 'HR_OFFICER') return true;
  for (const s of l.chain || []) {
    const a = resolveStep(userById(l.userId), s);
    if (a && a.id === u.id) return true;
  }
  return false;
}

function TrailTimeline({ l }: { l: Leave }) {
  return (
    <div className="timeline">
      {(l.trail || []).map((t, i) => (
        <div key={i}><b>{stepLabel(t.step)}</b> — {t.action} by {t.name}{t.at ? ` • ${fmt(t.at)}` : ''}{t.comment ? ` • ${t.comment}` : ''}</div>
      ))}
      {!(l.trail || []).length ? <div>Submitted, awaiting first approver.</div> : null}
    </div>
  );
}

export { TrailTimeline };

export function DetailDialog({ user }: { user: User }) {
  const db = useDb();
  const { modal, setModal, closeModal } = useUI();
  if (modal.name !== 'detail') return null;
  const l = db.leaves.find((x) => x.id === modal.id);
  if (!l) return null;
  ensureChain(l);
  const u = userById(l.userId);
  const decider = l.decidedBy ? userById(l.decidedBy) : undefined;
  return (
    <Dlg open onClose={closeModal}>
      <DlgHead title="Application detail" onClose={closeModal} />
      <div id="detailBody">
        <div style={{ display: 'grid', gap: 14, marginTop: 14, lineHeight: 1.6 }}>
          <span>
            <b>{u?.name || ''}</b> •{' '}
            <button className="mini" style={{ cursor: 'pointer', fontWeight: 700 }} onClick={() => { closeModal(); setModal({ name: 'newLeave', type: l.type }); }}>
              {l.type}
            </button>{' '}
            • <span className={'status ' + l.status}>{l.status}</span>
          </span>
          <span className="muted">{period(l)} • {workingDays(l.start, l.end, u?.dept)} working day(s) • Submitted {fmt(l.submit)}</span>
          <span>Reason: {l.reason}</span>
          {l.doc && canViewDoc(l, user) ? (
            <span>Document: <button className="mini" style={{ cursor: 'pointer' }} onClick={() => setModal({ name: 'doc', id: l.id })}>{l.doc}</button></span>
          ) : null}
          {l.comment ? <span>Decision comment: {l.comment}</span> : null}
          {decider ? <span className="muted">Decided by {decider.name} on {l.decidedAt ? fmt(l.decidedAt) : ''}</span> : null}
        </div>
        <div className="timeline">
          <div><b>Submitted</b> — {fmt(l.submit)} by {u?.name || ''}</div>
          <div><b>Routed to</b> — {(stageApprover(l) || {}).name || whoLabel(stageApprover(l)) || '—'}</div>
          <div><b>{l.status === 'Pending' ? awaitingLabel(l) : l.status}</b>{l.decidedAt ? ' — ' + fmt(l.decidedAt) : ''}{l.comment ? ' • ' + l.comment : ''}</div>
          <div><b>Progress</b> — {(l.trail || []).map((t) => stepLabel(t.step) + ': ' + t.action + ' by ' + t.name).join(' → ') || 'Submitted, awaiting first approver'}</div>
        </div>
        {(user.role === 'HR_MANAGER' || user.isGM) && l.status === 'Pending' ? (
          <div style={{ marginTop: 14, display: 'flex', gap: 8 }}>
            <button className="btn ghost" id="overrideBtn" onClick={() => setModal({ name: 'decide', id: l.id, action: l.status === 'Approved' ? 'Rejected' : 'Approved', override: true })}>HR override decision</button>
          </div>
        ) : null}
        {l.status === 'Approved' ? (
          <button className="btn primary" style={{ marginTop: 12, cursor: 'pointer' }} onClick={() => setModal({ name: 'letter', id: l.id })}>Leave letter</button>
        ) : null}
      </div>
    </Dlg>
  );
}

export function StaffDialog({ user }: { user: User }) {
  const db = useDb();
  const { modal, closeModal } = useUI();
  void user;
  if (modal.name !== 'staff') return null;
  const u = userById(modal.id);
  if (!u) return null;
  const sup = userById(u.supervisorId);
  const mgr = db.users.find((x) => x.active && x.role === 'MANAGER' && !x.isGM && x.dept === u.dept);
  const yrs = u.dateJoined ? (Date.now() - new Date(u.dateJoined + 'T00:00').getTime()) / 31557600000 : null;
  return (
    <Dlg open onClose={closeModal}>
      <DlgHead title="Staff info" onClose={closeModal} />
      <div id="staffBody" style={{ display: 'grid', gap: 12, marginTop: 14, lineHeight: 1.6 }}>
        <div style={{ display: 'flex', gap: 14, alignItems: 'center' }}>
          <Avatar name={u.name} photo={u.photo} size={56} fontSize={18} />
          <div><strong>{u.name}</strong><br /><span className="muted">{u.title || ''} • {u.dept || ''} • {u.reg_number || u.staffId || 'EMP-' + String(u.id).padStart(4, '0')}</span></div>
        </div>
        <span className="muted">{u.email || ''}</span>
        <span>Role: <span className="chip">{u.role}</span> <span className="muted">Supervisor: {sup ? sup.name : '—'} • Head of department: {mgr ? mgr.name : '—'}</span></span>
        <span className="muted">Status: {u.employmentStatus || '—'} • Joined: {u.dateJoined ? fmt(u.dateJoined) : '—'}{yrs == null ? '' : ` (${Math.floor(yrs)} yrs)`} • Annual tier: {u.annualTier || 10} days</span>
      </div>
    </Dlg>
  );
}

export function ProgressDialog() {
  const db = useDb();
  const { modal, closeModal } = useUI();
  if (modal.name !== 'progress') return null;
  const l = db.leaves.find((x) => x.id === modal.id);
  if (!l) return null;
  ensureChain(l);
  const u = userById(l.userId);
  const steps = ['Submitted'].concat(l.chain.map(stepLabel));
  const stateAt = (i: number): string => {
    if (l.status === 'Cancelled') return i === 0 ? 'done' : 'skipped';
    if (l.status === 'Rejected') {
      const rej = l.trail.slice().reverse().find((t) => t.action === 'Rejected');
      const rStep = rej ? l.chain.indexOf(rej.step) : -1;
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
  const holder = l.status === 'Pending'
    ? (() => {
      const h = stageApprover(l);
      return h ? `${h.name} (${h.title || stepLabel(l.chain[Math.min(l.stage, l.chain.length - 1)])})` : '—';
    })()
    : l.status === 'Approved' ? 'Fully approved' : l.status === 'Rejected' ? 'Rejected' : '—';
  const rej = l.trail.slice().reverse().find((t) => t.action === 'Rejected');
  return (
    <Dlg open onClose={closeModal}>
      <DlgHead title="Approval progress" onClose={closeModal} />
      <div id="progressBody">
        <p className="muted">{u?.name || ''} • {l.type} • {period(l)}</p>
        {l.status === 'Approved' ? (
          <div className="approved-banner" style={{ display: 'flex', alignItems: 'center', gap: 12, margin: '12px 0', padding: '12px 14px', borderRadius: 12, background: 'linear-gradient(135deg,#e6f6ec,#d4f0dc)', border: '1px solid #b5e2c4', color: '#0b4d36' }}>
            <svg width="34" height="34" viewBox="0 0 36 36" fill="none" aria-hidden="true" style={{ flex: '0 0 34px' }}>
              <circle cx="18" cy="18" r="16" fill="#159a7d" />
              <path d="M11.5 18.5L16 23L25 13.5" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            <div>
              <strong style={{ display: 'block', fontSize: 13.5 }}>Leave Approved</strong>
              <span className="muted" style={{ color: '#14532d' }}>All approval stages are complete.</span>
            </div>
          </div>
        ) : null}
        <div className="balbar" style={{ margin: '12px 0' }}><i style={{ width: pct + '%' }} /></div>
        <p style={{ fontSize: 13, margin: '0 0 12px' }}><b>Currently with:</b> {holder}</p>
        <div className="ptrack">
          {steps.map((s, i) => {
            const st = stateAt(i);
            return <div key={i} className={'pstep ' + st}><span className="pdot">{st === 'done' ? '✓' : i + 1}</span><span>{s}</span></div>;
          })}
        </div>
        {rej ? <p style={{ fontSize: 12.5, marginTop: 12 }}><b>Rejected by {rej.name}</b>{rej.comment ? ' — ' + rej.comment : ''}</p> : null}
        <TrailTimeline l={l} />
      </div>
    </Dlg>
  );
}
