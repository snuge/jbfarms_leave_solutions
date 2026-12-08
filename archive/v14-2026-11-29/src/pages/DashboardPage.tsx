import { useEffect, useMemo, useRef, useState } from 'react';
import { ICONS } from '../components/icons.tsx';
import { Donut, WeeklyChart } from '../components/Charts.tsx';
import { MonthCalendar, type CalState } from '../components/LeaveCalendar.tsx';
import { DecideDialog } from '../components/DecideDialog.tsx';
import { Dialog } from '../components/Modal.tsx';
import { LeaveEditDialog } from '../components/LeaveEditDialog.tsx';
import { todayISO } from '../lib/dates.ts';
import { offsetISO } from '../lib/dates.ts';
import { formatDate, periodLabel } from '../lib/dates.ts';
import { countWorkingDays } from '../lib/dates.ts';
import { canDecide, stageApprover } from '../policy/approvalChain.ts';
import { eligibleTypeKeys, type LeaveTypeKey } from '../policy/leavePolicy.ts';
import { balanceOf } from '../store/balance.ts';
import { statusLabel } from '../lib/status.ts';
import { teamIdsFor } from '../lib/search.ts';
import { useDb } from '../store/DbContext.tsx';
import type { Database, User } from '../store/types.ts';

const PAGE_SIZE = 6;

function initials(name: string): string {
  return name.split(/\s+/).map((p) => p[0]).filter(Boolean).slice(0, 2).join('').toUpperCase();
}

function csvExport(leaves: Database['leaves'], users: Database['users'], filename: string): void {
  const lines = ['id,staff,type,start,end,status,submit']
    .concat(
      leaves.map((l) => {
        const u = users.find((x) => x.id === l.userId);
        return [l.id, u?.name ?? '', l.type, l.start, l.end, l.status, l.submit]
          .map((v) => `"${String(v).replace(/"/g, '""')}"`)
          .join(',');
      }),
    )
    .join('\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([lines], { type: 'text/csv' }));
  a.download = filename;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

export function DashboardPage({
  db,
  user,
  active,
  onToast,
  onDetail,
  onGo,
  onApplyType,
}: {
  db: Database;
  user: User;
  active: boolean;
  onToast: (m: string) => void;
  onDetail: (id: number) => void;
  onGo: (v: 'employees' | 'allapps' | 'reports' | 'apply') => void;
  onApplyType: (type: string) => void;
}): JSX.Element {
  const api = useDb();
  const sectionRef = useRef<HTMLDivElement>(null);
  const [cal, setCal] = useState<CalState>({ cursor: new Date(), selected: todayISO() });
  const [q, setQ] = useState('');
  const [tf, setTf] = useState('');
  const [sf, setSf] = useState('');
  const [sortKey, setSortKey] = useState('');
  const [sortDir, setSortDir] = useState(1);
  const [page, setPage] = useState(0);
  const [filterOpen, setFilterOpen] = useState(false);
  const [decide, setDecide] = useState<{ id: number; action: 'Approved' | 'Rejected'; override?: boolean } | null>(null);
  const [editId, setEditId] = useState<number | null>(null);
  const holidays = useMemo(() => new Set(db.holidays.map((h) => h.date)), [db.holidays]);

  // Exact motion.js stagger when the dashboard becomes active.
  useEffect(() => {
    if (!active) return;
    const view = sectionRef.current;
    if (!view) return;
    const cards = [...view.querySelectorAll('.card')].filter((el) => (el as HTMLElement).getClientRects().length) as HTMLElement[];
    cards.sort((a, b) => {
      const ra = a.getBoundingClientRect();
      const rb = b.getBoundingClientRect();
      if (Math.abs(ra.top - rb.top) > 8) return ra.top - rb.top;
      return ra.left - rb.left;
    });
    cards.slice(0, 8).forEach((el, i) => {
      el.style.animationDelay = `${200 + i * 40}ms`;
    });
    cards.slice(8).forEach((el) => {
      el.style.animationDelay = '200ms';
    });
    const t = window.setTimeout(
      () => cards.forEach((el) => el.style.removeProperty('animation-delay')),
      200 + 8 * 40 + 220 + 80,
    );
    return () => window.clearTimeout(t);
  }, [active, db.leaves.length]);

  const on = db.leaves.filter((l) => l.status === 'Approved' && l.start <= todayISO() && l.end >= todayISO());
  const types = db.types.filter((t) => t.active);
  const myId = user.id;
  const myPendN = db.leaves.filter((l) => l.userId === myId && l.status === 'Pending').length;
  const teamIds = teamIdsFor(user, db.users);

  const kpi = (ic: JSX.Element, label: string, num: string | number, unit: string, pill: string, sub: string, first?: boolean, chart?: JSX.Element): JSX.Element => (
    <div className={`card kpi${first ? ' first' : ''}`}>
      <div className="lab">
        <span className="ic">{ic}</span>
        {label}
      </div>
      <div className="num">
        {num}
        <small>{unit}</small>
      </div>
      <span className="pill">{pill}</span>
      <span className="sub">{sub}</span>
      {chart}
    </div>
  );
  const spark = (vals: number[], color: string): JSX.Element => {
    const max = Math.max(1, ...vals);
    const pts = vals.map((v, i) => `${(8 + (i * 184) / 6).toFixed(1)},${(50 - (v / max) * 40).toFixed(1)}`).join(' ');
    return (
      <svg className="spark" viewBox="0 0 200 56" preserveAspectRatio="none" aria-hidden="true">
        <polygon points={`8,54 ${pts} 192,54`} fill={color} opacity={0.14} />
        <polyline className="spark-line" points={pts} fill="none" stroke={color} strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  };

  const last7 = [...Array(7)].map((_, i) => offsetISO(i - 6));
  const newReq = last7.map((s) => db.leaves.filter((l) => l.submit === s).length);
  const onLeave7 = last7.map((s) => db.leaves.filter((l) => l.status === 'Approved' && l.start <= s && l.end >= s).length);
  const dayShort = (s: string): string => new Date(`${s}T00:00`).toLocaleDateString('en-GB', { weekday: 'short' });
  const peakOf = (a: number[]): [number, string] => {
    const mx = Math.max(...a);
    return [mx, dayShort(last7[a.indexOf(mx)])];
  };
  const [rqPeak, rqDay] = peakOf(newReq);
  const [onPeak, onDay] = peakOf(onLeave7);

  const awaitMe = db.leaves.filter((l) => l.status === 'Pending' && canDecide({ ...l }, user, db.users));

  const kpis = (): JSX.Element => {
    if (user.role === 'EMPLOYEE') {
      const ab = balanceOf(db, myId, 'Annual Leave');
      const tier = user.annualTier || 10;
      const nx = db.leaves.filter((l) => l.userId === myId && l.status === 'Approved' && l.end >= todayISO()).sort((a, b) => (a.start < b.start ? -1 : 1))[0];
      const teamOn = on.filter((l) => db.users.find((u) => u.id === l.userId)?.dept === user.dept).length;
      return (
        <section className="upper">
          {kpi(ICONS.cal, 'Annual leave left', ab.remaining, 'days', `${tier}-day tier`, `of ${ab.entitlement} days`, true)}
          {kpi(ICONS.check, 'My pending', myPendN, 'requests', myPendN ? 'awaiting decision' : 'all decided', 'your applications')}
          {kpi(ICONS.nextleave, 'Next approved leave', nx ? formatDate(nx.start) : '—', '', nx ? nx.type : 'none', nx ? `${countWorkingDays(nx.start, nx.end, user.dept, holidays)} working day(s)` : '')}
          {kpi(ICONS.team, 'Team on leave today', teamOn, 'staff', user.dept, 'your department')}
        </section>
      );
    }
    if (user.role === 'SUPERVISOR') {
      const ab = balanceOf(db, myId, 'Annual Leave');
      const teamOn = on.filter((l) => teamIds.includes(l.userId)).length;
      const teamPend = db.leaves.filter((l) => l.status === 'Pending' && teamIds.includes(l.userId)).length;
      return (
        <section className="upper">
          {kpi(ICONS.check, 'Awaiting my approval', awaitMe.length, 'requests', awaitMe.length ? 'needs decision' : 'clear', 'your team', true)}
          {kpi(ICONS.team, 'Team on leave today', teamOn, 'staff', `${teamPend} pending`, 'your team')}
          {kpi(ICONS.cal, 'Team pending', teamPend, 'requests', 'all stages', 'team applications')}
          {kpi(ICONS.nextleave, 'My annual left', ab.remaining, 'days', `${ab.remaining} available`, 'my balance')}
        </section>
      );
    }
    if (user.role === 'MANAGER' && !user.isGM) {
      const myBal = balanceOf(db, myId, 'Annual Leave');
      const deptLeaves = db.leaves.filter((l) => db.users.find((u) => u.id === l.userId)?.dept === user.dept);
      const deptUsed = deptLeaves.filter((l) => l.status === 'Approved').reduce((a, l) => a + countWorkingDays(l.start, l.end, user.dept, holidays), 0);
      const ap = deptLeaves.filter((l) => l.status === 'Approved');
      let ovn = 0;
      for (let i = 0; i < ap.length; i++) for (let j = i + 1; j < ap.length; j++) if (!(ap[i].end < ap[j].start || ap[j].end < ap[i].start)) ovn++;
      const deptOn = on.filter((l) => db.users.find((u) => u.id === l.userId)?.dept === user.dept).length;
      return (
        <section className="upper">
          {kpi(ICONS.check, 'Awaiting my approval', awaitMe.length, 'requests', awaitMe.length ? 'needs decision' : 'clear', user.dept, true)}
          {kpi(ICONS.team, 'Dept on leave today', deptOn, 'staff', user.dept, 'today')}
          {kpi(ICONS.cal, 'Dept days used', deptUsed, 'days', 'this year', user.dept)}
          {kpi(ICONS.nextleave, 'Overlap warnings', ovn, 'pairs', ovn ? 'review calendar' : 'none', 'approved overlaps')}
          {kpi(ICONS.cal, 'My annual left', myBal.remaining, 'days', `${myBal.remaining} available`, 'my balance')}
        </section>
      );
    }
    if (user.role === 'HR_OFFICER') {
      const mo = new Date().toISOString().slice(0, 7);
      const added = db.users.filter((u) => u.active && (u.dateJoined || '').slice(0, 7) === mo).length;
      const toFile = db.leaves.filter((l) => l.status === 'Approved').length;
      const missing = db.leaves.filter((l) => l.status === 'Approved' && (db.types.find((t) => t.name === l.type)?.docRequired ?? false) && !l.doc).length;
      return (
        <section className="upper">
          {kpi(ICONS.employees, 'Total employees', db.users.filter((u) => u.active).length, 'staff', `${added} added`, 'this month', true)}
          {kpi(ICONS.myapps, 'Approved to record', toFile, 'leaves', `${missing} missing docs`, 'ready to file')}
          {kpi(ICONS.cal, 'Pending org-wide', db.leaves.filter((l) => l.status === 'Pending').length, 'requests', 'read-only', 'no approvals')}
          {kpi(ICONS.team, 'On leave today', on.length, 'staff', `${db.users.filter((u) => u.active).length} headcount`, 'organisation')}
        </section>
      );
    }
    const pending = db.leaves.filter((l) => l.status === 'Pending').length;
    const stale = db.leaves.filter((l) => l.status === 'Pending' && (Date.now() - new Date(`${l.submit}T00:00`).getTime()) / 86400000 > 3).length;
    return (
      <section className="upper kpi2">
        {kpi(ICONS.cal, 'Pending final approval', pending, 'Requests', pending ? 'needs decision' : 'clear', 'org-wide', true, <div className="kpi-chart"><span>New requests · last 7 days · peak {rqPeak} {rqDay}</span>{spark(newReq, '#159a7d')}</div>)}
        {kpi(ICONS.cal, 'Total On Leave (Today)', on.length, 'Employees', on.length ? `${Math.round((on.length / db.users.filter((u) => u.active).length) * 100)}%` : '0%', 'of staff', false, <div className="kpi-chart"><span>On leave · last 7 days · peak {onPeak} {onDay}</span>{spark(onLeave7, '#2f9e1f')}</div>)}
        {kpi(ICONS.cal, 'Waiting over 3 days', stale, 'Requests', 'needs follow-up', 'older than 3 days')}
        {kpi(ICONS.cal, 'Headcount', db.users.filter((u) => u.active).length, 'Staff', 'all departments', 'active accounts')}
      </section>
    );
  };

  // Types slot: employee balance card, others on-leave-by-type.
  const typesSlot = (): JSX.Element => {
    if (user.role === 'EMPLOYEE') {
      const balYear = new Date().getFullYear();
      const keys = eligibleTypeKeys(user);
      const list = types.filter((t) => keys.includes(t.key as LeaveTypeKey));
      return (
        <div className="card types">
          <div className="row">
            <h2>My Leave Balance ({balYear})</h2>
          </div>
          <div id="typeRows">
            {list.map((t) => {
              const b = balanceOf(db, user.id, t.name);
              const pct = b.entitlement ? Math.round((b.remaining / b.entitlement) * 100) : 0;
              return (
                <div key={t.id} className="trow" data-apply-type={t.name} style={{ cursor: 'pointer' }} onClick={() => onApplyType(t.name)}>
                  <span className="tp" style={{ background: t.color }}>
                    {b.remaining}
                  </span>
                  <span className="tn">
                    {t.name}
                    {t.name === 'Annual Leave' ? <span className="chip">{user.annualTier || 10}-day tier</span> : null}
                  </span>
                  <span className="tc">
                    {b.remaining} of {b.entitlement} days left
                  </span>
                  <span className="balbar" style={{ width: '100%', margin: '8px 0 0' }}>
                    <i style={{ width: `${pct}%` }} />
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      );
    }
    return (
      <div className="card types">
        <div className="row">
          <h2>On leave today by type</h2>
        </div>
        <Donut total={on.length} slices={types.map((t) => ({ name: t.name, value: on.filter((l) => l.type === t.name).length, color: t.color }))} />
        <div id="typeRows">
          {types.map((t) => {
            const v = on.filter((l) => l.type === t.name).length;
            return (
              <div key={t.id} className="trow">
                <span className="tp" style={{ background: t.color }}>
                  {on.length ? Math.round((v / on.length) * 100) : 0}%
                </span>
                <span className="tn">{t.name}</span>
                <span className="tc">
                  {v} employee{v === 1 ? '' : 's'}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  const myBalance = (): JSX.Element | null => {
    if (user.role === 'EMPLOYEE') return null;
    if (user.role === 'HR_OFFICER') {
      const toFile = db.leaves.filter((l) => l.status === 'Approved').slice(0, 5);
      const b = balanceOf(db, user.id, 'Annual Leave');
      return (
        <div className="card">
          <div className="row">
            <h2>HR Officers Dashboard</h2>
            <span className="chip">{db.leaves.filter((l) => l.status === 'Approved').length} approved to file</span>
          </div>
          <p className="muted">
            My annual leave: {b.remaining} of {b.entitlement} days left (used {b.approvedUsed}, pending {b.pending}).
          </p>
          <div className="row" style={{ marginTop: 12, flexWrap: 'wrap' }}>
            <button type="button" className="btn primary" onClick={() => onGo('employees')}>
              Add employee
            </button>
            <button type="button" className="btn ghost" onClick={() => onGo('employees')}>
              Import employees
            </button>
            <button type="button" className="btn ghost" onClick={() => onGo('allapps')}>
              Generate leave letter
            </button>
            <button type="button" className="btn ghost" onClick={() => onGo('reports')}>
              Export report
            </button>
          </div>
          <div style={{ marginTop: 12 }}>
            {toFile.map((l) => {
              const u = db.users.find((x) => x.id === l.userId);
              return (
                <div key={l.id} className="trow">
                  <span className="tn">
                    {u?.name} — {l.type}
                  </span>
                  <span className="tc">
                    {periodLabel(l.start, l.end)}
                  </span>
                  <button type="button" className="mini" onClick={() => onDetail(l.id)}>
                    View
                  </button>
                </div>
              );
            })}
            {toFile.length === 0 ? <p className="muted">No approved leave to file.</p> : null}
          </div>
        </div>
      );
    }
    const mine = db.leaves.filter((l) => l.status === 'Pending' && canDecide({ ...l }, user, db.users)).sort((a, b) => (a.submit < b.submit ? -1 : 1)).slice(0, 5);
    const recent = db.leaves.filter((l) => ['Approved', 'Rejected'].includes(l.status)).sort((a, b) => ((b.decidedAt || '') < (a.decidedAt || '') ? -1 : 1)).slice(0, 3);
    const b = balanceOf(db, user.id, 'Annual Leave');
    return (
      <div className="card">
        <div className="row">
          <h2>{user.isGM || user.role === 'HR_MANAGER' ? 'Organisation snapshot' : 'Approvals preview'}</h2>
          <span className="chip">{db.leaves.filter((l) => l.status === 'Pending').length} open requests org-wide</span>
        </div>
        <div style={{ marginTop: 12 }}>
          {mine.map((l) => {
            const u = db.users.find((x) => x.id === l.userId);
            return (
              <div key={l.id} className="trow">
                <span className="tn">
                  {u?.name} — {l.type}
                </span>
                <span className="tc">
                  {l.status === 'Pending' ? `Awaiting ${l.chain[Math.min(l.stage, l.chain.length - 1)] === 'HR_MANAGER' ? 'HR Manager' : l.chain[Math.min(l.stage, l.chain.length - 1)] === 'GM' ? 'General Manager' : l.chain[Math.min(l.stage, l.chain.length - 1)] === 'SUPERVISOR' ? 'Supervisor' : 'Manager'}` : l.status}
                </span>
                <button type="button" className="mini" onClick={() => onDetail(l.id)}>
                  View
                </button>
              </div>
            );
          })}
          {mine.length === 0 ? <p className="muted">Nothing waiting for your decision.</p> : null}
        </div>
        {user.isGM || user.role === 'HR_MANAGER' ? (
          <>
            <h2 style={{ marginTop: 14 }}>Recently decided</h2>
            <div style={{ marginTop: 8 }}>
              {recent.map((l) => {
                const u = db.users.find((x) => x.id === l.userId);
                return (
                  <div key={l.id} className="trow">
                    <span className="tn">
                      {u?.name} — {l.type}
                    </span>
                    <span className={`status ${l.status}`}>{statusLabel(l.status)}</span>
                  </div>
                );
              })}
              {recent.length === 0 ? <p className="muted">No decisions yet.</p> : null}
            </div>
          </>
        ) : null}
        {user.isGM || user.role === 'HR_MANAGER' ? (
          <p className="muted">
            My annual leave: {b.remaining} of {b.entitlement} days left (used {b.approvedUsed}, pending {b.pending}).
          </p>
        ) : null}
        <p className="muted" style={{ marginTop: 8 }}>
          All numbers above are computed live from applications dated today ({formatDate(todayISO())}), not stored counters. Balances deduct approved and
          pending days; rejections and cancellations restore them.
        </p>
      </div>
    );
  };

  // Employee leaves preview card.
  const empLeaves = (): JSX.Element | null => {
    if (user.role === 'EMPLOYEE') return null;
    const upcoming = db.leaves.filter((l) => l.status === 'Approved' && l.end >= todayISO()).sort((a, b) => (a.start < b.start ? -1 : 1)).slice(0, 3);
    return (
      <>
        {upcoming.map((l) => {
          const u = db.users.find((x) => x.id === l.userId);
          return (
            <div key={l.id} className="emp">
              <div className="avatar">{initials(u?.name ?? '?')}</div>
              <div>
                <strong>{u?.name}</strong>
                <small>
                  <span className="et" style={{ color: '#159a7d' }}>
                    {l.type}
                  </span>{' '}
                  <span className="muted">· {periodLabel(l.start, l.end)}</span>
                </small>
              </div>
            </div>
          );
        })}
        {upcoming.length === 0 ? <p className="muted">No upcoming leaves.</p> : null}
      </>
    );
  };

  // Activity table (own leaves) with filters + sort + pager.
  const scopeIds = user.isGM || user.role === 'HR_MANAGER' || user.role === 'HR_OFFICER'
    ? db.users.map((u) => u.id)
    : user.role === 'MANAGER'
      ? db.users.filter((u) => u.dept === user.dept || u.id === user.id).map((u) => u.id)
      : user.role === 'SUPERVISOR'
        ? db.users.filter((u) => u.supervisorId === user.id || u.id === user.id).map((u) => u.id)
        : [user.id];

  const filtered = useMemo(() => {
    let rows = db.leaves.filter((l) => scopeIds.includes(l.userId));
    const needle = q.toLowerCase().trim();
    rows = rows.filter((l) => {
      const u = db.users.find((x) => x.id === l.userId);
      return (
        (!tf || l.type === tf) &&
        (!sf || l.status === sf) &&
        (!needle || `${u?.name} ${u?.title} ${l.type} ${l.reason} EMP-${String(l.userId).padStart(4, '0')}`.toLowerCase().includes(needle))
      );
    });
    if (sortKey) {
      rows = [...rows].sort((a, b) => {
        let av: string;
        let bv: string;
        if (sortKey === 'name') {
          av = db.users.find((x) => x.id === a.userId)?.name ?? '';
          bv = db.users.find((x) => x.id === b.userId)?.name ?? '';
        } else {
          av = String(a[sortKey as keyof typeof a] ?? '');
          bv = String(b[sortKey as keyof typeof b] ?? '');
        }
        return String(av).localeCompare(String(bv)) * sortDir;
      });
    }
    return rows;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db.leaves, q, tf, sf, sortKey, sortDir]);

  const own = filtered.filter((l) => l.userId === user.id);
  const pages = Math.max(1, Math.ceil(own.length / PAGE_SIZE));
  const cur = Math.min(Math.max(page, 0), pages - 1);
  const slice = own.slice(cur * PAGE_SIZE, cur * PAGE_SIZE + PAGE_SIZE);

  const th = (k: string, label: string): JSX.Element => (
    <th
      data-sort={k}
      onClick={() => {
        if (sortKey === k) setSortDir((d) => d * -1);
        else {
          setSortKey(k);
          setSortDir(1);
        }
      }}
      style={{ cursor: 'pointer' }}
    >
      {label} ↕
    </th>
  );

  const cancelLeave = (id: number): void => {
    const l = db.leaves.find((x) => x.id === id);
    if (!l || !['Pending', 'Approved'].includes(l.status)) return;
    if (!window.confirm('Cancel this leave request? If approved, the balance will be restored.')) return;
    const was = l.status;
    api.update((d) => {
      const t = d.leaves.find((x) => x.id === id);
      if (t) t.status = 'Cancelled';
    });
    api.appendRecord(user.name, `Cancelled leave #${id} (${was} → Cancelled)`, `#${id}`);
    const ap = stageApprover({ ...l }, db.users);
    if (ap) {
      api.notify({
        userId: ap.id,
        title: 'Leave cancelled',
        body: `${db.users.find((u) => u.id === l.userId)?.name} cancelled ${l.type} ${periodLabel(l.start, l.end)}.`,
        actor: { id: l.userId, name: db.users.find((u) => u.id === l.userId)?.name ?? '', title: db.users.find((u) => u.id === l.userId)?.title ?? '' },
        link: { view: 'approvals', leaveId: l.id },
      });
    }
    onToast('Leave cancelled. Balance derived from records, so it is restored automatically.');
  };

  return (
    <div ref={sectionRef} style={{ display: 'contents' }}>
      <section id="dashKpis">{kpis()}</section>
      <section className="layout2">
        <div>
          <section className="mid" style={{ marginBottom: 14 }}>
            <div className="card">
              <WeeklyChart db={db} />
            </div>
            <div className="card">
              <MonthCalendar
                db={db}
                ids={{ title: 'calTitle', grid: 'cal', detail: 'dayDetail', jump: 'todayJump', jumpNum: 'todayJumpNum', prev: 'prevM', next: 'nextM' }}
                cal={cal}
                setCal={setCal}
              />
            </div>
            <div className="card">
              <div className="row">
                <h2>Employee Leaves</h2>
                <button type="button" className="dots" onClick={() => document.getElementById('activity')?.scrollIntoView({ behavior: 'smooth' })}>
                  •••
                </button>
              </div>
              <div id="empLeaves">{empLeaves()}</div>
            </div>
          </section>
          <div id="myBalance">{myBalance()}</div>
        </div>
        <div id="typesSlot">{typesSlot()}</div>
      </section>
      <section className="card" id="activity" style={{ padding: '18px 14px' }}>
        <div className="row" style={{ padding: '0 6px 8px', flexWrap: 'wrap' }}>
          <h2 style={{ fontSize: 15 }}>My Leave Activity</h2>
          <div className="toolbar">
            <label className="tsearch">
              ⌕ <input id="tableSearch" type="search" placeholder="Search employee, ID, etc" value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }} />
            </label>
            <button type="button" className="btn primary" id="newBtn" onClick={() => onGo('apply')}>
              + New
            </button>
            <button type="button" className="btn lime" id="filterBtn" onClick={() => setFilterOpen(true)}>
              Filter
            </button>
            <button type="button" className="btn ghost" id="exportCsvBtn" onClick={() => csvExport(filtered, db.users, 'jbfarms-leave-activity.csv')}>
              Export CSV
            </button>
          </div>
        </div>
        <div className="tablewrap">
          <table>
            <thead>
              <tr>
                <th style={{ width: 34 }}>
                  <input
                    type="checkbox"
                    id="checkAll"
                    onChange={(e) => {
                      document.querySelectorAll('#tbody input[type=checkbox]').forEach((c) => {
                        (c as HTMLInputElement).checked = e.target.checked;
                      });
                    }}
                  />
                </th>
                {th('name', 'Name')}
                <th>Job / Dept</th>
                {th('type', 'Type')}
                {th('submit', 'Submit')}
                {th('start', 'Period')}
                <th>Duration</th>
                <th>Reason</th>
                {th('status', 'Status')}
                <th />
              </tr>
            </thead>
            <tbody id="tbody">
              {slice.map((l) => {
                const u = db.users.find((x) => x.id === l.userId);
                const wd = countWorkingDays(l.start, l.end, u?.dept, holidays);
                const canAct = l.status === 'Pending' && canDecide({ ...l }, user, db.users);
                return (
                  <tr key={l.id}>
                    <td>
                      <input type="checkbox" data-check={l.id} />
                    </td>
                    <td>
                      <div className="who">
                        <div className="avatar" style={{ width: 34, height: 34, fontSize: 11 }}>
                          {initials(u?.name ?? '?')}
                        </div>
                        <div>
                          <strong>{u?.name}</strong>
                          <small>EMP-{String(l.userId).padStart(4, '0')}</small>
                        </div>
                      </div>
                    </td>
                    <td>
                      {u?.title}
                      <span className="sub2">{u?.dept}</span>
                    </td>
                    <td>{l.type}</td>
                    <td>{formatDate(l.submit)}</td>
                    <td>{periodLabel(l.start, l.end)}</td>
                    <td>
                      {wd} Day{wd > 1 ? 's' : ''}
                    </td>
                    <td>
                      <span className="reason">{l.reason}</span>
                    </td>
                    <td>
                      {canAct ? (
                        <>
                          <button type="button" className="approveBtn" data-approve={l.id} onClick={() => setDecide({ id: l.id, action: 'Approved' })}>
                            ◷ Approve
                          </button>
                          <button type="button" className="xbtn" data-reject={l.id} title="Reject" onClick={() => setDecide({ id: l.id, action: 'Rejected' })}>
                            ✕
                          </button>
                        </>
                      ) : (
                        <span className={`status ${l.status}`}>{statusLabel(l.status)}</span>
                      )}
                    </td>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      <button type="button" className="mini" data-detail={l.id} onClick={() => onDetail(l.id)}>
                        View
                      </button>
                      {(user.role !== 'EMPLOYEE' || l.userId === user.id) && l.status === 'Pending' ? (
                        <button type="button" className="mini" data-edit={l.id} onClick={() => setEditId(l.id)}>
                          Edit
                        </button>
                      ) : null}
                      {(l.status === 'Pending' && l.userId === user.id) || (l.status === 'Approved' && l.start > todayISO() && l.userId === user.id) ? (
                        <button type="button" className="mini" data-cancel={l.id} onClick={() => cancelLeave(l.id)}>
                          Cancel
                        </button>
                      ) : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="muted" id="emptyMsg" style={{ display: own.length ? 'none' : 'block', padding: '14px 8px' }}>
          No leave records match your search.
        </p>
        <div className="pager">
          <span className="muted" id="pageInfo">
            {own.length ? `Page ${cur + 1} of ${pages} • ${own.length} record(s)` : ''}
          </span>
          <button type="button" className="btn ghost" id="prevPage" onClick={() => setPage((p) => Math.max(0, p - 1))}>
            Prev
          </button>
          <button type="button" className="btn ghost" id="nextPage" onClick={() => setPage((p) => Math.min(pages - 1, p + 1))}>
            Next
          </button>
        </div>
      </section>
      <Dialog id="filterDlg" title="Filter leave activity" open={filterOpen} onClose={() => setFilterOpen(false)}>
        <p className="muted">Filters apply instantly to the table below.</p>
        <div style={{ display: 'grid', gap: 12, marginTop: 14 }}>
          <label className="f">
            Leave type
            <select className="sel" id="typeFilter" value={tf} onChange={(e) => { setTf(e.target.value); setPage(0); }}>
              <option value="">All types</option>
              {db.types.map((t) => (
                <option key={t.id}>{t.name}</option>
              ))}
            </select>
          </label>
          <label className="f">
            Status
            <select className="sel" id="statusFilter" value={sf} onChange={(e) => { setSf(e.target.value); setPage(0); }}>
              <option value="">All status</option>
              <option>Approved</option>
              <option>Pending</option>
              <option>Rejected</option>
              <option>Cancelled</option>
            </select>
          </label>
        </div>
        <div className="row" style={{ justifyContent: 'space-between', marginTop: 16, gap: 8 }}>
          <button
            type="button"
            className="btn ghost"
            id="clearFilter"
            onClick={() => {
              setTf('');
              setSf('');
              setPage(0);
            }}
          >
            Clear filters
          </button>
          <button type="button" className="btn primary" id="applyFilterBtn" onClick={() => setFilterOpen(false)}>
            Show results
          </button>
        </div>
      </Dialog>
      {decide ? (
        <DecideDialog
          user={user}
          leaveId={decide.id}
          initialAction={decide.action}
          isOverride={decide.override}
          onClose={() => setDecide(null)}
          onToast={onToast}
        />
      ) : null}
      <LeaveEditDialog user={user} leaveId={editId} onClose={() => setEditId(null)} onToast={onToast} />
    </div>
  );
}
