import { period } from '../lib/core';
import { useDb, userById } from '../lib/db';
import { Avatar } from '../components/Avatar';
import { MonthCal, useCalState } from '../components/Cal';
import { useHighlight } from '../components/highlight';
import { Card, PageHeader } from '../components/ui';

export function CalendarPage() {
  const db = useDb();
  const cal = useCalState();
  useHighlight('calendar');
  const rows = db.leaves.filter((l) => l.status === 'Approved').sort((a, b) => a.start.localeCompare(b.start));
  const warns: string[] = [];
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

  return (
    <section id="view-calendar">
      <PageHeader title="Schedule & Coverage" subtitle="Approved absences, public holidays, and overlap detection" />
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <Card className="lg:col-span-6">
          <MonthCal cal={cal} idp="cal2" detailId />
        </Card>
        <Card className="lg:col-span-6 flex flex-col gap-4">
          <h2 className="text-sm font-semibold text-gray-900 dark:text-gray-100 m-0">Approved leave schedule</h2>
          {warns.length ? (
            <div className="rounded-xl border border-amber-200 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-500/10 p-3.5 text-xs text-amber-900 dark:text-amber-200">
              <strong className="block mb-1">Department overlap warnings</strong>
              {warns.slice(0, 5).map((w, i) => <div key={i}>{w}</div>)}
            </div>
          ) : (
            <div className="rounded-xl bg-emerald-50/70 dark:bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-800 dark:text-emerald-300">
              No department overlaps in approved leave.
            </div>
          )}
          <div id="teamCalList" className="divide-y divide-gray-100 dark:divide-zinc-800">
            {rows.slice(0, 12).map((l) => {
              const u = userById(l.userId);
              return (
                <div className="py-2.5 flex items-center gap-3" key={l.id}>
                  <Avatar name={u?.name || '?'} photo={u?.photo} size={34} fontSize={11} />
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold text-gray-900 dark:text-gray-100 truncate">{u?.name || ''}</div>
                    <div className="text-[11px] text-gray-500 dark:text-zinc-400">{u?.dept || ''} · {l.type} · {period(l)}</div>
                  </div>
                </div>
              );
            })}
            {!rows.length ? <p className="text-xs text-gray-500 py-4 m-0">No approved leave.</p> : null}
          </div>
        </Card>
      </div>
    </section>
  );
}
