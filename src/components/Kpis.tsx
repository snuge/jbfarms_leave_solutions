import type { User } from '../types';
import { todayISO } from '../lib/core';
import { balance, canDecide, onLeaveToday, scopeFor, useDb, userById, workingDays } from '../lib/db';
import { Badge, Card } from './ui';

type BadgeTone = 'green' | 'amber' | 'red' | 'neutral';

export function Kpis({ user }: { user: User }) {
  const db = useDb();
  const on = onLeaveToday();
  const total = on.length;
  const activeCount = db.users.filter((u) => u.active).length;

  const card = (label: string, value: string | number, badge: string, caption: string, tone: BadgeTone = 'neutral') => (
    <Card className="flex flex-col justify-between gap-2.5 h-full p-5!">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-gray-500 dark:text-zinc-400 whitespace-nowrap">{label}</span>
        <Badge tone={tone}>{badge}</Badge>
      </div>
      <div className="text-[28px] leading-none font-semibold tracking-tight text-gray-900 dark:text-gray-100 tabular-nums">
        {value}
      </div>
      <div className="text-[11.5px] text-gray-400 dark:text-zinc-500">{caption}</div>
    </Card>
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
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5">
        {card('Annual Leave Left', `${ab.remaining}d`, `${tier}d tier`, `${ab.used} used · ${ab.pend} pending`, 'green')}
        {card('Pending Requests', myPend, myPend ? 'in review' : 'all clear', 'Your active applications', myPend ? 'amber' : 'green')}
        {card(
          'Next Approved',
          nx ? new Date(nx.start + 'T00:00').toLocaleDateString('en-GB', { day: '2-digit', month: 'short' }) : '—',
          nx ? nx.type.replace(' Leave', '') : 'none',
          nx ? `${workingDays(nx.start, nx.end, user.dept)} working day(s)` : 'No upcoming leave',
          nx ? 'green' : 'neutral',
        )}
        {card('Team Off Today', deptOn, user.dept, 'Colleagues on approved leave', 'neutral')}
      </section>
    );
  }

  if (user.role === 'SUPERVISOR') {
    const ab = balance(user.id, 'Annual Leave');
    const teamIds = scopeFor(user);
    const teamOn = on.filter((l) => teamIds.includes(l.userId)).length;
    const teamPend = db.leaves.filter((l) => l.status === 'Pending' && teamIds.includes(l.userId)).length;
    const awaitMe = db.leaves.filter((l) => l.status === 'Pending' && canDecide(l, user)).length;
    return (
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5">
        {card('Awaiting Approval', awaitMe, awaitMe ? 'action needed' : 'clear', 'Direct reports queue', awaitMe ? 'amber' : 'green')}
        {card('Team Off Today', teamOn, `${teamPend} pending`, 'Approved absences today', 'neutral')}
        {card('Team Pending', teamPend, 'all stages', 'Open team requests', teamPend ? 'amber' : 'neutral')}
        {card('My Annual Left', `${ab.remaining}d`, `${user.annualTier || 10}d tier`, `Of ${ab.ent} days entitlement`, 'green')}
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
    const deptOn = on.filter((l) => userById(l.userId)?.dept === user.dept).length;
    const awaitMe = db.leaves.filter((l) => l.status === 'Pending' && canDecide(l, user)).length;
    return (
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5">
        {card('Awaiting Approval', awaitMe, awaitMe ? 'action needed' : 'clear', `${user.dept} department`, awaitMe ? 'amber' : 'green')}
        {card('Dept Off Today', deptOn, ovn ? `${ovn} overlap` : 'no overlap', `${user.dept} active absences`, ovn ? 'red' : 'green')}
        {card('Dept Days Used', `${deptUsed}d`, 'YTD', `Approved days in ${user.dept}`, 'neutral')}
        {card('My Annual Left', `${myBal.remaining}d`, `${user.annualTier || 10}d tier`, `Of ${myBal.ent} days entitlement`, 'green')}
      </section>
    );
  }

  if (user.role === 'HR_OFFICER') {
    const m = new Date().toISOString().slice(0, 7);
    const added = db.users.filter((u) => u.active && (u.dateJoined || '').slice(0, 7) === m).length;
    const toFile = db.leaves.filter((l) => l.status === 'Approved').length;
    const missing = db.leaves.filter((l) => l.status === 'Approved' && (db.types.find((t) => t.name === l.type)?.docRequired) && !l.doc).length;
    return (
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5">
        {card('Active Employees', activeCount, `+${added} this mo`, `${db.departments.length} departments`, 'green')}
        {card('Approved to File', toFile, missing ? `${missing} missing doc` : 'complete', 'Ready for record filing', missing ? 'amber' : 'green')}
        {card('Pending Org-wide', db.leaves.filter((l) => l.status === 'Pending').length, 'in flow', 'Awaiting manager/HR decision', 'neutral')}
        {card('On Leave Today', total, `${activeCount ? Math.round((total / activeCount) * 100) : 0}%`, 'Of active workforce', 'neutral')}
      </section>
    );
  }

  const pending = db.leaves.filter((l) => l.status === 'Pending').length;
  const stale = db.leaves.filter(
    (l) => l.status === 'Pending' && (Date.now() - new Date(l.submit + 'T00:00').getTime()) / 86400000 > 3,
  ).length;
  const pctOn = activeCount ? Math.round((total / activeCount) * 100) : 0;

  // Compute departments with overlapping active (Pending or Approved) leaves
  const today = todayISO();
  const activeLeaves = db.leaves.filter((l) => (l.status === 'Approved' || l.status === 'Pending') && l.end >= today);
  const overlapDepts = new Set<string>();
  for (let i = 0; i < activeLeaves.length; i++) {
    const d1 = userById(activeLeaves[i].userId)?.dept;
    if (!d1) continue;
    for (let j = i + 1; j < activeLeaves.length; j++) {
      if (activeLeaves[i].userId === activeLeaves[j].userId) continue;
      const d2 = userById(activeLeaves[j].userId)?.dept;
      if (d1 !== d2) continue;
      if (!(activeLeaves[i].end < activeLeaves[j].start || activeLeaves[j].end < activeLeaves[i].start)) {
        overlapDepts.add(d1);
      }
    }
  }
  const ovList = Array.from(overlapDepts);

  return (
    <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5">
      {card('Pending Approvals', pending, pending ? 'review' : 'clear', 'Open requests org-wide', pending ? 'amber' : 'green')}
      {card('On Leave Today', total, `${pctOn}% off`, `${activeCount - total} staff available today`, 'green')}
      {card('Overdue (> 3d)', stale, stale ? 'follow up' : 'on track', 'Waiting longer than 3 days', stale ? 'red' : 'green')}
      {card(
        'Dept Overlaps',
        ovList.length,
        ovList.length ? ovList[0] : 'clear',
        ovList.length ? `${ovList.slice(0, 2).join(', ')} have concurrent dates` : 'No overlapping dept dates',
        ovList.length ? 'amber' : 'green',
      )}
    </section>
  );
}
