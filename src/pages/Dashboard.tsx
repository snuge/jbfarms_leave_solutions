import { useEffect, useMemo, useRef, useState } from 'react';
import type { User } from '../types';
import { csvDownload, fmt, period, statusLabel, stepLabel, todayISO } from '../lib/core';
import { balance, canDecide, onLeaveToday, useDb, userById, visibleLeaves, workingDays } from '../lib/db';
import { useHighlight } from '../components/highlight';
import { Avatar } from '../components/Avatar';
import { Kpis } from '../components/Kpis';
import { MonthCal, useCalState } from '../components/Cal';
import { WeekChart } from '../components/WeekChart';
import { eligibleTypeKeys } from '../lib/policy';
import { typeKeyForName } from '../lib/config';
import { cancelLeave } from '../lib/workflow';
import { Dlg, DlgHead } from '../components/Dlg';
import { useUI } from '../state/ui';

const PAGE_SIZE = 6;

export function Dashboard({ user }: { user: User }) {
  const db = useDb();
  const { setModal, showView, toast } = useUI();
  const [week, setWeek] = useState('This Week');
  const cal = useCalState();
  const [q, setQ] = useState('');
  const [typeF, setTypeF] = useState('');
  const [statusF, setStatusF] = useState('');
  const [page, setPage] = useState(0);
  const [sortKey, setSortKey] = useState('');
  const [sortDir, setSortDir] = useState(1);
  const donutRef = useRef<HTMLCanvasElement>(null);
  useHighlight('dashboard');

  const isEmp = user.role === 'EMPLOYEE';
  const isOfficer = user.role === 'HR_OFFICER';

  const rows = useMemo(() => {
    let r = visibleLeaves(user);
    const qq = q.toLowerCase().trim();
    r = r.filter((l) => {
      const u = userById(l.userId);
      return (!typeF || l.type === typeF) && (!statusF || l.status === statusF) &&
        (!qq || ((u?.name + ' ' + u?.title + ' ' + l.type + ' ' + l.reason + ' ' + (u?.reg_number || '') + ' EMP-' + String(l.userId).padStart(4, '0')).toLowerCase().includes(qq)));
    });
    if (sortKey) {
      r = [...r].sort((a, b) => {
        const av = sortKey === 'name' ? userById(a.userId)?.name : (a as unknown as Record<string, string>)[sortKey];
        const bv = sortKey === 'name' ? userById(b.userId)?.name : (b as unknown as Record<string, string>)[sortKey];
        return String(av).localeCompare(String(bv)) * sortDir;
      });
    }
    return r;
  }, [db, user, q, typeF, statusF, sortKey, sortDir]);

  const tableRows = isEmp ? rows.filter((l) => l.userId === user.id) : rows;
  const pages = Math.max(1, Math.ceil(tableRows.length / PAGE_SIZE));
  const cur = Math.min(page, pages - 1);
  const slice = tableRows.slice(cur * PAGE_SIZE, cur * PAGE_SIZE + PAGE_SIZE);

  // Leave-type donut for non-employee roles.
  useEffect(() => {
    if (isEmp) return;
    const total = onLeaveToday().length;
    const c = donutRef.current;
    const ctx = c?.getContext('2d');
    if (ctx && c) {
      const dpr = Math.min(2, devicePixelRatio || 1);
      const size = 148;
      c.width = size * dpr;
      c.height = size * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, size, size);
      const cx = size / 2;
      const cy = size / 2;
      const rad = 56;
      let ang = -Math.PI / 2;
      const order = db.types.filter((t) => t.active).map((t) => [t.name, t.color] as const);
      if (!total) {
        ctx.beginPath();
        ctx.arc(cx, cy, rad, 0, Math.PI * 2);
        ctx.strokeStyle = '#e7eeea';
        ctx.lineWidth = 16;
        ctx.stroke();
      }
      order.forEach(([t, col]) => {
        const v = total ? (onLeaveToday().filter((l) => l.type === t).length / total) * Math.PI * 2 : 0;
        if (v > 0) {
          ctx.beginPath();
          ctx.arc(cx, cy, rad, ang, ang + v);
          ctx.strokeStyle = col;
          ctx.lineWidth = 16;
          ctx.stroke();
        }
        ang += v;
      });
      ctx.fillStyle = '#15251e';
      ctx.font = '800 28px Inter, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(String(total), cx, cy + 6);
      ctx.font = '500 11px Inter, system-ui, sans-serif';
      ctx.fillStyle = '#7b8c83';
      ctx.fillText('On leave', cx, cy + 23);
    }
  }, [db, isEmp]);

  const eligKeys = eligibleTypeKeys(user);
  const applyTypes = db.types.filter((t) => t.active && eligKeys.includes(typeKeyForName(t.name) as never));
  const on = onLeaveToday();
  const upcomingLeaves = db.leaves
    .filter((l) => l.status === 'Approved' && l.end >= todayISO())
    .sort((a, b) => a.start.localeCompare(b.start))
    .slice(0, 4);

  const allPendingForMe = db.leaves
    .filter((l) => l.status === 'Pending' && canDecide(l, user))
    .sort((a, b) => a.submit.localeCompare(b.submit));
  const pendingForMe = allPendingForMe.slice(0, 5);

  const activityTitle = isEmp
    ? 'My Leave Activity'
    : user.role === 'SUPERVISOR' || (user.role === 'MANAGER' && !user.isGM)
      ? 'Team Leave Activity'
      : 'Leave Activity';

  const balanceCard = (
    <div className="card">
      <div className="row" style={{ marginBottom: 14 }}>
        <div>
          <h2 id="typesTitle">My Leave Balance ({new Date().getFullYear()})</h2>
          <p className="muted" style={{ margin: '2px 0 0' }}>Select any leave category to start an application</p>
        </div>
        <button type="button" className="btn primary" onClick={() => setModal({ name: 'newLeave' })}>+ Apply</button>
      </div>
      <div id="typeRows" className="balance-grid">
        {applyTypes.map((t) => {
          const b = balance(user.id, t.name);
          const pct = b.ent ? Math.round((b.remaining / b.ent) * 100) : 0;
          return (
            <button
              type="button"
              className="trow bal-tile"
              key={t.id}
              data-apply-type={t.name}
              onClick={() => setModal({ name: 'newLeave', type: t.name })}
            >
              <div className="bal-head">
                <span className="tp" style={{ background: t.color }}>{b.remaining}d</span>
                {t.name === 'Annual Leave' ? <span className="chip">{user.annualTier || 10}-day tier</span> : <span className="bal-apply">Apply →</span>}
              </div>
              <span className="tn">{t.name}</span>
              <span className="tc">{b.remaining} of {b.ent} days remaining</span>
              <span className="balbar" style={{ width: '100%', margin: '6px 0 0' }}><i style={{ width: pct + '%', background: t.color }} /></span>
            </button>
          );
        })}
      </div>
    </div>
  );

  const approverQueueCard = isOfficer ? (
    <div className="card">
      <div className="row" style={{ marginBottom: 14 }}>
        <div>
          <h2>HR Operations</h2>
          <p className="muted" style={{ margin: '2px 0 0' }}>Quick actions and approved requests ready to file</p>
        </div>
        <span className="chip">{db.leaves.filter((l) => l.status === 'Approved').length} approved</span>
      </div>
      <div className="row" style={{ justifyContent: 'flex-start', flexWrap: 'wrap', gap: 8, marginBottom: 14 }}>
        <button className="btn primary" onClick={() => showView('employees')}>+ Add employee</button>
        <button className="btn ghost" onClick={() => setModal({ name: 'import' })}>Import Excel / CSV</button>
        <button className="btn ghost" onClick={() => showView('allapps')}>Leave letters</button>
        <button className="btn ghost" onClick={() => showView('reports')}>Reports</button>
      </div>
      <div className="queue-list">
        {db.leaves.filter((l) => l.status === 'Approved').slice(0, 4).map((l) => {
          const u = userById(l.userId);
          return (
            <div className="qrow" key={l.id}>
              <Avatar name={u?.name || '?'} photo={u?.photo} size={34} fontSize={11} />
              <div className="qinfo">
                <strong>{u?.name || ''}</strong>
                <span className="muted">{l.type} · {period(l)}</span>
              </div>
              <div className="qact">
                <button className="mini" onClick={() => setModal({ name: 'letter', id: l.id })}>Letter</button>
                <button className="mini" onClick={() => setModal({ name: 'detail', id: l.id })}>View</button>
              </div>
            </div>
          );
        })}
        {!db.leaves.some((l) => l.status === 'Approved') ? <p className="muted">No approved leave to file yet.</p> : null}
      </div>
    </div>
  ) : (
    <div className="card">
      <div className="row" style={{ marginBottom: 14 }}>
        <div>
          <h2>Awaiting Your Decision</h2>
          <p className="muted" style={{ margin: '2px 0 0' }}>Review pending requests and act directly</p>
        </div>
        <button type="button" className="mini" onClick={() => showView('approvals')}>View all ({allPendingForMe.length}) →</button>
      </div>
      <div className="queue-list">
        {pendingForMe.map((l) => {
          const u = userById(l.userId);
          const wd = workingDays(l.start, l.end, u?.dept);
          const step = l.chain[Math.min(l.stage, l.chain.length - 1)];
          return (
            <div className="qrow" key={l.id}>
              <Avatar name={u?.name || '?'} photo={u?.photo} size={36} fontSize={12} />
              <div className="qinfo">
                <strong>{u?.name || ''} <span className="qdept">· {u?.dept || ''}</span></strong>
                <span className="muted">{l.type} · {period(l)} ({wd}d) · {step ? stepLabel(step) : 'Pending'}</span>
              </div>
              <div className="qact">
                <button className="approveBtn" onClick={() => setModal({ name: 'decide', id: l.id, action: 'Approved', override: false })}>Approve</button>
                <button className="xbtn" title="Reject" onClick={() => setModal({ name: 'decide', id: l.id, action: 'Rejected', override: false })}>✕</button>
                <button className="mini" onClick={() => setModal({ name: 'detail', id: l.id })}>View</button>
              </div>
            </div>
          );
        })}
        {!pendingForMe.length ? (
          <div className="empty-state">
            <strong>All caught up</strong>
            <p className="muted" style={{ margin: '4px 0 0' }}>No pending requests are waiting for your decision right now.</p>
          </div>
        ) : null}
      </div>
    </div>
  );

  return (
    <section className="view active dash-stack" id="view-dashboard">
      {/* Row 1: 4 Equal-Height Executive KPIs */}
      <section id="dashKpis"><Kpis user={user} /></section>

      {/* Row 2: Primary Work Area (7 cols) + Team Calendar (5 cols) */}
      <section className="dash-split">
        <div className="dash-col">
          {isEmp ? balanceCard : approverQueueCard}
          <div className="card">
            <WeekChart week={week} setWeek={setWeek} />
          </div>
        </div>
        <div className="dash-col">
          <div className="card">
            <MonthCal cal={cal} idp="cal" detailId />
          </div>
          {isEmp ? (
            <div className="card">
              <div className="row" style={{ marginBottom: 12 }}>
                <h2>My Recent Applications</h2>
                <button type="button" className="mini" onClick={() => showView('myapps')}>All applications →</button>
              </div>
              <div className="queue-list">
                {db.leaves.filter((l) => l.userId === user.id).slice(-4).reverse().map((l) => (
                  <div className="qrow" key={l.id}>
                    <div className="qinfo">
                      <strong>{l.type}</strong>
                      <span className="muted">{period(l)} · {workingDays(l.start, l.end, user.dept)} day(s)</span>
                    </div>
                    <div className="qact">
                      <span className={'status ' + l.status}>{statusLabel(l.status)}</span>
                      <button className="mini" onClick={() => setModal({ name: 'progress', id: l.id })}>Progress</button>
                    </div>
                  </div>
                ))}
                {!db.leaves.some((l) => l.userId === user.id) ? <p className="muted">No applications submitted yet.</p> : null}
              </div>
            </div>
          ) : (
            <div className="card">
              <div className="row" style={{ marginBottom: 12 }}>
                <h2>On Leave Today</h2>
                <span className="chip">{on.length} active</span>
              </div>
              <div className="donut-split">
                <canvas ref={donutRef} id="donut" width={148} height={148} style={{ width: 148, height: 148, flex: '0 0 148px' }} />
                <div className="donut-legend">
                  {db.types.filter((t) => t.active).map((t) => {
                    const v = on.filter((l) => l.type === t.name).length;
                    return (
                      <div className="dleg-row" key={t.id}>
                        <span className="dot" style={{ background: t.color }} />
                        <span className="dleg-name">{t.name}</span>
                        <strong>{v}</strong>
                      </div>
                    );
                  })}
                </div>
              </div>
              <div className="upcoming-block">
                <div className="row" style={{ margin: '14px 0 8px' }}>
                  <span className="section-label">Upcoming approved</span>
                  <button className="mini" onClick={() => document.getElementById('activity')?.scrollIntoView({ behavior: 'smooth' })}>Full log</button>
                </div>
                {upcomingLeaves.map((l) => {
                  const u = userById(l.userId);
                  return (
                    <div className="emp" key={l.id}>
                      <Avatar name={u?.name || '?'} photo={u?.photo} size={32} fontSize={11} />
                      <div style={{ minWidth: 0 }}>
                        <strong>{u?.name || ''}</strong>
                        <small><span className="et" style={{ color: 'var(--deep)' }}>{l.type}</span> <span className="muted">· {period(l)}</span></small>
                      </div>
                    </div>
                  );
                })}
                {!upcomingLeaves.length ? <p className="muted">No upcoming approved leaves.</p> : null}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Row 3 (Approvers / HR): Full-Width Personal Leave Balance Strip */}
      {!isEmp ? balanceCard : null}

      {/* Row 4: Full-Width Activity Table */}
      <section className="card" id="activity">
        <div className="row" style={{ marginBottom: 14, flexWrap: 'wrap', gap: 10 }}>
          <div>
            <h2>{activityTitle}</h2>
            <p className="muted" style={{ margin: '2px 0 0' }}>Live leave records computed as of {fmt(todayISO())}</p>
          </div>
          <div className="toolbar">
            <label className="tsearch">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
              <input id="tableSearch" type="search" placeholder="Search employee, ID, type..." value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }} />
            </label>
            <button className="btn primary" onClick={() => setModal({ name: 'newLeave' })}>+ New</button>
            <button id="filterBtn" className="btn ghost" onClick={() => setModal({ name: 'filter' })}>
              Filter{typeF || statusF ? ' •' : ''}
            </button>
            <button className="btn ghost" onClick={() => {
              const head = ['Employee', 'RegNumber', 'Department', 'Type', 'Start', 'End', 'WorkingDays', 'Status', 'Reason', 'Comment'];
              csvDownload([head, ...tableRows.map((l) => {
                const u = userById(l.userId);
                return [u?.name ?? '', u?.reg_number ?? '', u?.dept ?? '', l.type, l.start, l.end, String(workingDays(l.start, l.end, u?.dept)), statusLabel(l.status), l.reason, l.comment];
              })], 'jbfarms-leave-activity.csv');
            }}>Export CSV</button>
          </div>
        </div>
        <div className="tablewrap">
          <table>
            <thead>
              <tr>
                <th style={{ width: 34 }}><input type="checkbox" onChange={(e) => document.querySelectorAll<HTMLInputElement>('#tbody input[type=checkbox]').forEach((c) => { c.checked = e.target.checked; })} /></th>
                <th data-sort="name" onClick={() => sortBy('name', sortKey, sortDir, setSortKey, setSortDir)}>Name ↕</th>
                <th>Job / Dept</th>
                <th data-sort="type" onClick={() => sortBy('type', sortKey, sortDir, setSortKey, setSortDir)}>Type ↕</th>
                <th data-sort="submit" onClick={() => sortBy('submit', sortKey, sortDir, setSortKey, setSortDir)}>Submit ↕</th>
                <th data-sort="start" onClick={() => sortBy('start', sortKey, sortDir, setSortKey, setSortDir)}>Period ↕</th>
                <th>Duration</th><th>Reason</th>
                <th data-sort="status" onClick={() => sortBy('status', sortKey, sortDir, setSortKey, setSortDir)}>Status ↕</th>
                <th />
              </tr>
            </thead>
            <tbody id="tbody">
              {slice.map((l) => {
                const u = userById(l.userId);
                const wd = workingDays(l.start, l.end, u?.dept);
                const canAct = l.status === 'Pending' && canDecide(l, user);
                return (
                  <tr key={l.id} data-detail={l.id}>
                    <td><input type="checkbox" data-check={l.id} /></td>
                    <td>
                      <div className="who">
                        <Avatar name={u?.name || '?'} photo={u?.photo} size={34} fontSize={11} />
                        <div><strong>{u?.name || ''}</strong><small>{u?.reg_number || 'EMP-' + String(l.userId).padStart(4, '0')}</small></div>
                      </div>
                    </td>
                    <td>{u?.title || ''}<span className="sub2">{u?.dept || ''}</span></td>
                    <td>{l.type}</td><td>{fmt(l.submit)}</td>
                    <td>{period(l)}</td>
                    <td>{wd} Day{wd > 1 ? 's' : ''}</td>
                    <td><span className="reason">{l.reason}</span></td>
                    <td>{canAct
                      ? <><button className="approveBtn" data-approve={l.id} onClick={() => setModal({ name: 'decide', id: l.id, action: 'Approved', override: false })}>Approve</button><button className="xbtn" data-reject={l.id} title="Reject" onClick={() => setModal({ name: 'decide', id: l.id, action: 'Rejected', override: false })}>✕</button></>
                      : <span className={'status ' + l.status}>{statusLabel(l.status)}</span>}</td>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      <button className="mini" data-detail={l.id} onClick={() => setModal({ name: 'detail', id: l.id })}>View</button>
                      {user.role !== 'EMPLOYEE' || l.userId === user.id ? <button className="mini" data-edit={l.id} onClick={() => setModal({ name: 'newLeave', editId: l.id })}>Edit</button> : null}
                      {l.status === 'Pending' && l.userId === user.id ? <button className="mini" data-cancel={l.id} onClick={() => {
                        if (confirm('Cancel this leave request? If approved, the balance will be restored.')) {
                          const r = cancelLeave(l.id, user);
                          toast(r.message);
                        }
                      }}>Cancel</button> : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="muted" id="emptyMsg" style={{ display: tableRows.length ? 'none' : 'block', padding: '14px 8px' }}>No leave records match your search.</p>
        <div className="pager">
          <span className="muted" id="pageInfo">{tableRows.length ? `Page ${cur + 1} of ${pages} • ${tableRows.length} record(s)` : ''}</span>
          <button className="btn ghost" disabled={cur === 0} onClick={() => setPage((p) => Math.max(0, p - 1))}>Prev</button>
          <button className="btn ghost" disabled={cur >= pages - 1} onClick={() => setPage((p) => Math.min(pages - 1, p + 1))}>Next</button>
        </div>
      </section>
      <FilterDialog typeF={typeF} setTypeF={(v) => { setTypeF(v); setPage(0); }} statusF={statusF} setStatusF={(v) => { setStatusF(v); setPage(0); }} />
    </section>
  );
}

function sortBy(k: string, sortKey: string, sortDir: number, setK: (s: string) => void, setD: (d: number) => void) {
  if (sortKey === k) setD(sortDir * -1);
  else {
    setK(k);
    setD(1);
  }
}

function FilterDialog({ typeF, setTypeF, statusF, setStatusF }: { typeF: string; setTypeF: (v: string) => void; statusF: string; setStatusF: (v: string) => void }) {
  const db = useDb();
  const { modal, closeModal, setModal } = useUI();
  return (
    <Dlg open={modal.name === 'filter'} onClose={closeModal}>
      <DlgHead title="Filter leave activity" onClose={closeModal} />
      <p className="muted">Filters apply instantly to the table below.</p>
      <div style={{ display: 'grid', gap: 12, marginTop: 14 }}>
        <label className="f">Leave type
          <select className="sel" value={typeF} onChange={(e) => setTypeF(e.target.value)}>
            <option value="">All types</option>
            {db.types.map((t) => <option key={t.id}>{t.name}</option>)}
          </select>
        </label>
        <label className="f">Status
          <select className="sel" value={statusF} onChange={(e) => setStatusF(e.target.value)}>
            <option value="">All status</option><option>Approved</option><option>Pending</option><option>Rejected</option><option>Cancelled</option>
          </select>
        </label>
      </div>
      <div className="row" style={{ justifyContent: 'space-between', marginTop: 16, gap: 8 }}>
        <button className="btn ghost" onClick={() => { setTypeF(''); setStatusF(''); }}>Clear filters</button>
        <button className="btn primary" onClick={() => setModal({ name: null })}>Show results</button>
      </div>
    </Dlg>
  );
}
