import type { User } from '../types';
import { todayISO } from '../lib/core';
import { balance, canDecide, onLeaveToday, scopeFor, useDb, userById, workingDays } from '../lib/db';
import { Badge } from './ui';

type BadgeTone = 'green' | 'amber' | 'red' | 'neutral';
type CardTint = 'mint' | 'sage' | 'warm';

const TINT_CLS: Record<CardTint, string> = {
  mint: 'bg-[#eef8f2]/95 dark:bg-[#14251d]/95 border-emerald-900/[0.08] dark:border-emerald-400/15',
  sage: 'bg-[#f3f9e8]/95 dark:bg-[#192418]/95 border-lime-900/[0.08] dark:border-lime-400/15',
  warm: 'bg-[#fef7ec]/95 dark:bg-[#241d15]/95 border-amber-900/[0.08] dark:border-amber-400/15',
};

export function Kpis({ user }: { user: User }) {
  const db = useDb();
  const on = onLeaveToday();
  const total = on.length;
  const activeCount = db.users.filter((u) => u.active).length;

  const card = (
    label: string,
    value: string | number,
    badge: string,
    caption: string,
    tone: BadgeTone,
    tint: CardTint,
  ) => (
    <div
      className={`rounded-2xl border p-4 sm:p-5 flex flex-col justify-between gap-2 shadow-[0_2px_10px_rgba(11,77,54,0.04)] ${TINT_CLS[tint]}`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-emerald-950/70 dark:text-zinc-300 whitespace-nowrap">{label}</span>
        <Badge tone={tone}>{badge}</Badge>
      </div>
      <div className="text-[26px] leading-none font-bold tracking-tight text-gray-900 dark:text-gray-100 tabular-nums my-0.5">
        {value}
      </div>
      <div className="text-[11px] text-emerald-950/55 dark:text-zinc-400">{caption}</div>
    </div>
  );

  if (user.role === 'EMPLOYEE') {
    const ab = balance(user.id, 'Annual Leave');
    const tier = user.annualTier || 10;
    const myPend = db.leaves.filter((l) => l.userId === user.id && l.status === 'Pending').length;
    const nx = db.leaves
      .filter((l) => l.userId === user.id && l.status === 'Approved' && l.end >= todayISO())
      .sort((a, b) => a.start.localeCompare(b.start))[0];
    return (
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-5">
        {card('Annual Leave Left', `${ab.remaining}d`, `${tier}d tier`, `${ab.used} used · ${ab.pend} pending`, 'green', 'mint')}
        {card('Pending Requests', myPend, myPend ? 'in review' : 'all clear', 'Your active applications', myPend ? 'amber' : 'green', 'warm')}
        {card(
          'Next Approved',
          nx ? new Date(nx.start + 'T00:00').toLocaleDateString('en-GB', { day: '2-digit', month: 'short' }) : '—',
          nx ? nx.type.replace(' Leave', '') : 'none',
          nx ? `${workingDays(nx.start, nx.end, user.dept)} working day(s)` : 'No upcoming leave',
          nx ? 'green' : 'neutral',
          'sage',
        )}
      </section>
    );
  }

  if (user.role === 'SUPERVISOR') {
    const teamIds = scopeFor(user);
    const teamOn = on.filter((l) => teamIds.includes(l.userId)).length;
    const teamPend = db.leaves.filter((l) => l.status === 'Pending' && teamIds.includes(l.userId)).length;
    const awaitMe = db.leaves.filter((l) => l.status === 'Pending' && canDecide(l, user)).length;
    return (
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-5">
        {card('Awaiting Approval', awaitMe, awaitMe ? 'review' : 'clear', 'Direct reports queue', awaitMe ? 'amber' : 'green', 'warm')}
        {card('Team Off Today', teamOn, `${teamPend} pending`, 'Approved absences today', 'green', 'mint')}
        {card('Team Pending', teamPend, 'all stages', 'Open team requests', teamPend ? 'amber' : 'neutral', 'sage')}
      </section>
    );
  }

  if (user.role === 'MANAGER' && !user.isGM) {
    const deptLeaves = db.leaves.filter((l) => userById(l.userId)?.dept === user.dept);
    const deptUsed = deptLeaves.filter((l) => l.status === 'Approved').reduce((a, l) => a + workingDays(l.start, l.end, user.dept), 0);
    const deptOn = on.filter((l) => userById(l.userId)?.dept === user.dept).length;
    const awaitMe = db.leaves.filter((l) => l.status === 'Pending' && canDecide(l, user)).length;
    return (
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-5">
        {card('Awaiting Approval', awaitMe, awaitMe ? 'review' : 'clear', `${user.dept} department`, awaitMe ? 'amber' : 'green', 'warm')}
        {card('Dept Off Today', deptOn, user.dept, `${user.dept} active absences`, 'green', 'mint')}
        {card('Dept Days Used', `${deptUsed}d`, 'YTD', `Approved days in ${user.dept}`, 'neutral', 'sage')}
      </section>
    );
  }

  if (user.role === 'HR_OFFICER') {
    const toFile = db.leaves.filter((l) => l.status === 'Approved').length;
    const missing = db.leaves.filter((l) => l.status === 'Approved' && (db.types.find((t) => t.name === l.type)?.docRequired) && !l.doc).length;
    const pendOrg = db.leaves.filter((l) => l.status === 'Pending').length;
    return (
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-5">
        {card('Approved to File', toFile, missing ? `${missing} missing doc` : 'complete', 'Ready for record filing', missing ? 'amber' : 'green', 'mint')}
        {card('Pending Org-wide', pendOrg, 'in flow', 'Awaiting manager/HR decision', 'amber', 'warm')}
        {card('On Leave Today', total, `${activeCount ? Math.round((total / activeCount) * 100) : 0}% off`, `${activeCount - total} staff available today`, 'green', 'sage')}
      </section>
    );
  }

  // HR Manager / GM: ONLY 3 clean KPI cards
  const pendingLeaves = db.leaves.filter((l) => l.status === 'Pending');
  const pending = pendingLeaves.length;
  const stale = pendingLeaves.filter(
    (l) => (Date.now() - new Date(l.submit + 'T00:00').getTime()) / 86400000 > 3,
  ).length;
  const pctOn = activeCount ? Math.round((total / activeCount) * 100) : 0;

  return (
    <section className="grid grid-cols-1 sm:grid-cols-3 gap-5">
      {card('Pending Approvals', pending, pending ? 'review' : 'clear', 'Open requests org-wide', pending ? 'amber' : 'green', 'mint')}
      {card('On Leave Today', total, `${pctOn}% off`, `${activeCount - total} staff available today`, 'green', 'sage')}
      {card('Overdue (> 3d)', stale, stale ? 'follow up' : 'on track', 'Waiting longer than 3 days', stale ? 'red' : 'green', 'warm')}
    </section>
  );
}
