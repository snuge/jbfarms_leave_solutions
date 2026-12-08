import type { User } from '../types';
import { ICONS } from '../lib/icons';
import { esc, offset, todayISO } from '../lib/core';
import { balance, canDecide, onLeaveToday, scopeFor, useDb, userById, workingDays } from '../lib/db';
import { Icon } from './Icon';

function spark(vals: number[], color: string): string {
  const max = Math.max(1, ...vals);
  const pts = vals.map((v, i) => (8 + (i * 184) / 6).toFixed(1) + ',' + (50 - (v / max) * 40).toFixed(1));
  const line = pts.join(' ');
  return `<svg class="spark" viewBox="0 0 200 56" preserveAspectRatio="none" aria-hidden="true"><polygon points="8,54 ${line} 192,54" fill="${color}" opacity="0.14"/><polyline class="spark-line" points="${line}" fill="none" stroke="${color}" stroke-width="2.5" vector-effect="non-scaling-stroke" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
}

// Role dashboards: same KPI cards as the base version.
export function Kpis({ user }: { user: User }) {
  const db = useDb();
  const on = onLeaveToday();
  const total = on.length;
  const pend = db.leaves.filter((l) => l.status === 'Pending' && (user.isGM || user.role === 'HR_MANAGER' || canDecide(l, user) || l.userId === user.id));
  const pending = pend.length;
  const last7 = [...Array(7)].map((_, i) => offset(i - 6));
  const newReq = last7.map((s) => db.leaves.filter((l) => l.submit === s).length);
  const onLeave7 = last7.map((s) => db.leaves.filter((l) => l.status === 'Approved' && l.start <= s && l.end >= s).length);
  const dayShort = (s: string) => new Date(s + 'T00:00').toLocaleDateString('en-GB', { weekday: 'short' });
  const peakOf = (a: number[]) => {
    const m = Math.max(...a);
    return [m, dayShort(last7[a.indexOf(m)])] as const;
  };
  const [rqPeak, rqDay] = peakOf(newReq);
  const [onPeak, onDay] = peakOf(onLeave7);
  const kpi = (ic: string, label: string, num: string | number, unit: string, pill: string, sub: string, first?: boolean) => (
    <div className={'card kpi' + (first ? ' first' : '')}>
      <div className="lab"><span className="ic"><Icon svg={ic} /></span>{label}</div>
      <div className="num">{num}<small>{unit}</small></div>
      <span className="pill">{pill}</span>
      <span className="sub">{sub}</span>
    </div>
  );

  if (user.role === 'EMPLOYEE') {
    const ab = balance(user.id, 'Annual Leave');
    const tier = user.annualTier || 10;
    const nx = db.leaves.filter((l) => l.userId === user.id && l.status === 'Approved' && l.end >= todayISO()).sort((a, b) => a.start.localeCompare(b.start))[0];
    return (
      <section className="upper">
        {kpi(ICONS.cal, 'Annual leave left', ab.remaining, 'days', tier + '-day tier', 'of ' + ab.ent + ' days', true)}
        {kpi(ICONS.check, 'My pending', db.leaves.filter((l) => l.userId === user.id && l.status === 'Pending').length, 'requests', 'awaiting decision', 'your applications')}
        {kpi(ICONS.nextleave, 'Next approved leave', nx ? new Date(nx.start + 'T00:00').toLocaleDateString('en-GB', { day: '2-digit', month: 'short' }) : '—', '', nx ? nx.type : 'none', nx ? workingDays(nx.start, nx.end) + ' working day(s)' : '')}
        {kpi(ICONS.team, 'Team on leave today', on.filter((l) => userById(l.userId)?.dept === user.dept).length, 'staff', user.dept, 'your department')}
      </section>
    );
  }
  if (user.role === 'SUPERVISOR') {
    const ab = balance(user.id, 'Annual Leave');
    const teamIds = scopeFor(user);
    const teamOn = on.filter((l) => teamIds.includes(l.userId));
    const teamPend = db.leaves.filter((l) => l.status === 'Pending' && teamIds.includes(l.userId));
    const awaitMe = db.leaves.filter((l) => l.status === 'Pending' && canDecide(l, user));
    return (
      <section className="upper">
        {kpi(ICONS.check, 'Awaiting my approval', awaitMe.length, 'requests', awaitMe.length ? 'needs decision' : 'clear', 'your team', true)}
        {kpi(ICONS.team, 'Team on leave today', teamOn.length, 'staff', teamPend.length + ' pending', 'your team')}
        {kpi(ICONS.cal, 'Team pending', teamPend.length, 'requests', 'all stages', 'team applications')}
        {kpi(ICONS.nextleave, 'My annual left', ab.remaining, 'days', ab.available + ' available', 'my balance')}
      </section>
    );
  }
  if (user.role === 'MANAGER' && !user.isGM) {
    const myBal = balance(user.id, 'Annual Leave');
    const deptLeaves = db.leaves.filter((l) => userById(l.userId)?.dept === user.dept);
    const deptUsed = deptLeaves.filter((l) => l.status === 'Approved').reduce((a, l) => a + workingDays(l.start, l.end, user.dept), 0);
    let ovn = 0;
    const ap = deptLeaves.filter((l) => l.status === 'Approved');
    for (let i = 0; i < ap.length; i++) for (let j = i + 1; j < ap.length; j++) {
      if (!(ap[i].end < ap[j].start || ap[j].end < ap[i].start)) ovn++;
    }
    const deptOn = on.filter((l) => userById(l.userId)?.dept === user.dept);
    const awaitMe = db.leaves.filter((l) => l.status === 'Pending' && canDecide(l, user));
    return (
      <section className="upper">
        {kpi(ICONS.check, 'Awaiting my approval', awaitMe.length, 'requests', awaitMe.length ? 'needs decision' : 'clear', user.dept, true)}
        {kpi(ICONS.team, 'Dept on leave today', deptOn.length, 'staff', user.dept, 'today')}
        {kpi(ICONS.cal, 'Dept days used', deptUsed, 'days', 'this year', user.dept)}
        {kpi(ICONS.nextleave, 'Overlap warnings', ovn, 'pairs', ovn ? 'review calendar' : 'none', 'approved overlaps')}
        {kpi(ICONS.cal, 'My annual left', myBal.remaining, 'days', myBal.available + ' available', 'my balance')}
      </section>
    );
  }
  if (user.role === 'HR_OFFICER') {
    const m = new Date().toISOString().slice(0, 7);
    const added = db.users.filter((u) => u.active && (u.dateJoined || '').slice(0, 7) === m).length;
    const toFile = db.leaves.filter((l) => l.status === 'Approved').length;
    const missing = db.leaves.filter((l) => l.status === 'Approved' && (db.types.find((t) => t.name === l.type)?.docRequired) && !l.doc).length;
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
    ['Pending final approval', pending, 'Requests', pending ? 'needs decision' : 'clear', 'org-wide', 1, `<div class="kpi-chart"><span>New requests · last 7 days · peak ${rqPeak} ${esc(rqDay)}</span>${spark(newReq, '#159a7d')}</div>`],
    ['Total On Leave (Today)', total, 'Employees', total ? Math.round((total / db.users.filter((u) => u.active).length) * 100) + '%' : '0%', 'of staff', 0, `<div class="kpi-chart"><span>On leave · last 7 days · peak ${onPeak} ${esc(onDay)}</span>${spark(onLeave7, '#2f9e1f')}</div>`],
    ['Waiting over 3 days', db.leaves.filter((l) => l.status === 'Pending' && (Date.now() - new Date(l.submit + 'T00:00').getTime()) / 86400000 > 3).length, 'Requests', 'needs follow-up', 'older than 3 days', 0, ''],
    ['Headcount', db.users.filter((u) => u.active).length, 'Staff', 'all departments', 'active accounts', 0, ''],
  ];
  return (
    <section className="upper kpi2">
      {cards.map(([l, v, u2, p, s, f, x]) => (
        <div key={l} className={'card kpi' + (f ? ' first' : '')}>
          <div className="lab"><span className="ic"><Icon svg={ICONS.cal} /></span>{l}</div>
          <div className="num">{v}<small>{u2}</small></div>
          <span className="pill">{p}</span>
          <span className="sub">{s}</span>
          {x ? <span dangerouslySetInnerHTML={{ __html: x }} /> : null}
        </div>
      ))}
    </section>
  );
}
