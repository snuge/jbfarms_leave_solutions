import type { Leave, User } from '../types';
import { fmt, period, stepLabel, todayISO, whoLabel } from '../lib/core';
import { canDecide, currentStageIndex, resolveStep, stageApprover, useDb, userById, workingDays } from '../lib/db';
import { awaitingLabel, cancelLeave } from '../lib/workflow';
import { roleLabel } from '../state/session';
import { Avatar } from '../components/Avatar';
import { Dlg, DlgHead } from '../components/Dlg';
import { Badge, Button, StatusPill } from '../components/ui';
import { useUI } from '../state/ui';

export function canViewDoc(l: Leave, u: User | null): boolean {
  if (!l || !l.doc || !u) return false;
  if (l.userId === u.id) return true;
  if (u.role === 'HR_MANAGER' || u.isGM || u.role === 'HR_OFFICER') return true;
  for (const s of l.chain || []) {
    const a = resolveStep(userById(l.userId), s);
    if (a && a.id === u.id) return true;
  }
  return false;
}

function TrailTimeline({ l }: { l: Leave }) {
  return (
    <div className="mt-4 pl-4 border-l-2 border-gray-200 dark:border-zinc-700 flex flex-col gap-3 text-xs">
      {(l.trail || []).map((t, i) => (
        <div key={i} className="relative">
          <span className="w-2.5 h-2.5 rounded-full bg-emerald-600 absolute -left-[21px] top-1" />
          <strong className="text-gray-900 dark:text-gray-100">{stepLabel(t.step)}</strong>
          <span className="text-gray-600 dark:text-zinc-300"> — {t.action} by {t.name}{t.at ? ` · ${fmt(t.at)}` : ''}{t.comment ? ` · ${t.comment}` : ''}</span>
        </div>
      ))}
      {!(l.trail || []).length ? <div className="text-gray-500">Submitted, awaiting first approver.</div> : null}
    </div>
  );
}

export { TrailTimeline };

export function DetailDialog({ user }: { user: User }) {
  const db = useDb();
  const { modal, setModal, closeModal, toast } = useUI();
  if (modal.name !== 'detail') return null;
  const l = db.leaves.find((x) => x.id === modal.id);
  if (!l) return null;
  const u = userById(l.userId);
  const decider = l.decidedBy ? userById(l.decidedBy) : undefined;
  const relief = l.reliefOfficerId ? userById(l.reliefOfficerId) : undefined;
  const holder = stageApprover(l);
  const isHrOrGm = user.role === 'HR_MANAGER' || Boolean(user.isGM);
  const canStageDecide = canDecide(l, user, false);
  const canOverride = isHrOrGm && l.status === 'Pending' && l.userId !== user.id && !canStageDecide;
  const canEdit = l.status === 'Pending' && (l.userId === user.id || isHrOrGm);
  const canCancel =
    (l.userId === user.id || isHrOrGm) &&
    (l.status === 'Pending' || (l.status === 'Approved' && (l.start > todayISO() || isHrOrGm)));

  return (
    <Dlg open onClose={closeModal}>
      <DlgHead title="Application detail" onClose={closeModal} />
      <div className="flex flex-col gap-4 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <strong className="text-sm text-gray-900 dark:text-gray-100">{u?.name || ''}</strong>
          <Badge tone="neutral">{l.type}</Badge>
          <StatusPill status={l.status} />
        </div>
        <div className="text-gray-500 dark:text-zinc-400">
          {period(l)} · {workingDays(l.start, l.end, u?.dept)} working day(s) · Submitted {fmt(l.submit)}
        </div>
        <div className="rounded-xl bg-gray-50 dark:bg-zinc-900 p-3 text-gray-700 dark:text-zinc-200 leading-relaxed">
          <strong className="block text-[11px] text-gray-400 mb-1">Reason</strong>
          {l.reason}
        </div>
        {relief ? (
          <div className="text-gray-700 dark:text-zinc-200">
            <strong>Relief officer:</strong> {whoLabel(relief)}
          </div>
        ) : null}
        {l.doc && canViewDoc(l, user) ? (
          <div className="flex items-center gap-2">
            <span className="text-gray-500">Document:</span>
            <Button variant="ghost" size="sm" onClick={() => setModal({ name: 'doc', id: l.id })}>📎 {l.doc}</Button>
          </div>
        ) : null}
        {l.comment ? <div className="text-gray-700 dark:text-zinc-200"><strong>Decision comment:</strong> {l.comment}</div> : null}
        {decider ? <div className="text-gray-400">Decided by {decider.name} on {l.decidedAt ? fmt(l.decidedAt) : ''}</div> : null}

        <div className="pl-4 border-l-2 border-gray-200 dark:border-zinc-700 flex flex-col gap-2 text-xs">
          <div><strong>Submitted</strong> — {fmt(l.submit)} by {u?.name || ''}</div>
          <div><strong>Routed to</strong> — {holder ? whoLabel(holder) : '—'}</div>
          <div><strong>{l.status === 'Pending' ? awaitingLabel(l) : l.status}</strong>{l.decidedAt ? ' — ' + fmt(l.decidedAt) : ''}</div>
          <div><strong>Trail</strong> — {(l.trail || []).map((t) => `${stepLabel(t.step)}: ${t.action} by ${t.name}`).join(' → ') || 'Awaiting first approver'}</div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-gray-100 dark:border-zinc-800">
          <div className="flex flex-wrap gap-1.5">
            {canEdit ? (
              <Button variant="ghost" size="sm" onClick={() => setModal({ name: 'newLeave', editId: l.id })}>Edit</Button>
            ) : null}
            {canCancel ? (
              <Button
                variant="link"
                size="sm"
                className="text-red-600! dark:text-red-400!"
                onClick={async () => {
                  if (!confirm('Cancel this leave request? If approved, the balance will be restored.')) return;
                  const r = await cancelLeave(l.id, user);
                  toast(r.message);
                  if (r.ok) closeModal();
                }}
              >
                Cancel leave
              </Button>
            ) : null}
          </div>

          <div className="flex flex-wrap gap-2">
            {canStageDecide ? (
              <>
                <Button variant="ghost" size="sm" onClick={() => setModal({ name: 'decide', id: l.id, action: 'Rejected', override: false })}>Reject</Button>
                <Button variant="primary" size="sm" onClick={() => setModal({ name: 'decide', id: l.id, action: 'Approved', override: false })}>Approve</Button>
              </>
            ) : null}
            {canOverride ? (
              <>
                <Button variant="ghost" size="sm" onClick={() => setModal({ name: 'decide', id: l.id, action: 'Rejected', override: true })}>HR override reject</Button>
                <Button variant="ghost" size="sm" onClick={() => setModal({ name: 'decide', id: l.id, action: 'Approved', override: true })}>HR override approve</Button>
              </>
            ) : null}
            {l.status === 'Approved' ? (
              <Button variant="primary" size="sm" onClick={() => setModal({ name: 'letter', id: l.id })}>Leave letter</Button>
            ) : null}
          </div>
        </div>
      </div>
    </Dlg>
  );
}

export function StaffDialog({ user }: { user: User }) {
  const db = useDb();
  const { modal, setModal, closeModal } = useUI();
  if (modal.name !== 'staff') return null;
  const u = userById(modal.id);
  if (!u) return null;
  const sup = userById(u.supervisorId);
  const mgr = db.users.find((x) => x.active && x.role === 'MANAGER' && !x.isGM && x.dept === u.dept);
  const yrs = u.dateJoined ? (Date.now() - new Date(u.dateJoined + 'T00:00').getTime()) / 31557600000 : null;
  const canEditStaff = user.role === 'HR_MANAGER' || user.role === 'HR_OFFICER' || Boolean(user.isGM);
  return (
    <Dlg open onClose={closeModal}>
      <DlgHead title="Staff info" onClose={closeModal} />
      <div className="flex flex-col gap-4 text-xs">
        <div className="flex items-center gap-3.5">
          <Avatar name={u.name} photo={u.photo} size={56} fontSize={18} />
          <div>
            <div className="text-base font-semibold text-gray-900 dark:text-gray-100">{u.name}</div>
            <div className="text-gray-500 dark:text-zinc-400">{u.title} · {u.dept} · {u.reg_number || u.staffId}</div>
            <div className="text-gray-400 mt-0.5">{u.email}</div>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3 rounded-xl bg-gray-50 dark:bg-zinc-900 p-3.5">
          <div><div className="text-[11px] text-gray-400">Role</div><div className="mt-1"><Badge tone="green">{roleLabel(u.role, u.isGM)}</Badge></div></div>
          <div><div className="text-[11px] text-gray-400">Annual Tier</div><div className="font-semibold text-gray-900 dark:text-gray-100 mt-1">{u.annualTier || 10} days</div></div>
          <div><div className="text-[11px] text-gray-400">Supervisor</div><div className="font-semibold text-gray-900 dark:text-gray-100 mt-0.5">{sup ? sup.name : '—'}</div></div>
          <div><div className="text-[11px] text-gray-400">Head of Dept</div><div className="font-semibold text-gray-900 dark:text-gray-100 mt-0.5">{mgr ? mgr.name : '—'}</div></div>
          <div><div className="text-[11px] text-gray-400">Status</div><div className="font-semibold text-gray-900 dark:text-gray-100 mt-0.5">{u.employmentStatus || '—'}</div></div>
          <div><div className="text-[11px] text-gray-400">Date Joined</div><div className="font-semibold text-gray-900 dark:text-gray-100 mt-0.5">{u.dateJoined ? fmt(u.dateJoined) : '—'}{yrs == null ? '' : ` (${Math.floor(yrs)}y)`}</div></div>
        </div>
        {canEditStaff ? (
          <div className="flex justify-end pt-2 border-t border-gray-100 dark:border-zinc-800">
            <Button variant="ghost" size="sm" onClick={() => setModal({ name: 'emp', id: u.id })}>Edit profile</Button>
          </div>
        ) : null}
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
  const u = userById(l.userId);
  const chain = l.chain || [];
  const activeStage = currentStageIndex(l);
  const steps = ['Submitted'].concat(chain.map(stepLabel));
  const stateAt = (i: number): string => {
    if (l.status === 'Cancelled') return i === 0 ? 'done' : 'skipped';
    if (l.status === 'Rejected') {
      const rej = (l.trail || []).slice().reverse().find((t) => t.action === 'Rejected');
      const rStep = rej ? chain.indexOf(rej.step) : -1;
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
    if (i - 1 < activeStage) return 'done';
    if (i - 1 === activeStage) return 'current';
    return 'waiting';
  };
  const doneCount = steps.filter((_, i) => stateAt(i) === 'done').length;
  const pct = l.status === 'Approved' ? 100 : Math.round((doneCount / Math.max(1, steps.length)) * 100);
  const holder = l.status === 'Pending'
    ? (() => {
      const h = stageApprover(l);
      return h ? `${h.name} (${h.title || stepLabel(chain[Math.min(activeStage, Math.max(0, chain.length - 1))])})` : '—';
    })()
    : l.status === 'Approved' ? 'Fully approved' : l.status === 'Rejected' ? 'Rejected' : 'Cancelled';
  const rej = (l.trail || []).slice().reverse().find((t) => t.action === 'Rejected');

  return (
    <Dlg open onClose={closeModal}>
      <DlgHead title="Approval progress" onClose={closeModal} />
      <div className="flex flex-col gap-3 text-xs">
        <div className="text-gray-500">{u?.name || ''} · {l.type} · {period(l)}</div>
        {l.status === 'Approved' ? (
          <div className="flex items-center gap-3 p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30 text-emerald-900 dark:text-emerald-200">
            <svg width="32" height="32" viewBox="0 0 36 36" fill="none" className="shrink-0">
              <circle cx="18" cy="18" r="16" fill="#16a34a" />
              <path d="M11.5 18.5L16 23L25 13.5" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            <div>
              <strong className="block text-sm">Leave Approved</strong>
              <span className="text-xs opacity-80">All approval stages are complete.</span>
            </div>
          </div>
        ) : null}
        <div className="h-2 rounded-full bg-gray-100 dark:bg-zinc-800 overflow-hidden">
          <div className="h-full rounded-full bg-emerald-600 transition-all" style={{ width: `${pct}%` }} />
        </div>
        <div><strong>Currently with:</strong> {holder}</div>
        <div className="flex flex-col gap-2 mt-1">
          {steps.map((s, i) => {
            const st = stateAt(i);
            const dotCls =
              st === 'done' ? 'bg-emerald-600 text-white'
                : st === 'current' ? 'bg-amber-500 text-white ring-4 ring-amber-500/20'
                  : st === 'rejected' ? 'bg-red-600 text-white'
                    : 'bg-gray-100 dark:bg-zinc-800 text-gray-400';
            return (
              <div key={i} className="flex items-center gap-2.5">
                <span className={`w-6 h-6 rounded-full grid place-items-center text-[11px] font-bold shrink-0 ${dotCls}`}>
                  {st === 'done' ? '✓' : i + 1}
                </span>
                <span className={st === 'current' ? 'font-semibold text-gray-900 dark:text-gray-100' : 'text-gray-600 dark:text-zinc-400'}>{s}</span>
              </div>
            );
          })}
        </div>
        {rej ? <p className="text-red-600 m-0"><strong>Rejected by {rej.name}</strong>{rej.comment ? ` — ${rej.comment}` : ''}</p> : null}
        <TrailTimeline l={l} />
      </div>
    </Dlg>
  );
}
