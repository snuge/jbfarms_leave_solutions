import type { User } from '../types';
import { ICONS } from '../lib/icons';
import { todayISO } from '../lib/core';
import { balance, canDecide, onLeaveToday, scopeFor, useDb, userById, workingDays } from '../lib/db';
import { Icon } from './Icon';

export function Kpis({ user }: { user: User }) {
  const db = useDb();
  const on = onLeaveToday();
  const total = on.length;
  const activeCount = db.users.filter((u) => u.active).length;

  const kpi = (
    ic: string,
    label: string,
    num: string | number,
    unit: string,
    pill: string,
    sub: string,
    tone: 'primary' | 'default' | 'warn' = 'default',
  ) => (
    <div className={'card kpi' + (tone === 'primary' ? ' first' : tone === 'warn' ? ' kpi-warn' : '')}>
      <div className="lab">
        <span className="ic"><Icon svg={ic} /></span>
        <span>{label}</span>
      </div>
      <div className="num">
        {num}
        {unit ? <small>{unit}</small> : null}
      </div>
      <div className="kpi-foot">
        <span className="pill">{pill}</span>
        {sub ? <span className="sub">{sub}</span> : null}
      </div>
    </div>
  );

  if (user.role === 'EMPLOYEE') {
    const ab = balance(user.id, 'Annual Leave');
    const tier = user.annualTier || 10;
    const myPend = db.leaves.filter((l) => l.userId === user.id && l.status === 'Pending').length;
    const nx = db.leaves
      .filter((l) => l.userId === user.id && l.status === 'Approved' && l.end >= todayISO())
      .sort((a, b) => a.start.localeCompare(b.start))[0];
    const deptOn = on.filter((l) => userById(l.userId)?.dept === user.dept).length;
    return (
      <section className="upper">
        {kpi(ICONS.cal, 'Annual leave left', ab.remaining, 'days', `${tier}-day tier`, `of ${ab.ent} days`, 'primary')}
        {kpi(ICONS.check, 'My pending', myPend, myPend === 1 ? 'request' : 'requests', myPend ? 'in review' : 'all clear', 'your applications')}
        {kpi(
          ICONS.nextleave,
          'Next approved leave',
          nx ? new Date(nx.start + 'T00:00').toLocaleDateString('en-GB', { day: '2-digit', month: 'short' }) : '—',
          '',
          nx ? nx.type : 'none scheduled',
          nx ? `${workingDays(nx.start, nx.end, user.dept)} working day(s)` : '',
        )}
        {kpi(ICONS.team, 'Team on leave today', deptOn, 'staff', user.dept, 'your department')}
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
        {kpi(ICONS.check, 'Awaiting my approval', awaitMe.length, awaitMe.length === 1 ? 'request' : 'requests', awaitMe.length ? 'needs decision' : 'all clear', 'your team', 'primary')}
        {kpi(ICONS.team, 'Team on leave today', teamOn.length, 'staff', `${teamPend.length} pending`, 'your team')}
        {kpi(ICONS.cal, 'Team pending', teamPend.length, teamPend.length === 1 ? 'request' : 'requests', 'all stages', 'team applications')}
        {kpi(ICONS.nextleave, 'My annual left', ab.remaining, 'days', `${user.annualTier || 10}-day tier`, `of ${ab.ent} days`)}
      </section>
    );
  }

  if (user.role === 'MANAGER' && !user.isGM) {
    const myBal = balance(user.id, 'Annual Leave');
    const deptLeaves = db.leaves.filter((l) => userById(l.userId)?.dept === user.dept);
    const deptUsed = deptLeaves.filter((l) => l.status === 'Approved').reduce((a, l) => a + workingDays(l.start, l.end, user.dept), 0);
    let ovn = 0;
    const ap = deptLeaves.filter((l) => l.status === 'Approved');
    for (let i = 0; i < ap.length; i++) {
      for (let j = i + 1; j < ap.length; j++) {
        if (!(ap[i].end < ap[j].start || ap[j].end < ap[i].start)) ovn++;
      }
    }
    const deptOn = on.filter((l) => userById(l.userId)?.dept === user.dept);
    const awaitMe = db.leaves.filter((l) => l.status === 'Pending' && canDecide(l, user));
    return (
      <section className="upper">
        {kpi(ICONS.check, 'Awaiting my approval', awaitMe.length, awaitMe.length === 1 ? 'request' : 'requests', awaitMe.length ? 'needs decision' : 'all clear', user.dept, 'primary')}
        {kpi(ICONS.team, 'Dept on leave today', deptOn.length, 'staff', ovn ? `${ovn} overlap${ovn > 1 ? 's' : ''}` : 'no overlaps', user.dept, ovn ? 'warn' : 'default')}
        {kpi(ICONS.cal, 'Dept days used', deptUsed, 'days', 'this year', user.dept)}
        {kpi(ICONS.nextleave, 'My annual left', myBal.remaining, 'days', `${user.annualTier || 10}-day tier`, `of ${myBal.ent} days`)}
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
        {kpi(ICONS.employees, 'Total employees', activeCount, 'staff', `${added} added`, 'this month', 'primary')}
        {kpi(ICONS.myapps, 'Approved to record', toFile, 'leaves', missing ? `${missing} missing docs` : 'docs complete', 'ready to file', missing ? 'warn' : 'default')}
        {kpi(ICONS.cal, 'Pending org-wide', db.leaves.filter((l) => l.status === 'Pending').length, 'requests', 'read-only', 'in approval flow')}
        {kpi(ICONS.team, 'On leave today', total, 'staff', `${activeCount ? Math.round((total / activeCount) * 100) : 0}%`, 'of active staff')}
      </section>
    );
  }

  // HR Manager / General Manager
  const pending = db.leaves.filter((l) => l.status === 'Pending').length;
  const stale = db.leaves.filter(
    (l) => l.status === 'Pending' && (Date.now() - new Date(l.submit + 'T00:00').getTime()) / 86400000 > 3,
  ).length;
  const pctOn = activeCount ? Math.round((total / activeCount) * 100) : 0;

  return (
    <section className="upper">
      {kpi(ICONS.check, 'Pending approvals', pending, pending === 1 ? 'request' : 'requests', pending ? 'needs decision' : 'all clear', 'org-wide', 'primary')}
      {kpi(ICONS.team, 'On leave today', total, total === 1 ? 'employee' : 'employees', `${pctOn}% of staff`, 'active today')}
      {kpi(ICONS.cal, 'Waiting over 3 days', stale, stale === 1 ? 'request' : 'requests', stale ? 'needs follow-up' : 'on track', 'older than 3 days', stale ? 'warn' : 'default')}
      {kpi(ICONS.employees, 'Active headcount', activeCount, 'staff', `${db.departments.length} departments`, 'active accounts')}
    </section>
  );
}
