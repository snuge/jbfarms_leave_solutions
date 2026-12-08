// Port of openStaffInfo() from js/search.js — staff info dialog content.
import { ROLE_LABELS } from '../lib/config';
import { esc, fmt } from '../lib/dates';
import { initials } from '../lib/avatar';
import { balance } from '../lib/store';
import { buildChain, resolveStep } from '../lib/workflow';
import { stepLabel } from '../lib/icons';
import { userById } from '../lib/utils';
import type { DB } from '../lib/types';

export function openStaffInfoContent(db: DB, id: number): string {
  const u = userById(db, +id);
  if (!u) return '';
  const sup = u.supervisorId != null ? userById(db, u.supervisorId) : undefined;
  const mgr = db.users.find((x) => x.active && x.role === 'MANAGER' && !x.isGM && x.dept === u.dept);
  const yrs = u.dateJoined ? (Date.now() - new Date(u.dateJoined + 'T00:00').getTime()) / 31557600000 : null;
  const bc = buildChain(db, u);
  const steps = bc.chain.map((s) => {
    const v = resolveStep(db, u, s);
    return stepLabel(s) + ': ' + (v ? v.name : '(vacant)');
  }).join(' → ');
  return `<div style="display:grid;gap:6px;margin-top:12px"><div style="display:flex;gap:12px;align-items:center"><div class="avatar" style="width:52px;height:52px;font-size:17px">${initials(u.name)}</div><div><strong>${esc(u.name)}</strong><br><span class="muted">${esc(u.title || '')} • ${esc(u.dept || '')} • ${esc(u.staffId || 'EMP-' + String(u.id).padStart(4, '0'))}</span></div></div><span class="muted">${esc(u.email || '')}</span><span>Role: <span class="chip">${esc(ROLE_LABELS[u.role] || u.role)}</span> <span class="muted">Supervisor: ${esc(sup ? sup.name : '—')} • Head of department: ${esc(mgr ? mgr.name : '—')}</span></span><span class="muted">Status: ${esc(u.employmentStatus || '—')} • Joined: ${u.dateJoined ? fmt(u.dateJoined) : '—'}${yrs == null ? '' : ' (' + Math.floor(yrs) + ' yrs)'} • Annual tier: ${u.annualTier || 10}</span><div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:4px">${db.types.filter((t) => t.active).map((t) => { const b = balance(db, u.id, t.name); return `<span class="chip">${esc(t.name)}: ${b.remaining}/${b.ent}</span>`; }).join('')}</div><span class="muted">Leave is approved by: ${esc(steps)}</span></div>`;
}
