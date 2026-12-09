import { useMemo, useState } from 'react';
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

  const eligKeys = eligibleTypeKeys(user);
  const applyTypes = db.types.filter((t) => t.active && eligKeys.includes(typeKeyForName(t.name) as never));
  const on = onLeaveToday();
  const activeCount = db.users.filter((u) => u.active).length;

  const allPendingForMe = db.leaves
    .filter((l) => l.status === 'Pending' && canDecide(l, user))
    .sort((a, b) => a.submit.localeCompare(b.submit));
  const pendingForMe = allPendingForMe.slice(0, 4);

  // Skymetrics Vertical Pill-Bar Funnel Data
  const totalReq = Math.max(1, db.leaves.length);
  const supPassed = db.leaves.filter((l) => l.status === 'Approved' || (l.status === 'Pending' && l.stage >= 1)).length;
  const mgrPassed = db.leaves.filter((l) => l.status === 'Approved' || (l.status === 'Pending' && l.stage >= 2)).length;
  const approvedAll = db.leaves.filter((l) => l.status === 'Approved').length;
  const approvalRate = Math.round((approvedAll / totalReq) * 100);

  const funnelStages = [
    { label: 'Submitted', count: db.leaves.length, pct: 100 },
    { label: 'Supervisor', count: supPassed, pct: Math.round((supPassed / totalReq) * 100) },
    { label: 'Manager', count: mgrPassed, pct: Math.round((mgrPassed / totalReq) * 100) },
    { label: 'Approved', count: approvedAll, pct: approvalRate },
  ];

  // Semi-circular Gauge metrics
  const myAnn = balance(user.id, 'Annual Leave');
  const gaugeMain = isEmp ? myAnn.remaining : Math.max(0, activeCount - on.length);
  const gaugeSub = isEmp ? 'Annual Days Left' : 'Staff Available';
  const gaugeRatio = isEmp
    ? (myAnn.ent ? myAnn.remaining / myAnn.ent : 0)
    : (activeCount ? (activeCount - on.length) / activeCount : 1);
  const gaugeFooterLabel = isEmp ? 'Annual Entitlement' : 'Total Headcount';
  const gaugeFooterVal = isEmp ? `${myAnn.ent}d` : String(activeCount);

  // Segmented Balance Bar metrics
  const balItems = applyTypes.map((t) => ({ type: t, bal: balance(user.id, t.name) }));
  const totalRem = balItems.reduce((a, x) => a + x.bal.remaining, 0);
  const totalUsed = balItems.reduce((a, x) => a + x.bal.used, 0);
  const totalPend = balItems.reduce((a, x) => a + x.bal.pend, 0);
  const totalEnt = Math.max(1, balItems.reduce((a, x) => a + x.bal.ent, 0));

  const activityTitle = isEmp
    ? 'My Leave Activity'
    : user.role === 'SUPERVISOR' || (user.role === 'MANAGER' && !user.isGM)
      ? 'Team Leave Activity'
      : 'Leave Activity';

  return (
    <section className="view active dash-stack" id="view-dashboard">
      {/* Row 1: 4 Flat White Skymetrics KPI Cards */}
      <section id="dashKpis"><Kpis user={user} /></section>

      {/* Row 2: Smooth Area Chart (58%) + Vertical Pill-Bar Pipeline (42%) */}
      <section className="sky-row-2">
        <div className="card">
          <WeekChart week={week} setWeek={setWeek} />
        </div>
        <div className="card sky-funnel">
          <div className="sky-chart-head">
            <div>
              <h2>Approval Pipeline</h2>
              <p className="muted" style={{ margin: '3px 0 0' }}>Progression from submission to final approval</p>
            </div>
            <div className="sky-cm" style={{ textAlign: 'right' }}>
              <span className="sky-cm-lab">Approval rate</span>
              <div className="sky-cm-val">{approvalRate}% <span className="sky-badge green">live</span></div>
            </div>
          </div>
          <div className="sky-bars-wrap" aria-label="Approval funnel chart">
            {funnelStages.map((st, gi) => {
              const barHeights = [1, 0.94, 0.88, 0.82, 0.76];
              return (
                <div className="sky-bar-group" key={st.label}>
                  <span className="sky-bar-pct">{st.pct}%</span>
                  <div className="sky-bar-cols">
                    {barHeights.map((mult, bi) => {
                      const h = Math.max(12, Math.round(st.pct * mult));
                      const isHi = bi === 0;
                      return (
                        <span
                          key={bi}
                          className={'sky-pill-bar' + (isHi ? ' hi' : '')}
                          style={{ height: `${h}%`, opacity: isHi ? 1 : 0.75 - gi * 0.04 }}
                        />
                      );
                    })}
                  </div>
                  <div className="sky-bar-foot">
                    <span className="muted">{st.label}</span>
                    <strong>{st.count}</strong>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Row 3: Skymetrics 3-Column Bento (Gauge 26% | Leave Balances 37% | Decisions/Apps 37%) */}
      <section className="sky-row-3">
        {/* Semi-circular Gauge */}
        <div className="card sky-gauge-card">
          <div className="row" style={{ marginBottom: 6 }}>
            <h2>{isEmp ? 'Annual Balance' : 'Workforce Status'}</h2>
          </div>
          <div className="sky-gauge-wrap">
            <svg viewBox="0 0 200 116" className="sky-gauge-svg" aria-hidden="true">
              <path
                d="M 22 102 A 78 78 0 0 1 178 102"
                fill="none"
                stroke="var(--line)"
                strokeWidth="12"
                strokeLinecap="round"
              />
              <path
                d="M 22 102 A 78 78 0 0 1 178 102"
                fill="none"
                stroke="#16a34a"
                strokeWidth="12"
                strokeLinecap="round"
                strokeDasharray={`${Math.round(245 * Math.max(0.05, Math.min(1, gaugeRatio)))} 245`}
              />
            </svg>
            <div className="sky-gauge-center">
              <div className="sky-gauge-num">{gaugeMain}</div>
              <div className="muted">{gaugeSub}</div>
            </div>
          </div>
          <div className="sky-gauge-foot">
            <span className="muted">{gaugeFooterLabel}</span>
            <strong>{gaugeFooterVal}</strong>
          </div>
        </div>

        {/* Segmented Horizontal Bar + Clickable Leave Balances */}
        <div className="card">
          <div className="row" style={{ marginBottom: 14 }}>
            <h2 id="typesTitle">My Leave Balance ({new Date().getFullYear()})</h2>
            <span className="muted" style={{ fontSize: 11.5 }}>Click to apply</span>
          </div>
          <div className="sky-stat-strip">
            <div><span className="muted">Remaining</span><strong>{totalRem}d</strong></div>
            <div><span className="muted">Used</span><strong>{totalUsed}d</strong></div>
            <div><span className="muted">Pending</span><strong>{totalPend}d</strong></div>
          </div>
          <div className="sky-segbar" role="presentation">
            {balItems.map(({ type, bal }) => (
              <span
                key={type.id}
                style={{ width: `${Math.max(4, (bal.remaining / totalEnt) * 100)}%`, background: type.color }}
                title={`${type.name}: ${bal.remaining} of ${bal.ent} days left`}
              />
            ))}
          </div>
          <div className="sky-dot-grid" id="typeRows">
            {balItems.map(({ type, bal }) => (
              <button
                key={type.id}
                type="button"
                className="sky-dot-btn"
                data-apply-type={type.name}
                onClick={() => setModal({ name: 'newLeave', type: type.name })}
              >
                <span className="sky-dot-left">
                  <i className="dot" style={{ background: type.color }} />
                  <span>{type.name.replace(' Leave', '')}</span>
                </span>
                <strong>{bal.remaining}/{bal.ent}d</strong>
              </button>
            ))}
          </div>
        </div>

        {/* Clean Borderless List: Pending Decisions / HR Filing / My Apps */}
        <div className="card">
          {isEmp ? (
            <>
              <div className="row" style={{ marginBottom: 12 }}>
                <h2>My Applications</h2>
                <button type="button" className="mini" onClick={() => showView('myapps')}>View all →</button>
              </div>
              <div className="sky-minitable">
                <div className="sky-mt-head"><span>Leave Type</span><span>Status</span><span>Action</span></div>
                {db.leaves.filter((l) => l.userId === user.id).slice(-4).reverse().map((l) => (
                  <div className="sky-mt-row" key={l.id}>
                    <div>
                      <strong>{l.type}</strong>
                      <span className="muted">{period(l)}</span>
                    </div>
                    <span className={'status ' + l.status}>{statusLabel(l.status)}</span>
                    <button className="mini" onClick={() => setModal({ name: 'progress', id: l.id })}>Track</button>
                  </div>
                ))}
                {!db.leaves.some((l) => l.userId === user.id) ? <p className="muted" style={{ padding: '14px 0' }}>No applications yet.</p> : null}
              </div>
            </>
          ) : isOfficer ? (
            <>
              <div className="row" style={{ marginBottom: 12 }}>
                <h2>Ready to File</h2>
                <button type="button" className="mini" onClick={() => showView('allapps')}>All records →</button>
              </div>
              <div className="sky-minitable">
                <div className="sky-mt-head"><span>Employee</span><span>Period</span><span>Letter</span></div>
                {db.leaves.filter((l) => l.status === 'Approved').slice(0, 4).map((l) => {
                  const u = userById(l.userId);
                  return (
                    <div className="sky-mt-row" key={l.id}>
                      <div>
                        <strong>{u?.name || ''}</strong>
                        <span className="muted">{l.type}</span>
                      </div>
                      <span className="muted">{period(l)}</span>
                      <button className="mini" onClick={() => setModal({ name: 'letter', id: l.id })}>Letter</button>
                    </div>
                  );
                })}
              </div>
            </>
          ) : (
            <>
              <div className="row" style={{ marginBottom: 12 }}>
                <h2>Pending Decisions</h2>
                <button type="button" className="mini" onClick={() => showView('approvals')}>View all ({allPendingForMe.length}) →</button>
              </div>
              <div className="sky-minitable">
                <div className="sky-mt-head"><span>Employee</span><span>Stage</span><span>Decision</span></div>
                {pendingForMe.map((l) => {
                  const u = userById(l.userId);
                  const step = l.chain[Math.min(l.stage, l.chain.length - 1)];
                  return (
                    <div className="sky-mt-row" key={l.id}>
                      <div>
                        <strong>{u?.name || ''}</strong>
                        <span className="muted">{l.type} · {period(l)}</span>
                      </div>
                      <span className="muted">{step ? stepLabel(step) : 'Pending'}</span>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 2, justifyContent: 'flex-end' }}>
                        <button className="approveBtn" onClick={() => setModal({ name: 'decide', id: l.id, action: 'Approved', override: false })}>Approve</button>
                        <button className="xbtn" title="Reject" onClick={() => setModal({ name: 'decide', id: l.id, action: 'Rejected', override: false })}>✕</button>
                      </div>
                    </div>
                  );
                })}
                {!pendingForMe.length ? <p className="muted" style={{ padding: '14px 0' }}>All caught up. No pending requests.</p> : null}
              </div>
            </>
          )}
        </div>
      </section>

      {/* Row 4: Activity Register (Left 68%) + Team Calendar (Right 32%) */}
      <section className="sky-row-4">
        <div className="card" id="activity">
          <div className="row" style={{ marginBottom: 14, flexWrap: 'wrap', gap: 10 }}>
            <div>
              <h2>{activityTitle}</h2>
              <p className="muted" style={{ margin: '2px 0 0' }}>Computed live as of {fmt(todayISO())}</p>
            </div>
            <div className="toolbar">
              <label className="tsearch">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
                <input id="tableSearch" type="search" placeholder="Filter records..." value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }} />
              </label>
              <button id="filterBtn" className="btn ghost" onClick={() => setModal({ name: 'filter' })}>
                Filter{typeF || statusF ? ' •' : ''}
              </button>
              <button className="btn ghost" onClick={() => {
                const head = ['Employee', 'RegNumber', 'Department', 'Type', 'Start', 'End', 'WorkingDays', 'Status', 'Reason', 'Comment'];
                csvDownload([head, ...tableRows.map((l) => {
                  const u = userById(l.userId);
                  return [u?.name ?? '', u?.reg_number ?? '', u?.dept ?? '', l.type, l.start, l.end, String(workingDays(l.start, l.end, u?.dept)), statusLabel(l.status), l.reason, l.comment];
                })], 'jbfarms-leave-activity.csv');
              }}>Export</button>
            </div>
          </div>
          <div className="tablewrap">
            <table style={{ minWidth: 680 }}>
              <thead>
                <tr>
                  <th data-sort="name" onClick={() => sortBy('name', sortKey, sortDir, setSortKey, setSortDir)}>Employee ↕</th>
                  <th data-sort="type" onClick={() => sortBy('type', sortKey, sortDir, setSortKey, setSortDir)}>Type ↕</th>
                  <th data-sort="start" onClick={() => sortBy('start', sortKey, sortDir, setSortKey, setSortDir)}>Period ↕</th>
                  <th>Days</th>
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
                      <td>
                        <div className="who">
                          <Avatar name={u?.name || '?'} photo={u?.photo} size={30} fontSize={10.5} />
                          <div><strong>{u?.name || ''}</strong><small>{u?.dept || ''} · {u?.reg_number || ''}</small></div>
                        </div>
                      </td>
                      <td>{l.type}</td>
                      <td>{period(l)}</td>
                      <td>{wd}d</td>
                      <td>{canAct
                        ? <><button className="approveBtn" data-approve={l.id} onClick={() => setModal({ name: 'decide', id: l.id, action: 'Approved', override: false })}>Approve</button><button className="xbtn" data-reject={l.id} title="Reject" onClick={() => setModal({ name: 'decide', id: l.id, action: 'Rejected', override: false })}>✕</button></>
                        : <span className={'status ' + l.status}>{statusLabel(l.status)}</span>}</td>
                      <td style={{ whiteSpace: 'nowrap', textAlign: 'right' }}>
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
          <p className="muted" id="emptyMsg" style={{ display: tableRows.length ? 'none' : 'block', padding: '14px 8px' }}>No leave records match your filter.</p>
          <div className="pager">
            <span className="muted" id="pageInfo">{tableRows.length ? `Page ${cur + 1} of ${pages} · ${tableRows.length} record(s)` : ''}</span>
            <button className="btn ghost" disabled={cur === 0} onClick={() => setPage((p) => Math.max(0, p - 1))}>Prev</button>
            <button className="btn ghost" disabled={cur >= pages - 1} onClick={() => setPage((p) => Math.min(pages - 1, p + 1))}>Next</button>
          </div>
        </div>

        <div className="card">
          <MonthCal cal={cal} idp="cal" detailId />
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
