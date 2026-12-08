// Port of js/pages/dashboard.js — role dashboards, balance card, queues, table.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '../app/store';
import { initials } from '../lib/avatar';
import { chartTipHTML, drawChart, weekData, approvedOn } from '../lib/charts';
import { fmt, offset, todayISO } from '../lib/dates';
import { ICONS, statusLabel } from '../lib/icons';
import { balance } from '../lib/store';
import { canDecide } from '../lib/workflow';
import { scopeFor } from '../lib/roles';
import { DEFAULT_ANNUAL_TIER, eligibleTypeKeys } from '../lib/policy';
import { visibleLeaves } from './viewData';
import { period, typeByName, typeKeyOf, userById, workingDays } from '../lib/utils';
import { csvExport } from '../lib/reports';
import CalendarGrid, { dayDetailHTML } from './Calendar';
import { CARD_FADE_MS, CARD_STAGGER_MAX, CARD_STAGGER_MS, CARD_START_MS, pulseDay } from '../lib/motion';

const PAGE_SIZE = 6;

export default function Dashboard() {
  const { db, currentUser, showView, openDialog, commit, toast, setApplyPrefill } = useApp();
  const [weekSel, setWeekSel] = useState<'This Week' | 'Last Week'>('This Week');
  const [cursor, setCursor] = useState(() => {
    const t = new Date();
    return new Date(t.getFullYear(), t.getMonth(), 1);
  });
  const [selected, setSelected] = useState(todayISO());
  const [page, setPage] = useState(0);
  const [sortKey, setSortKey] = useState('');
  const [sortDir, setSortDir] = useState(1);
  const [q, setQ] = useState('');
  const [typeF, setTypeF] = useState('');
  const [statusF, setStatusF] = useState('');
  const [filterOpen, setFilterOpen] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const chartData = useMemo(() => weekData(db, weekSel), [db, weekSel]);

  // Animated chart draw + hover highlight (legacy behavior).
  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    let raf = 0;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const t0 = performance.now();
    const DUR = 650;
    let hi = -1;
    const step = (t: number) => {
      const p = reduce ? 1 : Math.min(1, (t - t0) / DUR);
      drawChart(c, chartData, 1 - Math.pow(1 - p, 3), hi);
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    const onMove = (e: MouseEvent) => {
      const r = c.getBoundingClientRect();
      const n = chartData.vals.length;
      const slot = (r.width - 46) / n;
      let idx = Math.floor((e.clientX - r.left - 30) / slot);
      idx = Math.max(0, Math.min(n - 1, idx));
      if (idx !== hi) {
        hi = idx;
        drawChart(c, chartData, 1, hi);
        if (tipRef.current) tipRef.current.innerHTML = chartTipHTML(chartData, hi);
      }
    };
    const onLeave = () => {
      hi = -1;
      drawChart(c, chartData, 1, -1);
      if (tipRef.current) tipRef.current.innerHTML = chartTipHTML(chartData, -1);
    };
    c.addEventListener('mousemove', onMove);
    c.addEventListener('mouseleave', onLeave);
    if (tipRef.current) tipRef.current.innerHTML = chartTipHTML(chartData, -1);
    const onResize = () => drawChart(c, chartData, 1, -1);
    window.addEventListener('resize', onResize);
    return () => {
      cancelAnimationFrame(raf);
      c.removeEventListener('mousemove', onMove);
      c.removeEventListener('mouseleave', onLeave);
      window.removeEventListener('resize', onResize);
    };
  }, [chartData]);

  // Entrance stagger (legacy sequenceCards).
  useEffect(() => {
    const view = document.querySelector('#view-dashboard.active');
    if (!view) return;
    const cards = [...view.querySelectorAll('.card')].filter((el) => el.getClientRects().length) as HTMLElement[];
    cards.sort((a, b) => {
      const ra = a.getBoundingClientRect();
      const rb = b.getBoundingClientRect();
      if (Math.abs(ra.top - rb.top) > 8) return ra.top - rb.top;
      return ra.left - rb.left;
    });
    view.classList.add('seq');
    cards.slice(0, CARD_STAGGER_MAX).forEach((el, i) => {
      el.style.animationDelay = CARD_START_MS + i * CARD_STAGGER_MS + 'ms';
    });
    cards.slice(CARD_STAGGER_MAX).forEach((el) => {
      el.style.animationDelay = CARD_START_MS + 'ms';
    });
    const t = window.setTimeout(
      () => view.classList.remove('seq'),
      CARD_START_MS + CARD_STAGGER_MAX * CARD_STAGGER_MS + CARD_FADE_MS + 80,
    );
    return () => window.clearTimeout(t);
  }, []);

  // Donut.
  const donutRef = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const dc = donutRef.current;
    if (!dc || !currentUser) return;
    const ctx = dc.getContext('2d');
    if (!ctx) return;
    const on = approvedOn(db, todayISO());
    void on;
    const types = db.types.filter((t) => t.active);
    if (currentUser.role === 'EMPLOYEE') {
      dc.style.display = 'none';
      return;
    }
    dc.style.display = '';
    const total = db.leaves.filter((l) => l.status === 'Approved' && l.start <= todayISO() && l.end >= todayISO()).length;
    let ang = -Math.PI / 2;
    const order = types.map((t) => [t.name, t.color] as [string, string]);
    ctx.clearRect(0, 0, 168, 168);
    if (!total) {
      ctx.beginPath();
      ctx.arc(84, 84, 70, 0, 7);
      ctx.strokeStyle = '#e5e7eb';
      ctx.lineWidth = 20;
      ctx.stroke();
    }
    order.forEach(([t, col]) => {
      const v = total ? (db.leaves.filter((l) => l.status === 'Approved' && l.start <= todayISO() && l.end >= todayISO() && l.type === t).length / total) * Math.PI * 2 : 0;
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
    ctx.font = '800 30px Inter';
    ctx.textAlign = 'center';
    ctx.fillText(String(total), 84, 90);
    ctx.font = '500 11px Inter';
    ctx.fillStyle = '#8a9a91';
    ctx.fillText('Employees', 84, 108);
  }, [db, currentUser]);

  if (!currentUser) return null;
  const on = db.leaves.filter((l) => l.status === 'Approved' && l.start <= todayISO() && l.end >= todayISO());

  const rows = useMemo(() => {
    let r = visibleLeaves(db, currentUser).filter((l) => l.userId === currentUser.id);
    const qq = q.toLowerCase().trim();
    r = r.filter((l) => {
      const u = userById(db, l.userId);
      return (!typeF || l.type === typeF) && (!statusF || l.status === statusF) && (!qq || ((u?.name || '') + ' ' + (u?.title || '') + ' ' + l.type + ' ' + l.reason + ' EMP-' + String(l.userId).padStart(4, '0')).toLowerCase().includes(qq));
    });
    if (sortKey) {
      r = [...r].sort((a, b) => {
        let av: unknown;
        let bv: unknown;
        if (sortKey === 'name') {
          av = userById(db, a.userId)?.name;
          bv = userById(db, b.userId)?.name;
        } else {
          av = (a as unknown as Record<string, unknown>)[sortKey];
          bv = (b as unknown as Record<string, unknown>)[sortKey];
        }
        return String(av).localeCompare(String(bv)) * sortDir;
      });
    }
    return r;
  }, [db, currentUser, q, typeF, statusF, sortKey, sortDir]);

  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const safePage = Math.min(Math.max(0, page), pages - 1);
  const slice = rows.slice(safePage * PAGE_SIZE, safePage * PAGE_SIZE + PAGE_SIZE);

  const th = (key: string, label: string) => (
    <th
      data-sort={key}
      onClick={() => {
        if (sortKey === key) setSortDir((d) => -d);
        else {
          setSortKey(key);
          setSortDir(1);
        }
      }}
      style={{ cursor: 'pointer' }}
    >
      {label} ↕
    </th>
  );

  const goToday = () => {
    const t = new Date();
    setCursor(new Date(t.getFullYear(), t.getMonth(), 1));
    setSelected(todayISO());
    pulseDay(todayISO());
  };

  return (
    <>
      <section id="dashKpis">{kpis(db, currentUser, on)}</section>
      <section className="layout2">
        <div>
          <section className="mid" style={{ marginBottom: 14 }}>
            <div className="card">
              <div className="row">
                <h2>Leave Overview</h2>
                <select className="sel" id="weekSel" value={weekSel} onChange={(e) => setWeekSel(e.target.value as 'This Week' | 'Last Week')}>
                  <option>This Week</option>
                  <option>Last Week</option>
                </select>
              </div>
              <div style={{ position: 'relative' }}>
                <div ref={tipRef} id="chartTip" style={{ position: 'absolute', left: 12, top: 16, background: '#fff', boxShadow: '0 4px 14px rgba(0,0,0,.12)', borderRadius: 8, padding: '7px 9px', fontSize: 11, zIndex: 2 }} />
                <canvas ref={canvasRef} id="chart" width={300} height={190} style={{ marginTop: 8 }} />
              </div>
            </div>
            <div className="card">
              <CalendarGrid db={db} cursor={cursor} selected={selected} onCursor={setCursor} onSelect={setSelected} titleId="calTitle" calId="cal" />
              <button className="todayjump" id="todayJump" onClick={goToday}>
                <span className="tcircle" id="todayJumpNum">
                  {new Date().getDate()}
                </span>
                <span>Today</span>
              </button>
              <div className="legend">
                <span>
                  <i className="dot" style={{ background: '#22bfa5' }} />
                  Leave (dots are per person — hover a day for names)
                </span>
                <span>
                  <i className="dot" style={{ background: '#f04438' }} />
                  Public Holiday
                </span>
                <span>
                  <i className="dot" style={{ background: '#fff', border: '1px solid #17b193' }} />
                  Today
                </span>
              </div>
              <p className="muted" id="dayDetail" style={{ margin: '10px 0 0', lineHeight: 1.5 }} dangerouslySetInnerHTML={{ __html: dayDetailHTML(db, selected) }} />
            </div>
            <div className="card">
              <div className="row">
                <h2>Employee Leaves</h2>
                <button className="dots" id="gotoActivity" onClick={() => document.getElementById('activity')?.scrollIntoView({ behavior: 'smooth' })}>
                  •••
                </button>
              </div>
              <div id="empLeaves">{empLeaves(db, currentUser)}</div>
            </div>
          </section>
          <div id="myBalance">{myBalance(db, currentUser, showView, openDialog, setApplyPrefill, commit, toast)}</div>
        </div>
        <div id="typesSlot">{typesCard(db, currentUser, setApplyPrefill, showView, donutRef)}</div>
      </section>
      <section className="card" id="activity" style={{ padding: '18px 14px' }}>
        <div className="row" style={{ padding: '0 6px 8px', flexWrap: 'wrap' }}>
          <h2 style={{ fontSize: 15 }}>My Leave Activity</h2>
          <div className="toolbar">
            <label className="tsearch">
              ⌕ <input id="tableSearch" type="search" placeholder="Search employee, ID, etc" value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }} />
            </label>
            <button className="btn primary" id="newBtn" onClick={() => openDialog({ name: 'leave' })}>
              + New
            </button>
            <button className="btn lime" id="filterBtn" onClick={() => setFilterOpen(true)}>
              Filter
            </button>
            <button className="btn ghost" id="exportCsvBtn" onClick={() => csvExport(db, rows, 'jbfarms-leave-activity.csv')}>
              Export CSV
            </button>
          </div>
        </div>
        <div className="tablewrap">
          <table>
            <thead>
              <tr>
                <th style={{ width: 34 }}>
                  <input type="checkbox" id="checkAll" onChange={(e) => {
                    document.querySelectorAll<HTMLInputElement>('#tbody input[type=checkbox]').forEach((c) => { c.checked = e.target.checked; });
                  }} />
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
                const u = userById(db, l.userId);
                const wd = workingDays(db, l.start, l.end, u?.dept);
                const canAct = l.status === 'Pending' && canDecide(db, l, currentUser);
                return (
                  <tr key={l.id}>
                    <td>
                      <input type="checkbox" data-check={l.id} />
                    </td>
                    <td>
                      <div className="who">
                        <div className="avatar" style={{ width: 34, height: 34, fontSize: 11 }}>
                          {initials(u?.name || '?')}
                        </div>
                        <div>
                          <strong>{u?.name || ''}</strong>
                          <small>EMP-{String(l.userId).padStart(4, '0')}</small>
                        </div>
                      </div>
                    </td>
                    <td>
                      {u?.title || ''}
                      <span className="sub2">{u?.dept || ''}</span>
                    </td>
                    <td>{l.type}</td>
                    <td>{fmt(l.submit)}</td>
                    <td>{period(l)}</td>
                    <td>
                      {wd} Day{wd > 1 ? 's' : ''}
                    </td>
                    <td>
                      <span className="reason">{l.reason}</span>
                    </td>
                    <td>
                      {canAct ? (
                        <>
                          <button className="approveBtn" onClick={() => openDialog({ name: 'decide', leaveId: l.id, action: 'Approved' })}>
                            ◷ Approve
                          </button>
                          <button className="xbtn" title="Reject" onClick={() => openDialog({ name: 'decide', leaveId: l.id, action: 'Rejected' })}>
                            ✕
                          </button>
                        </>
                      ) : (
                        <span className={'status ' + l.status}>{statusLabel(l.status)}</span>
                      )}
                    </td>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      <button className="mini" data-detail={l.id} onClick={() => openDialog({ name: 'detail', leaveId: l.id })}>
                        View
                      </button>
                      <button className="mini" onClick={() => openDialog({ name: 'leave', leaveId: l.id })}>
                        Edit
                      </button>
                      {l.status === 'Pending' && l.userId === currentUser.id ? (
                        <button
                          className="mini"
                          onClick={() => {
                            if (!window.confirm('Cancel this leave request? If approved, the balance will be restored.')) return;
                            commit((d) => {
                              cancelLeaveRecord(d, currentUser.name, l.id);
                            });
                            toast('Leave cancelled. Balance derived from records, so it is restored automatically.');
                          }}
                        >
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
        <p className="muted" id="emptyMsg" style={{ display: rows.length ? 'none' : 'block', padding: '14px 8px' }}>
          No leave records match your search.
        </p>
        <div className="pager">
          <span className="muted" id="pageInfo">
            {rows.length ? `Page ${safePage + 1} of ${pages} • ${rows.length} record(s)` : ''}
          </span>
          <button className="btn ghost" id="prevPage" onClick={() => setPage((p) => Math.max(0, p - 1))}>
            Prev
          </button>
          <button className="btn ghost" id="nextPage" onClick={() => setPage((p) => Math.min(pages - 1, p + 1))}>
            Next
          </button>
        </div>
      </section>
      {filterOpen && (
        <FilterDialog
          db={db}
          typeF={typeF}
          statusF={statusF}
          onType={setTypeF}
          onStatus={setStatusF}
          onClear={() => {
            setTypeF('');
            setStatusF('');
          }}
          onClose={() => setFilterOpen(false)}
        />
      )}
    </>
  );
}

import type { DB as DBT, User as UserT } from '../lib/types';
import { cancelLeaveRecord } from '../lib/store';

function kpis(db: DBT, currentUser: UserT, on: DBT['leaves']) {
  const total = on.length;
  const pending = db.leaves.filter(
    (l) => l.status === 'Pending' && (currentUser.isGM || currentUser.role === 'HR_MANAGER' || canDecide(db, l, currentUser) || l.userId === currentUser.id),
  ).length;
  const last7 = [...Array(7)].map((_, i) => offset(i - 6));
  const newReq = last7.map((s) => db.leaves.filter((l) => l.submit === s).length);
  const onLeave7 = last7.map((s) => db.leaves.filter((l) => l.status === 'Approved' && l.start <= s && l.end >= s).length);
  const dayShort = (s: string) => new Date(s + 'T00:00').toLocaleDateString('en-GB', { weekday: 'short' });
  const peakOf = (a: number[]) => {
    const m = Math.max(...a);
    return [m, dayShort(last7[a.indexOf(m)])] as [number, string];
  };
  const [rqPeak, rqDay] = peakOf(newReq);
  const [onPeak, onDay] = peakOf(onLeave7);
  const spark = (vals: number[], color: string) => {
    const max = Math.max(1, ...vals);
    const pts = vals.map((v, i) => (8 + (i * 184) / 6).toFixed(1) + ',' + (50 - (v / max) * 40).toFixed(1));
    const line = pts.join(' ');
    return `<svg class="spark" viewBox="0 0 200 56" preserveAspectRatio="none" aria-hidden="true"><polygon points="8,54 ${line} 192,54" fill="${color}" opacity="0.14"/><polyline class="spark-line" points="${line}" fill="none" stroke="${color}" stroke-width="2.5" vector-effect="non-scaling-stroke" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  };
  const myId = currentUser.id;
  const myDept = currentUser.dept;
  const myPendN = db.leaves.filter((l) => l.userId === myId && l.status === 'Pending').length;
  const teamIds = scopeFor(db, currentUser);
  const teamOn = on.filter((l) => teamIds.includes(l.userId));
  const teamPend = db.leaves.filter((l) => l.status === 'Pending' && teamIds.includes(l.userId));
  const awaitMe = db.leaves.filter((l) => l.status === 'Pending' && canDecide(db, l, currentUser));
  const kpi = (ic: string, labelText: string, num: string | number, unit: string, pill: string, sub: string, first?: boolean) => (
    <div className={'card kpi' + (first ? ' first' : '')}>
      <div className="lab">
        <span className="ic" dangerouslySetInnerHTML={{ __html: ic }} />
        {labelText}
      </div>
      <div className="num">
        {num}
        <small>{unit}</small>
      </div>
      <span className="pill">{pill}</span>
      <span className="sub">{sub}</span>
    </div>
  );
  if (currentUser.role === 'EMPLOYEE') {
    const ab = balance(db, myId, 'Annual Leave');
    const tier = currentUser.annualTier || DEFAULT_ANNUAL_TIER;
    const nx = db.leaves.filter((l) => l.userId === myId && l.status === 'Approved' && l.end >= todayISO()).sort((a, b) => a.start.localeCompare(b.start))[0];
    return (
      <section className="upper">
        {kpi(ICONS.cal, 'Annual leave left', ab.remaining, 'days', tier + '-day tier', 'of ' + ab.ent + ' days', true)}
        {kpi(ICONS.check, 'My pending', myPendN, 'requests', myPendN ? 'awaiting decision' : 'all decided', 'your applications')}
        {kpi(ICONS.nextleave, 'Next approved leave', nx ? fmt(nx.start) : '—', '', nx ? nx.type : 'none', nx ? workingDays(db, nx.start, nx.end, currentUser.dept) + ' working day(s)' : '')}
        {kpi(ICONS.team, 'Team on leave today', on.filter((l) => userById(db, l.userId)?.dept === myDept).length, 'staff', myDept, 'your department')}
      </section>
    );
  }
  if (currentUser.role === 'SUPERVISOR') {
    const ab = balance(db, myId, 'Annual Leave');
    return (
      <section className="upper">
        {kpi(ICONS.check, 'Awaiting my approval', awaitMe.length, 'requests', awaitMe.length ? 'needs decision' : 'clear', 'your team', true)}
        {kpi(ICONS.team, 'Team on leave today', teamOn.length, 'staff', teamPend.length + ' pending', 'your team')}
        {kpi(ICONS.cal, 'Team pending', teamPend.length, 'requests', 'all stages', 'team applications')}
        {kpi(ICONS.nextleave, 'My annual left', ab.remaining, 'days', ab.available + ' available', 'my balance')}
      </section>
    );
  }
  if (currentUser.role === 'MANAGER' && !currentUser.isGM) {
    const myBal = balance(db, myId, 'Annual Leave');
    const deptLeaves = db.leaves.filter((l) => userById(db, l.userId)?.dept === myDept);
    const deptUsed = deptLeaves.filter((l) => l.status === 'Approved').reduce((a, l) => a + workingDays(db, l.start, l.end, myDept), 0);
    let ovn = 0;
    const ap = deptLeaves.filter((l) => l.status === 'Approved');
    for (let i = 0; i < ap.length; i++)
      for (let j = i + 1; j < ap.length; j++) {
        if (!(ap[i].end < ap[j].start || ap[j].end < ap[i].start)) ovn++;
      }
    const deptOn = on.filter((l) => userById(db, l.userId)?.dept === myDept);
    return (
      <section className="upper">
        {kpi(ICONS.check, 'Awaiting my approval', awaitMe.length, 'requests', awaitMe.length ? 'needs decision' : 'clear', myDept, true)}
        {kpi(ICONS.team, 'Dept on leave today', deptOn.length, 'staff', myDept, 'today')}
        {kpi(ICONS.cal, 'Dept days used', deptUsed, 'days', 'this year', myDept)}
        {kpi(ICONS.nextleave, 'Overlap warnings', ovn, 'pairs', ovn ? 'review calendar' : 'none', 'approved overlaps')}
        {kpi(ICONS.cal, 'My annual left', myBal.remaining, 'days', myBal.available + ' available', 'my balance')}
      </section>
    );
  }
  if (currentUser.role === 'HR_OFFICER') {
    const m = new Date().toISOString().slice(0, 7);
    const added = db.users.filter((u) => u.active && (u.dateJoined || '').slice(0, 7) === m).length;
    const toFile = db.leaves.filter((l) => l.status === 'Approved').length;
    const missing = db.leaves.filter((l) => l.status === 'Approved' && typeByName(db, l.type)?.docRequired && !l.doc).length;
    return (
      <section className="upper">
        {kpi(ICONS.employees, 'Total employees', db.users.filter((u) => u.active).length, 'staff', added + ' added', 'this month', true)}
        {kpi(ICONS.myapps, 'Approved to record', toFile, 'leaves', missing + ' missing docs', 'ready to file')}
        {kpi(ICONS.cal, 'Pending org-wide', db.leaves.filter((l) => l.status === 'Pending').length, 'requests', 'read-only', 'no approvals')}
        {kpi(ICONS.team, 'On leave today', total, 'staff', db.users.filter((u) => u.active).length + ' headcount', 'organisation')}
      </section>
    );
  }
  const cards: Array<[string, number, string, string, string, number, string]> = [
    ['Pending final approval', pending, 'Requests', pending ? 'needs decision' : 'clear', 'org-wide', 1, `<div class="kpi-chart"><span>New requests · last 7 days · peak ${rqPeak} ${rqDay}</span>${spark(newReq, '#159a7d')}</div>`],
    ['Total On Leave (Today)', total, 'Employees', total ? Math.round((total / db.users.filter((u) => u.active).length) * 100) + '%' : '0%', 'of staff', 0, `<div class="kpi-chart"><span>On leave · last 7 days · peak ${onPeak} ${onDay}</span>${spark(onLeave7, '#2f9e1f')}</div>`],
    ['Waiting over 3 days', db.leaves.filter((l) => l.status === 'Pending' && (Date.now() - new Date(l.submit + 'T00:00').getTime()) / 86400000 > 3).length, 'Requests', 'needs follow-up', 'older than 3 days', 0, ''],
    ['Headcount', db.users.filter((u) => u.active).length, 'Staff', 'all departments', 'active accounts', 0, ''],
  ];
  return (
    <section className="upper kpi2">
      {cards.map(([l, v, u2, p, s, f, x]) => (
        <div key={l} className={'card kpi ' + (f ? 'first' : '')}>
          <div className="lab">
            <span className="ic" dangerouslySetInnerHTML={{ __html: ICONS.cal }} />
            {l}
          </div>
          <div className="num">
            {v}
            <small>{u2}</small>
          </div>
          <span className="pill">{p}</span>
          <span className="sub">{s}</span>
          <span dangerouslySetInnerHTML={{ __html: x }} />
        </div>
      ))}
    </section>
  );
}

function empLeaves(db: DBT, currentUser: UserT) {
  if (currentUser.role === 'EMPLOYEE') return null;
  const upcoming = db.leaves.filter((l) => l.status === 'Approved' && l.end >= todayISO()).sort((a, b) => a.start.localeCompare(b.start)).slice(0, 3);
  if (!upcoming.length) return <p className="muted">No upcoming leaves.</p>;
  const ep = (l: DBT['leaves'][number]) => {
    const a = new Date(l.start + 'T00:00');
    const b = new Date(l.end + 'T00:00');
    return l.start === l.end
      ? a.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
      : `${a.getDate()}–${b.getDate()} ${b.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}`;
  };
  return (
    <>
      {upcoming.map((l) => {
        const u = userById(db, l.userId);
        return (
          <div className="emp" key={l.id}>
            <div className="avatar">{initials(u ? u.name : '?')}</div>
            <div>
              <strong>{u ? u.name : ''}</strong>
              <small>
                <span className="et" style={{ color: '#159a7d' }}>
                  {l.type}
                </span>{' '}
                <span className="muted">· {ep(l)}</span>
              </small>
            </div>
          </div>
        );
      })}
    </>
  );
}

function myBalance(
  db: DBT,
  currentUser: UserT,
  showView: (v: 'employees' | 'allapps' | 'reports' | 'dashboard' | 'apply' | 'myapps' | 'calendar' | 'settings') => void,
  openDialog: (d: { name: 'leave' } | { name: 'import' } | { name: 'detail'; leaveId: number }) => void,
  setApplyPrefill: (t: string | null) => void,
  commit: (fn: (db: DBT) => void) => boolean,
  toast: (m: string) => void,
) {
  void commit;
  void toast;
  if (currentUser.role === 'EMPLOYEE') return null;
  if (currentUser.role === 'HR_OFFICER') {
    const toFile = db.leaves.filter((l) => l.status === 'Approved').slice(0, 5);
    const b = balance(db, currentUser.id, 'Annual Leave');
    return (
      <div className="card">
        <div className="row">
          <h2>HR Officers Dashboard</h2>
          <span className="chip">{db.leaves.filter((l) => l.status === 'Approved').length} approved to file</span>
        </div>
        <p className="muted">
          My annual leave: {b.remaining} of {b.ent} days left (used {b.used}, pending {b.pend}).
        </p>
        <div className="row" style={{ marginTop: 12, flexWrap: 'wrap' }}>
          <button className="btn primary" onClick={() => showView('employees')}>
            Add employee
          </button>
          <button className="btn ghost" onClick={() => openDialog({ name: 'import' })}>
            Import employees
          </button>
          <button className="btn ghost" onClick={() => showView('allapps')}>
            Generate leave letter
          </button>
          <button className="btn ghost" onClick={() => showView('reports')}>
            Export report
          </button>
        </div>
        <div style={{ marginTop: 12 }}>
          {toFile.map((l) => {
            const u = userById(db, l.userId);
            return (
              <div className="trow" key={l.id}>
                <span className="tn">
                  {u?.name || ''} — {l.type}
                </span>
                <span className="tc">{period(l)}</span>
                <button className="mini" data-detail={l.id} onClick={() => openDialog({ name: 'detail', leaveId: l.id })}>
                  View
                </button>
              </div>
            );
          })}
          {!toFile.length && <p className="muted">No approved leave to file.</p>}
        </div>
      </div>
    );
  }
  const mine = db.leaves.filter((l) => l.status === 'Pending' && canDecide(db, l, currentUser)).sort((a, b) => a.submit.localeCompare(b.submit)).slice(0, 5);
  const recent = db.leaves.filter((l) => ['Approved', 'Rejected'].includes(l.status)).sort((a, b) => (b.decidedAt || '').localeCompare(a.decidedAt || '')).slice(0, 3);
  void setApplyPrefill;
  return (
    <div className="card">
      <div className="row">
        <h2>{currentUser.isGM || currentUser.role === 'HR_MANAGER' ? 'Organisation snapshot' : 'Approvals preview'}</h2>
        <span className="chip">{db.leaves.filter((l) => l.status === 'Pending').length} open requests org-wide</span>
      </div>
      <div style={{ marginTop: 12 }}>
        {mine.map((l) => {
          const u = userById(db, l.userId);
          return (
            <div className="trow" key={l.id}>
              <span className="tn">
                {u?.name || ''} — {l.type}
              </span>
              <span className="tc">{l.status}</span>
              <button className="mini" data-detail={l.id} onClick={() => openDialog({ name: 'detail', leaveId: l.id })}>
                View
              </button>
            </div>
          );
        })}
        {!mine.length && <p className="muted">Nothing waiting for your decision.</p>}
      </div>
      {(currentUser.isGM || currentUser.role === 'HR_MANAGER') && (
        <>
          <h2 style={{ marginTop: 14 }}>Recently decided</h2>
          <div style={{ marginTop: 8 }}>
            {recent.map((l) => {
              const u = userById(db, l.userId);
              return (
                <div className="trow" key={l.id}>
                  <span className="tn">
                    {u?.name || ''} — {l.type}
                  </span>
                  <span className={'status ' + l.status}>{statusLabel(l.status)}</span>
                </div>
              );
            })}
            {!recent.length && <p className="muted">No decisions yet.</p>}
          </div>
        </>
      )}
      {(currentUser.isGM || currentUser.role === 'HR_MANAGER') &&
        (() => {
          const b = balance(db, currentUser.id, 'Annual Leave');
          return (
            <p className="muted">
              My annual leave: {b.remaining} of {b.ent} days left (used {b.used}, pending {b.pend}).
            </p>
          );
        })()}
      <p className="muted" style={{ marginTop: 8 }}>
        All numbers above are computed live from applications dated today ({fmt(todayISO())}), not stored counters. Balances deduct approved and
        pending days; rejections and cancellations restore them.
      </p>
    </div>
  );
}

function typesCard(
  db: DBT,
  currentUser: UserT,
  setApplyPrefill: (t: string | null) => void,
  showView: (v: 'apply') => void,
  donutRef: React.RefObject<HTMLCanvasElement | null>,
) {
  const types = db.types.filter((t) => t.active);
  const on = db.leaves.filter((l) => l.status === 'Approved' && l.start <= todayISO() && l.end >= todayISO());
  const total = on.length;
  const isEmp = currentUser.role === 'EMPLOYEE';
  const eligKeys = eligibleTypeKeys(currentUser);
  const shownTypes = isEmp ? types.filter((t) => !eligKeys || eligKeys.indexOf(typeKeyOf(t.name)) >= 0) : types;
  return (
    <div className="card types">
      <div className="row">
        <h2 id="typesTitle">{isEmp ? 'My Leave Balance (' + new Date().getFullYear() + ')' : 'On leave today by type'}</h2>
      </div>
      <div className="donut-wrap">
        <canvas id="donut" width={168} height={168} style={{ width: 168 }} ref={donutRef} />
      </div>
      <div id="typeRows">
        {isEmp
          ? shownTypes.map((t) => {
              const b = balance(db, currentUser.id, t.name);
              const pct = b.ent ? Math.round((b.remaining / b.ent) * 100) : 0;
              const tier = t.name === 'Annual Leave' ? ' <span class="chip">' + (currentUser.annualTier || DEFAULT_ANNUAL_TIER) + '-day tier</span>' : '';
              return (
                <div
                  className="trow"
                  key={t.id}
                  onClick={() => {
                    setApplyPrefill(t.name);
                    showView('apply');
                  }}
                  style={{ cursor: 'pointer' }}
                >
                  <span className="tp" style={{ background: t.color }}>
                    {b.remaining}
                  </span>
                  <span className="tn" dangerouslySetInnerHTML={{ __html: t.name + tier }} />
                  <span className="tc">
                    {b.remaining} of {b.ent} days left
                  </span>
                  <span className="balbar" style={{ width: '100%', margin: '8px 0 0' }}>
                    <i style={{ width: pct + '%' }} />
                  </span>
                </div>
              );
            })
          : types.map((t) => {
              const v = on.filter((l) => l.type === t.name).length;
              return (
                <div className="trow" key={t.id}>
                  <span className="tp" style={{ background: t.color }}>
                    {total ? Math.round((v / total) * 100) : 0}%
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
}

function FilterDialog({
  db,
  typeF,
  statusF,
  onType,
  onStatus,
  onClear,
  onClose,
}: {
  db: DBT;
  typeF: string;
  statusF: string;
  onType: (v: string) => void;
  onStatus: (v: string) => void;
  onClear: () => void;
  onClose: () => void;
}) {
  return (
    <Modal id="filterDlg" open onClose={onClose}>
      <form method="dialog" className="pad" style={{ padding: 22 }} onSubmit={(e) => { e.preventDefault(); onClose(); }}>
        <div className="row">
          <h2 style={{ fontSize: 16 }}>Filter leave activity</h2>
          <button className="x" aria-label="Close" onClick={onClose}>
            ×
          </button>
        </div>
        <p className="muted">Filters apply instantly to the table below.</p>
        <div style={{ display: 'grid', gap: 12, marginTop: 14 }}>
          <label className="f">
            Leave type
            <select className="sel" id="typeFilter" value={typeF} onChange={(e) => onType(e.target.value)}>
              <option value="">All types</option>
              {db.types.map((t) => (
                <option key={t.id}>{t.name}</option>
              ))}
            </select>
          </label>
          <label className="f">
            Status
            <select className="sel" id="statusFilter" value={statusF} onChange={(e) => onStatus(e.target.value)}>
              <option value="">All status</option>
              <option>Approved</option>
              <option>Pending</option>
              <option>Rejected</option>
              <option>Cancelled</option>
            </select>
          </label>
        </div>
        <div className="row" style={{ justifyContent: 'space-between', marginTop: 16, gap: 8 }}>
          <button className="btn ghost" type="button" onClick={onClear}>
            Clear filters
          </button>
          <button className="btn primary" type="submit">
            Show results
          </button>
        </div>
      </form>
    </Modal>
  );
}

import Modal from './Modal';
