import type { User } from '../types';
import { period, todayISO } from '../lib/core';
import { useDb, userById, visibleLeavesFor } from '../lib/db';
import { Avatar } from '../components/Avatar';
import { MonthCal, useCalState } from '../components/Cal';
import { useHighlight } from '../components/highlight';
import { Badge, Card, PageHeader } from '../components/ui';
import { useUI } from '../state/ui';

export function CalendarPage({ user }: { user: User }) {
  const db = useDb();
  const { setModal } = useUI();
  const cal = useCalState();
  useHighlight('calendar');

  const isEmp = user.role === 'EMPLOYEE';
  const rows = visibleLeavesFor(user)
    .filter((l) => l.status === 'Approved')
    .sort((a, b) => a.start.localeCompare(b.start));

  const warns: string[] = [];
  if (!isEmp) {
    for (let i = 0; i < rows.length; i++) {
      for (let j = i + 1; j < rows.length; j++) {
        const a = rows[i];
        const b = rows[j];
        const ua = userById(a.userId);
        const ub = userById(b.userId);
        if (ua && ub && ua.dept === ub.dept && !(a.end < b.start || b.end < a.start)) {
          warns.push(`${ua.name} and ${ub.name} (${ua.dept}) overlap ${period(a)} / ${period(b)}`);
        }
      }
    }
  }

  const upcomingHolidays = db.holidays
    .filter((h) => h.date >= todayISO())
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(0, 6);

  return (
    <section id="view-calendar">
      <PageHeader
        title="Schedule & Coverage"
        subtitle={
          isEmp
            ? 'Your approved leave dates and JB Farms public holidays'
            : 'Approved absences in your scope, public holidays, and overlap detection'
        }
      />
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <Card className="lg:col-span-6">
          <MonthCal cal={cal} idp="cal2" detailId user={user} />
        </Card>
        <Card className="lg:col-span-6 flex flex-col gap-4">
          <h2 className="text-[13px] font-semibold text-gray-900 dark:text-gray-100 m-0">
            {isEmp ? 'My Approved Leave' : 'Approved Leave Schedule'}
          </h2>

          {!isEmp ? (
            warns.length ? (
              <div className="rounded-xl border border-amber-200 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-500/10 p-3.5 text-xs text-amber-900 dark:text-amber-200">
                <strong className="block mb-1">Department overlap warnings</strong>
                {warns.slice(0, 5).map((w, i) => <div key={i}>{w}</div>)}
              </div>
            ) : (
              <div className="rounded-xl bg-emerald-50/70 dark:bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-800 dark:text-emerald-300">
                No department overlaps in approved leave.
              </div>
            )
          ) : null}

          <div id="teamCalList" className="divide-y divide-emerald-950/[0.06] dark:divide-white/[0.06]">
            {rows.slice(0, 12).map((l) => {
              const u = userById(l.userId);
              return (
                <div
                  key={l.id}
                  data-detail={l.id}
                  onClick={() => setModal({ name: 'detail', id: l.id })}
                  className="py-2.5 flex items-center gap-3 cursor-pointer hover:bg-[#f4f8f5] dark:hover:bg-white/[0.03] rounded-lg px-1.5 -mx-1.5 transition-colors"
                >
                  <Avatar name={u?.name || '?'} photo={u?.photo} size={32} fontSize={11} />
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold text-gray-900 dark:text-gray-100 truncate">
                      {isEmp ? l.type : (u?.name || '')}
                    </div>
                    <div className="text-[11px] text-gray-500 dark:text-zinc-400">
                      {isEmp ? period(l) : `${u?.dept || ''} · ${l.type} · ${period(l)}`}
                    </div>
                  </div>
                </div>
              );
            })}
            {!rows.length ? (
              <p className="text-xs text-gray-500 py-3 m-0">
                {isEmp ? 'No approved personal leave scheduled yet.' : 'No approved leave in your scope.'}
              </p>
            ) : null}
          </div>

          {isEmp && upcomingHolidays.length ? (
            <div className="pt-3 border-t border-emerald-950/[0.06] dark:border-white/[0.07]">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-gray-400 mb-2">
                Upcoming Public Holidays
              </div>
              <div className="flex flex-col gap-1.5">
                {upcomingHolidays.map((h) => (
                  <div key={h.date} className="flex items-center justify-between text-xs py-1">
                    <span className="font-medium text-gray-800 dark:text-zinc-200">{h.name}</span>
                    <Badge tone="green">
                      {new Date(h.date + 'T00:00').toLocaleDateString('en-GB', { day: '2-digit', month: 'short' })}
                    </Badge>
                  </div>
                ))}
              </div>
            </div>
          ) : null}
        </Card>
      </div>
    </section>
  );
}
