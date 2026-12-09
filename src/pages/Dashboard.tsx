import { useEffect, useMemo, useRef, useState } from 'react';
import type { User } from '../types';
import { csvDownload, fmt, period, statusLabel, todayISO } from '../lib/core';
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
  const { setModal, toast } = useUI();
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
      ctx.clearRect(0, 0, c.width, c.height);
      let ang = -Math.PI / 2;
      const order = db.types.filter((t) => t.active).map((t) => [t.name, t.color] as const);
      if (!total) {
        ctx.beginPath();
        ctx.arc(84, 84, 70, 0, Math.PI * 2);
        ctx.strokeStyle = '#e5e7eb';
        ctx.lineWidth = 20;
        ctx.stroke();
      }
      order.forEach(([t, col]) => {
        const v = total ? (onLeaveToday().filter((l) => l.type === t).length / total) * Math.PI * 2 : 0;
        if (v > 0) {
          ctx.beginPath();
          ctx.arc(84, 84, 70, ang, ang + v);
          ctx.strokeStyle = col;
          ctx.lineWidth = 20;
          ctx.stroke();
        }
        ang += v;
      });
      ctx.fillStyle = '#1c2a24';
      ctx.font = '800 30px Inter, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(String(total), 84, 90);
      ctx.font = '500 11px Inter, system-ui, sans-serif';
      ctx.fillStyle = '#8a9a91';
      ctx.fillText('Employees', 84, 108);
    }
  }, [db, isEmp]);

  const eligKeys = eligibleTypeKeys(user);
  const applyTypes = db.types.filter((t) => t.active && eligKeys.includes(typeKeyForName(t.name) as never));
  const on = onLeaveToday();
  const upcomingLeaves = db.leaves
    .filter((l) => l.status === 'Approved' && l.end >= todayISO())
    .sort((a, b) => a.start.localeCompare(b.start))
    .slice(0, 3);

  const activityTitle = isEmp
    ? 'My Leave Activity'
    : user.role === 'SUPERVISOR' || (user.role === 'MANAGER' && !user.isGM)
      ? 'Team Leave Activity'
      : 'Leave Activity';

  const balanceCard = (
    <div className="card" style={{ marginBottom: 14 }}>
      <div className="row" style={{ marginBottom: 12 }}>
        <h2 id="typesTitle">My Leave Balance ({new Date().getFullYear()})</h2>
        <span className="muted" style={{ fontSize: 12 }}>Click a leave type to apply</span>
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
                <span className="tp" style={{ background: t.color }}>{b.remaining}</span>
                {t.name === 'Annual Leave' ? <span className="chip">{user.annualTier || 10}-day tier</span> : null}
              </div>
              <span className="tn">{t.name}</span>
              <span className="tc">{b.remaining} of {b.ent} days left</span>
              <span className="balbar" style={{ width: '100%', margin: '6px 0 0' }}><i style={{ width: pct + '%' }} /></span>
            </button>
          );
        })}
      </div>
    </div>
  );

  return (
    <section className="view active" id="view-dashboard">
      <section id="dashKpis"><Kpis user={user} /></section>

      {isEmp ? (
        <>
          <section className="mid mid2" style={{ marginBottom: 14 }}>
            <div className="card"><WeekChart week={week} setWeek={setWeek} /></div>
            <div className="card">
              <MonthCal cal={cal} idp="cal" detailId />
            </div>
          </section>
          {balanceCard}
        </>
      ) : (
        <section className="layout2">
          <div>
            <section className="mid" style={{ marginBottom: 14 }}>
              <div className="card"><WeekChart week={week} setWeek={setWeek} /></div>
              <div className="card">
                <MonthCal cal={cal} idp="cal" detailId />
              </div>
              <div className="card">
                <div className="row">
                  <h2>Employee Leaves</h2>
                  <button className="dots" onClick={() => document.getElementById('activity')?.scrollIntoView({ behavior: 'smooth' })}>•••</button>
                </div>
                <div id="empLeaves">
                  {upcomingLeaves.map((l) => {
                    const u = userById(l.userId);
                    const s = new Date(l.start + 'T00:00');
                    const e = new Date(l.end + 'T00:00');
                    const ep = l.start === l.end
                      ? s.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
                      : `${s.getDate()}–${e.getDate()} ${e.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}`;
                    return (
                      <div className="emp" key={l.id}>
                        <Avatar name={u?.name || '?'} photo={u?.photo} />
                        <div><strong>{u?.name || ''}</strong><small><span className="et" style={{ color: '#159a7d' }}>{l.type}</span> <span className="muted">· {ep}</span></small></div>
                      </div>
                    );
                  })}
                  {!upcomingLeaves.length ? <p className="muted">No upcoming leaves.</p> : null}
                </div>
              </div>
            </section>
            <div id="myBalance" style={{ marginBottom: 14 }}><OrgSnapshot user={user} /></div>
            {balanceCard}
          </div>
          <div id="typesSlot">
            <div className="card types">
              <div className="row"><h2>On leave today by type</h2></div>
              <div className="donut-wrap"><canvas ref={donutRef} id="donut" width={168} height={168} style={{ width: 168 }} /></div>
              <div id="typeRows">
                {db.types.filter((t) => t.active).map((t) => {
                  const v = on.filter((l) => l.type === t.name).length;
                  return (
                    <div className="trow" key={t.id}>
                      <span className="tp" style={{ background: t.color }}>{on.length ? Math.round((v / on.length) * 100) : 0}%</span>
                      <span className="tn">{t.name}</span>
                      <span className="tc">{v} employee{v === 1 ? '' : 's'}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </section>
      )}

      <section className="card" id="activity" style={{ padding: '18px 14px' }}>
        <div className="row" style={{ padding: '0 6px 8px', flexWrap: 'wrap' }}>
          <h2 style={{ fontSize: 15 }}>{activityTitle}</h2>
          <div className="toolbar">
            <label className="tsearch">⌕ <input id="tableSearch" type="search" placeholder="Search employee, ID, etc" value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }} /></label>
            <button className="btn primary" onClick={() => setModal({ name: 'newLeave' })}>+ New</button>
            <button id="filterBtn" className="btn lime" onClick={() => setModal({ name: 'filter' })}>Filter</button>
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
                      ? <><button className="approveBtn" data-approve={l.id} onClick={() => setModal({ name: 'decide', id: l.id, action: 'Approved', override: false })}>◷ Approve</button><button className="xbtn" data-reject={l.id} title="Reject" onClick={() => setModal({ name: 'decide', id: l.id, action: 'Rejected', override: false })}>✕</button></>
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

function OrgSnapshot({ user }: { user: User }) {
  const db = useDb();
  const { setModal, showView } = useUI();
  if (user.role === 'HR_OFFICER') {
    const toFile = db.leaves.filter((l) => l.status === 'Approved').slice(0, 5);
    return (
      <div className="card">
        <div className="row"><h2>HR Officers Dashboard</h2><span className="chip">{db.leaves.filter((l) => l.status === 'Approved').length} approved to file</span></div>
        <div className="row" style={{ marginTop: 12, flexWrap: 'wrap' }}>
          <button className="btn primary" onClick={() => showView('employees')}>Add employee</button>
          <button className="btn ghost" onClick={() => setModal({ name: 'import' })}>Import employees</button>
          <button className="btn ghost" onClick={() => showView('allapps')}>Generate leave letter</button>
          <button className="btn ghost" onClick={() => showView('reports')}>Export report</button>
        </div>
        <div style={{ marginTop: 12 }}>
          {toFile.map((l) => {
            const u = userById(l.userId);
            return <div className="trow" key={l.id}><span className="tn">{u?.name || ''} — {l.type}</span><span className="tc">{period(l)}</span><button className="mini" data-detail={l.id} onClick={() => setModal({ name: 'detail', id: l.id })}>View</button></div>;
          })}
          {!toFile.length ? <p className="muted">No approved leave to file.</p> : null}
        </div>
      </div>
    );
  }
  const mine = db.leaves.filter((l) => l.status === 'Pending' && canDecide(l, user)).sort((a, b) => a.submit.localeCompare(b.submit)).slice(0, 5);
  const recent = db.leaves.filter((l) => ['Approved', 'Rejected'].includes(l.status)).sort((a, b) => (b.decidedAt || '').localeCompare(a.decidedAt || '')).slice(0, 3);
  return (
    <div className="card">
      <div className="row"><h2>{user.isGM || user.role === 'HR_MANAGER' ? 'Organisation snapshot' : 'Approvals preview'}</h2><span className="chip">{db.leaves.filter((l) => l.status === 'Pending').length} open requests org-wide</span></div>
      <div style={{ marginTop: 12 }}>
        {mine.map((l) => {
          const u = userById(l.userId);
          return <div className="trow" key={l.id}><span className="tn">{u?.name || ''} — {l.type}</span><span className="tc">{l.chain[Math.min(l.stage, l.chain.length - 1)] ? 'Awaiting ' + l.chain[Math.min(l.stage, l.chain.length - 1)] : ''}</span><button className="mini" data-detail={l.id} onClick={() => setModal({ name: 'detail', id: l.id })}>View</button></div>;
        })}
        {!mine.length ? <p className="muted">Nothing waiting for your decision.</p> : null}
      </div>
      {user.isGM || user.role === 'HR_MANAGER' ? (
        <>
          <h2 style={{ marginTop: 14 }}>Recently decided</h2>
          <div style={{ marginTop: 8 }}>
            {recent.map((l) => {
              const u = userById(l.userId);
              return <div className="trow" key={l.id}><span className="tn">{u?.name || ''} — {l.type}</span><span className={'status ' + l.status}>{statusLabel(l.status)}</span></div>;
            })}
            {!recent.length ? <p className="muted">No decisions yet.</p> : null}
          </div>
        </>
      ) : null}
      <p className="muted" style={{ marginTop: 10 }}>All numbers above are computed live from applications dated today ({fmt(todayISO())}). Balances deduct approved and pending days; rejections and cancellations restore them.</p>
    </div>
  );
}
