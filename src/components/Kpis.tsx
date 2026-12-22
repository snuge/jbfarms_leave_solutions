import type { User } from '../types';
import { todayISO } from '../lib/core';
import { balance, canDecide, onLeaveToday, scopeFor, useDb, userById, workingDays } from '../lib/db';
import { useUI } from '../state/ui';
import type { ViewKey } from '../state/session';

type CardTint = 'mint' | 'sage' | 'warm';

const TINT_CLS: Record<CardTint, string> = {
  mint: 'bg-[#eef8f2]/95 dark:bg-[#14251d]/95 border-emerald-900/[0.08] dark:border-emerald-400/15 hover:border-[#1b6546]/40',
  sage: 'bg-[#f3f9e8]/95 dark:bg-[#192418]/95 border-lime-900/[0.08] dark:border-lime-400/15 hover:border-[#1b6546]/40',
  warm: 'bg-[#fef7ec]/95 dark:bg-[#241d15]/95 border-amber-900/[0.08] dark:border-amber-400/15 hover:border-amber-600/40',
};

export function Kpis({ user }: { user: User }) {
  const db = useDb();
  const { showView } = useUI();
  const on = onLeaveToday(user);
  const total = on.length;
  const activeCount = db.users.filter((u) => u.active).length;
  const curYear = String(new Date().getFullYear());

  const card = (
    label: string,
    value: string | number,
    caption: string,
    tint: CardTint,
    target: ViewKey,
  ) => (
    <button
      type="button"
      onClick={() => showView(target)}
      className={`group text-left rounded-2xl border p-4 sm:p-5 flex flex-col justify-between gap-2 shadow-[0_2px_10px_rgba(11,77,54,0.04)] hover:-translate-y-0.5 hover:shadow-[0_6px_18px_rgba(11,77,54,0.08)] transition-all cursor-pointer ${TINT_CLS[tint]}`}
    >
      <div className="flex items-center justify-between gap-2 w-full">
        <span className="text-xs font-medium text-emerald-950/70 dark:text-zinc-300 whitespace-nowrap">{label}</span>
        <span
          aria-hidden="true"
          className="w-6 h-6 rounded-full bg-white/80 dark:bg-white/[0.07] border border-emerald-950/[0.08] dark:border-white/[0.08] grid place-items-center text-emerald-950/55 dark:text-zinc-300 group-hover:bg-[#1b6546] group-hover:text-white group-hover:border-[#1b6546] transition-all shrink-0"
        >
          <svg
            className="w-3 h-3 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M7 17L17 7M7 7h10v10" />
          </svg>
        </span>
      </div>
      <div className="text-[26px] leading-none font-bold tracking-tight text-gray-900 dark:text-gray-100 tabular-nums my-0.5">
        {value}
      </div>
      <div className="text-[11px] text-emerald-950/55 dark:text-zinc-400">{caption}</div>
    </button>
  );

  if (user.role === 'EMPLOYEE') {
    const ab = balance(user.id, 'Annual Leave');
    const myPend = db.leaves.filter((l) => l.userId === user.id && l.status === 'Pending').length;
    const nx = db.leaves
      .filter((l) => l.userId === user.id && l.status === 'Approved' && l.end >= todayISO())
      .sort((a, b) => a.start.localeCompare(b.start))[0];
    return (
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-5">
        {card('Annual Leave Left', `${ab.remaining}d`, `${ab.used} used · ${ab.pend} pending`, 'mint', 'apply')}
        {card('Pending Requests', myPend, 'Your active applications', 'warm', 'myapps')}
        {card(
          'Next Approved',
          nx ? new Date(nx.start + 'T00:00').toLocaleDateString('en-GB', { day: '2-digit', month: 'short' }) : '—',
          nx ? `${workingDays(nx.start, nx.end, user.dept)} working day(s)` : 'No upcoming leave',
          'sage',
          'calendar',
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
        {card('Awaiting Approval', awaitMe, 'Direct reports queue', 'warm', 'approvals')}
        {card('Team Off Today', teamOn, 'Approved absences today', 'mint', 'calendar')}
        {card('Team Pending', teamPend, 'Open team requests', 'sage', 'team')}
      </section>
    );
  }

  if (user.role === 'MANAGER' && !user.isGM) {
    const deptLeaves = db.leaves.filter((l) => userById(l.userId)?.dept === user.dept);
    const deptUsed = deptLeaves
      .filter((l) => l.status === 'Approved' && (l.start || '').startsWith(curYear))
      .reduce((a, l) => a + workingDays(l.start, l.end, user.dept), 0);
    const deptOn = on.filter((l) => userById(l.userId)?.dept === user.dept).length;
    const awaitMe = db.leaves.filter((l) => l.status === 'Pending' && canDecide(l, user)).length;
    return (
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-5">
        {card('Awaiting Approval', awaitMe, `${user.dept} department`, 'warm', 'approvals')}
        {card('Dept Off Today', deptOn, `${user.dept} active absences`, 'mint', 'calendar')}
        {card('Dept Days Used', `${deptUsed}d`, `${curYear} approved days in ${user.dept}`, 'sage', 'team')}
      </section>
    );
  }

  if (user.role === 'HR_OFFICER') {
    const toFile = db.leaves.filter((l) => l.status === 'Approved').length;
    const pendOrg = db.leaves.filter((l) => l.status === 'Pending').length;
    return (
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-5">
        {card('Approved to File', toFile, 'Ready for record filing', 'mint', 'allapps')}
        {card('Pending Org-wide', pendOrg, 'Awaiting manager/HR decision', 'warm', 'allapps')}
        {card('On Leave Today', total, `${Math.max(0, activeCount - total)} staff available today`, 'sage', 'calendar')}
      </section>
    );
  }

  // HR Manager / GM: 3 clean clickable KPI cards with arrow affordance
  const orgPending = db.leaves.filter((l) => l.status === 'Pending');
  const myQueue = orgPending.filter((l) => canDecide(l, user));
  const stale = myQueue.filter(
    (l) => (Date.now() - new Date(l.submit + 'T00:00').getTime()) / 86400000 > 3,
  ).length;

  return (
    <section className="grid grid-cols-1 sm:grid-cols-3 gap-5">
      {card('Pending Approvals', myQueue.length, `Awaiting your stage (${orgPending.length} org-wide)`, 'mint', 'approvals')}
      {card('On Leave Today', total, `${Math.max(0, activeCount - total)} staff available today`, 'sage', 'calendar')}
      {card('Overdue (> 3d)', stale, 'In your queue > 3 days', 'warm', 'approvals')}
    </section>
  );
}
