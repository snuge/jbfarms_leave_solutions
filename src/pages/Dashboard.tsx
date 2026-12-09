import type { User } from '../types';
import { iso, period, statusLabel, stepLabel, todayISO } from '../lib/core';
import { balance, canDecide, deptSchedule, isHoliday, onLeaveToday, useDb, userById, workingDays } from '../lib/db';
import { eligibleTypeKeys } from '../lib/policy';
import { typeKeyForName } from '../lib/config';
import { useHighlight } from '../components/highlight';
import { Kpis } from '../components/Kpis';
import { MonthCal, useCalState } from '../components/Cal';
import { Avatar } from '../components/Avatar';
import { Badge, Button, Card, StatusPill } from '../components/ui';
import { useUI } from '../state/ui';

/** Compute next working day after a leave's end date (respecting Security Mon–Sat and public holidays). */
function nextReturnDate(endISO: string, dept?: string): string {
  const isSixDay = deptSchedule(dept) === 'mon-sat';
  const d = new Date(endISO + 'T00:00');
  for (let i = 0; i < 14; i++) {
    d.setDate(d.getDate() + 1);
    const wd = d.getDay();
    const s = iso(d);
    const off = isSixDay ? wd === 0 : wd === 0 || wd === 6;
    if (!off && !isHoliday(s)) {
      return d.toLocaleDateString('en-GB', { weekday: 'short', day: '2-digit', month: 'short' });
    }
  }
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' });
}

export function Dashboard({ user }: { user: User }) {
  const db = useDb();
  const { setModal, showView } = useUI();
  const cal = useCalState();
  useHighlight('dashboard');

  const isEmp = user.role === 'EMPLOYEE';
  const isOfficer = user.role === 'HR_OFFICER';
  const today = todayISO();

  const onToday = onLeaveToday();
  const activeUsers = db.users.filter((u) => u.active);
  const typeColor = (name: string) => db.types.find((t) => t.name === name)?.color || '#046a38';

  const allPendingForMe = db.leaves
    .filter((l) => l.status === 'Pending' && canDecide(l, user))
    .sort((a, b) => a.submit.localeCompare(b.submit));
  const pendingPeek = allPendingForMe.slice(0, 4);

  // NEW #1: Department Coverage & Overlap Risk (scans active Approved + Pending leaves)
  const activeLeaves = db.leaves.filter((l) => (l.status === 'Approved' || l.status === 'Pending') && l.end >= today);
  const deptStats = db.departments
    .map((dept) => {
      const staff = activeUsers.filter((u) => u.dept === dept);
      const total = staff.length;
      const offNow = onToday.filter((l) => userById(l.userId)?.dept === dept).length;
      const deptLeaves = activeLeaves.filter((l) => userById(l.userId)?.dept === dept);
      let overlaps = 0;
      for (let i = 0; i < deptLeaves.length; i++) {
        for (let j = i + 1; j < deptLeaves.length; j++) {
          if (deptLeaves[i].userId === deptLeaves[j].userId) continue;
          if (!(deptLeaves[i].end < deptLeaves[j].start || deptLeaves[j].end < deptLeaves[i].start)) overlaps++;
        }
      }
      return { dept, total, onDuty: Math.max(0, total - offNow), offNow, pending: deptLeaves.filter((l) => l.status === 'Pending').length, overlaps };
    })
    .filter((d) => d.offNow > 0 || d.pending > 0 || d.overlaps > 0)
    .sort((a, b) => b.overlaps - a.overlaps || b.offNow - a.offNow || b.pending - a.pending)
    .slice(0, 5);

  // NEW #2: Queue Bottleneck by approval stage (where pending requests are currently sitting)
  const allPending = db.leaves.filter((l) => l.status === 'Pending');
  const stageCounts = { SUPERVISOR: 0, MANAGER: 0, HR_MANAGER: 0 };
  allPending.forEach((l) => {
    const st = l.chain[Math.min(l.stage, l.chain.length - 1)];
    if (st === 'SUPERVISOR' || st === 'MANAGER' || st === 'HR_MANAGER') stageCounts[st]++;
  });

  // NEW #3: Missing Supporting Documents compliance check
  const missingDocs = db.leaves.filter((l) => {
    if (l.status !== 'Pending' && l.status !== 'Approved') return false;
    const t = db.types.find((x) => x.name === l.type);
    return !!t?.docRequired && !l.doc;
  });

  // NEW #4: Next Public Holidays countdown
  const upcomingHolidays = db.holidays
    .filter((h) => h.date >= today)
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(0, 2)
    .map((h) => {
      const diff = Math.max(0, Math.round((new Date(h.date + 'T00:00').getTime() - new Date(today + 'T00:00').getTime()) / 86400000));
      const label = new Date(h.date + 'T00:00').toLocaleDateString('en-GB', { day: '2-digit', month: 'short' });
      return { ...h, diff, label };
    });

  // Shared 1/3-width cards for Approvers & HR Officers
  const whosOffCard = (
    <Card className="flex flex-col justify-between gap-4">
      <div>
        <div className="flex items-center justify-between gap-2 mb-3.5">
          <div>
            <h2 className="text-sm font-semibold text-gray-900 dark:text-gray-100 m-0">Who&apos;s Off Today</h2>
            <p className="text-xs text-gray-500 dark:text-zinc-400 mt-0.5 mb-0">
              {activeUsers.length - onToday.length} of {activeUsers.length} on duty
            </p>
          </div>
          <Badge tone={onToday.length ? 'green' : 'neutral'}>{onToday.length} away</Badge>
        </div>

        {onToday.length ? (
          <div className="divide-y divide-gray-100 dark:divide-zinc-800">
            {onToday.slice(0, 4).map((l) => {
              const u = userById(l.userId);
              if (!u) return null;
              return (
                <div
                  key={l.id}
                  onClick={() => setModal({ name: 'detail', id: l.id })}
                  className="py-2.5 flex items-center justify-between gap-2.5 cursor-pointer hover:bg-gray-50/80 dark:hover:bg-zinc-800/40 -mx-2 px-2 rounded-lg transition-colors"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Avatar name={u.name} photo={u.photo} size={30} fontSize={10.5} />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-gray-900 dark:text-gray-100 truncate">{u.name}</div>
                      <div className="text-[11px] text-gray-500 dark:text-zinc-400 truncate">{u.dept} · {l.type}</div>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                      Back {nextReturnDate(l.end, u.dept)}
                    </div>
                    <div className="text-[10.5px] text-gray-400 tabular-nums">{period(l)}</div>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="py-5 px-3 rounded-xl bg-gray-50 dark:bg-zinc-800/50 text-center text-xs text-gray-500 dark:text-zinc-400">
            Full attendance today. No staff on approved leave.
          </div>
        )}
      </div>

      <div className="pt-3 border-t border-gray-100 dark:border-zinc-800 flex items-center justify-between">
        <span className="text-[11px] text-gray-400">Return dates exclude weekends &amp; holidays</span>
        <Button variant="link" size="sm" onClick={() => showView('calendar')}>Calendar →</Button>
      </div>
    </Card>
  );

  const deptCoverageCard = (
    <Card className="flex flex-col justify-between gap-4">
      <div>
        <div className="flex items-center justify-between gap-2 mb-3.5">
          <div>
            <h2 className="text-sm font-semibold text-gray-900 dark:text-gray-100 m-0">Department Coverage</h2>
            <p className="text-xs text-gray-500 dark:text-zinc-400 mt-0.5 mb-0">Live duty ratio &amp; concurrent date risk</p>
          </div>
          <Button variant="link" size="sm" onClick={() => showView('departments')}>All depts →</Button>
        </div>

        {deptStats.length ? (
          <div className="flex flex-col gap-3">
            {deptStats.map((d) => {
              const pct = d.total ? Math.round((d.onDuty / d.total) * 100) : 100;
              return (
                <div key={d.dept} className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-semibold text-gray-900 dark:text-gray-100 truncate">{d.dept}</span>
                      {d.overlaps > 0 ? (
                        <Badge tone="amber">{d.overlaps} overlap{d.overlaps === 1 ? '' : 's'}</Badge>
                      ) : d.offNow > 0 ? (
                        <Badge tone="neutral">{d.offNow} off</Badge>
                      ) : (
                        <Badge tone="neutral">{d.pending} pending</Badge>
                      )}
                    </div>
                    <span className="text-[11px] font-medium text-gray-500 dark:text-zinc-400 tabular-nums shrink-0">
                      {d.onDuty}/{d.total} on duty
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-gray-100 dark:bg-zinc-800 overflow-hidden">
                    <div
                      className={`h-full rounded-full ${d.overlaps > 0 ? 'bg-amber-500' : 'bg-[#046a38] dark:bg-emerald-500'}`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="py-5 px-3 rounded-xl bg-gray-50 dark:bg-zinc-800/50 text-center text-xs text-gray-500 dark:text-zinc-400">
            All departments are at 100% coverage with no pending overlaps.
          </div>
        )}
      </div>

      <div className="pt-3 border-t border-gray-100 dark:border-zinc-800 text-[11px] text-gray-400">
        Flags departments with 2+ overlapping pending or approved leaves
      </div>
    </Card>
  );

  const opsWatchCard = (
    <Card className="flex flex-col justify-between gap-4">
      <div className="flex flex-col gap-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-gray-900 dark:text-gray-100 m-0">Operations Watch</h2>
            <p className="text-xs text-gray-500 dark:text-zinc-400 mt-0.5 mb-0">Queue bottlenecks, compliance &amp; holidays</p>
          </div>
        </div>

        {/* Queue Bottleneck by stage */}
        <div>
          <div className="text-[11px] font-semibold uppercase tracking-wider text-gray-400 mb-2">Queue by Stage</div>
          <div className="grid grid-cols-3 gap-2">
            {[
              { label: 'Supervisor', count: stageCounts.SUPERVISOR },
              { label: 'Manager', count: stageCounts.MANAGER },
              { label: 'HR Mgr', count: stageCounts.HR_MANAGER },
            ].map((st) => (
              <div key={st.label} className="rounded-xl bg-gray-50 dark:bg-zinc-900 border border-gray-100 dark:border-zinc-800 px-2.5 py-2">
                <div className="text-[10.5px] text-gray-500 dark:text-zinc-400 truncate">{st.label}</div>
                <div className="text-base font-semibold text-gray-900 dark:text-gray-100 tabular-nums mt-0.5">{st.count}</div>
              </div>
            ))}
          </div>
        </div>

        {/* Document Compliance */}
        <div className="flex items-center justify-between gap-2 rounded-xl border border-gray-100 dark:border-zinc-800 bg-gray-50/70 dark:bg-zinc-900/70 px-3 py-2.5">
          <div className="min-w-0">
            <div className="text-xs font-semibold text-gray-900 dark:text-gray-100">Supporting Documents</div>
            <div className="text-[11px] text-gray-500 dark:text-zinc-400">
              {missingDocs.length
                ? `${missingDocs.length} request${missingDocs.length === 1 ? '' : 's'} missing required file`
                : 'All doc-required requests complete'}
            </div>
          </div>
          {missingDocs.length ? (
            <Button variant="ghost" size="sm" onClick={() => setModal({ name: 'detail', id: missingDocs[0].id })}>
              Inspect
            </Button>
          ) : (
            <Badge tone="green">OK</Badge>
          )}
        </div>

        {/* Upcoming Public Holidays */}
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-gray-400">Next Holidays</span>
            <Button variant="link" size="sm" onClick={() => showView('holidays')}>Holidays →</Button>
          </div>
          {upcomingHolidays.length ? (
            <div className="flex flex-col gap-1.5">
              {upcomingHolidays.map((h) => (
                <div key={h.date} className="flex items-center justify-between text-xs py-1">
                  <span className="font-medium text-gray-800 dark:text-zinc-200 truncate">{h.name}</span>
                  <span className="text-[11px] text-gray-500 dark:text-zinc-400 tabular-nums shrink-0">
                    {h.label} · <strong className="text-[#046a38] dark:text-emerald-400">{h.diff === 0 ? 'Today' : `in ${h.diff}d`}</strong>
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-gray-400 m-0">No remaining public holidays this year.</p>
          )}
        </div>
      </div>
    </Card>
  );

  // Employee Dashboard: KPIs + My Applications & Eligible Balances (Left) + Team Calendar (Right)
  if (isEmp) {
    const eligKeys = eligibleTypeKeys(user);
    const applyTypes = db.types.filter((t) => t.active && eligKeys.includes(typeKeyForName(t.name) as never));
    const myApps = db.leaves.filter((l) => l.userId === user.id).slice(-5).reverse();

    return (
      <section id="view-dashboard" className="flex flex-col gap-5">
        <div id="dashKpis"><Kpis user={user} /></div>

        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          <div className="xl:col-span-7 flex flex-col gap-5">
            <Card>
              <div className="flex items-center justify-between gap-2 mb-4">
                <div>
                  <h2 className="text-sm font-semibold text-gray-900 dark:text-gray-100 m-0">My Applications</h2>
                  <p className="text-xs text-gray-500 dark:text-zinc-400 mt-0.5 mb-0">Track approval progress and download approved letters</p>
                </div>
                <Button variant="link" size="sm" onClick={() => showView('myapps')}>View all →</Button>
              </div>

              {myApps.length ? (
                <div className="divide-y divide-gray-100 dark:divide-zinc-800">
                  {myApps.map((l) => (
                    <div key={l.id} className="py-3 flex items-center justify-between gap-4">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="w-2 h-2 rounded-full shrink-0" style={{ background: typeColor(l.type) }} />
                          <span className="text-[13px] font-semibold text-gray-900 dark:text-gray-100 truncate">{l.type}</span>
                          <span className="text-xs text-gray-400">· {workingDays(l.start, l.end, user.dept)}d</span>
                        </div>
                        <div className="text-xs text-gray-500 dark:text-zinc-400 mt-0.5 pl-4">
                          {period(l)}
                          {l.status === 'Pending' && l.chain[l.stage] ? ` · Awaiting ${stepLabel(l.chain[l.stage])}` : ''}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <StatusPill status={l.status} label={statusLabel(l.status)} />
                        <Button variant="ghost" size="sm" onClick={() => setModal({ name: 'progress', id: l.id })}>Track</Button>
                        {l.status === 'Approved' ? (
                          <Button variant="link" size="sm" onClick={() => setModal({ name: 'letter', id: l.id })}>Letter</Button>
                        ) : null}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="py-8 text-center">
                  <p className="text-xs text-gray-500 dark:text-zinc-400 mb-3">You haven&apos;t submitted any leave applications yet.</p>
                  <Button variant="primary" size="sm" onClick={() => setModal({ name: 'newLeave' })}>+ Apply for Leave</Button>
                </div>
              )}
            </Card>

            <Card>
              <div className="flex items-center justify-between gap-2 mb-3.5">
                <h2 className="text-sm font-semibold text-gray-900 dark:text-gray-100 m-0">My Leave Entitlements ({new Date().getFullYear()})</h2>
                <span className="text-xs text-gray-400">Click any type to apply</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3" id="typeRows">
                {applyTypes.map((t) => {
                  const b = balance(user.id, t.name);
                  const pct = b.ent ? Math.min(100, Math.round((b.remaining / b.ent) * 100)) : 0;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      data-apply-type={t.name}
                      onClick={() => setModal({ name: 'newLeave', type: t.name })}
                      className="p-3.5 rounded-xl border border-gray-200 dark:border-zinc-800 hover:border-[#046a38]/50 hover:bg-gray-50/70 dark:hover:bg-zinc-800/40 text-left transition-all"
                    >
                      <div className="flex items-center justify-between gap-2 mb-2">
                        <span className="inline-flex items-center gap-2 text-xs font-semibold text-gray-800 dark:text-zinc-200 truncate">
                          <i className="w-2 h-2 rounded-full shrink-0" style={{ background: t.color }} />
                          <span className="truncate">{t.name}</span>
                        </span>
                        <span className="text-xs font-semibold text-gray-900 dark:text-gray-100 tabular-nums shrink-0">
                          {b.remaining}/{b.ent}d
                        </span>
                      </div>
                      <div className="h-1.5 rounded-full bg-gray-100 dark:bg-zinc-800 overflow-hidden">
                        <div className="h-full rounded-full" style={{ width: `${pct}%`, background: t.color }} />
                      </div>
                      <div className="text-[11px] text-gray-400 mt-1.5">
                        {b.used} used · {b.pend} pending
                      </div>
                    </button>
                  );
                })}
              </div>
            </Card>
          </div>

          <Card className="xl:col-span-5">
            <MonthCal cal={cal} idp="dashCal" detailId={true} />
          </Card>
        </div>
      </section>
    );
  }

  // HR Officer Dashboard: KPIs + Full-width Approved Ready to File (4-card peek) + 3-col operational row
  if (isOfficer) {
    const readyToFile = db.leaves
      .filter((l) => l.status === 'Approved')
      .slice()
      .reverse()
      .slice(0, 4);

    return (
      <section id="view-dashboard" className="flex flex-col gap-5">
        <div id="dashKpis"><Kpis user={user} /></div>

        <Card>
          <div className="flex items-center justify-between gap-3 mb-4">
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-semibold text-gray-900 dark:text-gray-100 m-0">Approved Leaves Ready to File</h2>
              <Badge tone="green">{readyToFile.length} recent</Badge>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <Button variant="ghost" size="sm" onClick={() => setModal({ name: 'emp', id: null })}>+ Add Staff</Button>
              <Button variant="link" size="sm" onClick={() => showView('allapps')}>All records →</Button>
            </div>
          </div>

          {readyToFile.length ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
              {readyToFile.map((l) => {
                const u = userById(l.userId);
                if (!u) return null;
                return (
                  <div key={l.id} className="rounded-xl border border-gray-200/80 dark:border-zinc-800 bg-gray-50/50 dark:bg-zinc-900/50 p-3.5 flex flex-col justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Avatar name={u.name} photo={u.photo} size={32} fontSize={11} />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-gray-900 dark:text-gray-100 truncate">{u.name}</div>
                        <div className="text-[11px] text-gray-500 dark:text-zinc-400 truncate">{u.dept}</div>
                      </div>
                    </div>
                    <div className="text-xs text-gray-600 dark:text-zinc-300">
                      <div className="font-medium truncate">{l.type}</div>
                      <div className="text-[11px] text-gray-400 tabular-nums mt-0.5">{period(l)} · {workingDays(l.start, l.end, u.dept)}d</div>
                    </div>
                    <div className="flex items-center gap-1.5 pt-2 border-t border-gray-200/60 dark:border-zinc-800">
                      <Button variant="ghost" size="sm" className="flex-1" onClick={() => setModal({ name: 'detail', id: l.id })}>View</Button>
                      <Button variant="primary" size="sm" className="flex-1" onClick={() => setModal({ name: 'letter', id: l.id })}>Letter</Button>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="py-6 text-center text-xs text-gray-500">No approved leave records to file yet.</div>
          )}
        </Card>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-stretch">
          {whosOffCard}
          {deptCoverageCard}
          {opsWatchCard}
        </div>
      </section>
    );
  }

  // HR Manager / GM / Manager / Supervisor Dashboard:
  // Row 1: 4 Operational KPIs (Pending Approvals, On Leave Today, Overdue > 3d, Dept Overlaps)
  // Row 2: Full-width Horizontal Pending Decisions (quick peek of at most 4 items)
  // Row 3: 3 Equal 1/3 Cards (Who's Off Today + Return Dates | Department Coverage & Overlaps | Operations Watch)
  return (
    <section id="view-dashboard" className="flex flex-col gap-5">
      <div id="dashKpis"><Kpis user={user} /></div>

      {/* Full-width Horizontal Pending Decisions Quick Peek (max 4 items) */}
      <Card>
        <div className="flex items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-semibold text-gray-900 dark:text-gray-100 m-0">Pending Decisions</h2>
            {allPendingForMe.length > 0 ? <Badge tone="amber">{allPendingForMe.length} awaiting you</Badge> : null}
          </div>
          <Button variant="link" size="sm" onClick={() => showView('approvals')}>
            View all ({allPendingForMe.length}) →
          </Button>
        </div>

        {pendingPeek.length ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
            {pendingPeek.map((l) => {
              const u = userById(l.userId);
              if (!u) return null;
              const days = workingDays(l.start, l.end, u.dept);
              const ageDays = Math.floor((Date.now() - new Date(l.submit + 'T00:00').getTime()) / 86400000);
              const overdue = ageDays > 3;
              return (
                <div
                  key={l.id}
                  onClick={() => setModal({ name: 'detail', id: l.id })}
                  className="rounded-xl border border-gray-200/80 dark:border-zinc-800 bg-gray-50/50 dark:bg-zinc-900/50 hover:border-[#046a38]/40 p-3.5 flex flex-col justify-between gap-3 cursor-pointer transition-colors"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Avatar name={u.name} photo={u.photo} size={32} fontSize={11} />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-gray-900 dark:text-gray-100 truncate">{u.name}</div>
                        <div className="text-[11px] text-gray-500 dark:text-zinc-400 truncate">{u.dept}</div>
                      </div>
                    </div>
                    {overdue ? <Badge tone="red">{ageDays}d</Badge> : null}
                  </div>

                  <div className="text-xs">
                    <div className="flex items-center gap-1.5 font-medium text-gray-800 dark:text-zinc-200 truncate">
                      <i className="w-1.5 h-1.5 rounded-full shrink-0" style={{ background: typeColor(l.type) }} />
                      <span className="truncate">{l.type}</span>
                    </div>
                    <div className="text-[11px] text-gray-500 dark:text-zinc-400 tabular-nums mt-0.5">
                      {period(l)} · {days}d
                    </div>
                  </div>

                  <div
                    className="flex items-center gap-1.5 pt-2.5 border-t border-gray-200/60 dark:border-zinc-800"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <Button
                      variant="approve"
                      size="sm"
                      className="flex-1"
                      onClick={() => setModal({ name: 'decide', id: l.id, action: 'Approved', override: false })}
                    >
                      Approve
                    </Button>
                    <button
                      title="Reject"
                      onClick={() => setModal({ name: 'decide', id: l.id, action: 'Rejected', override: false })}
                      className="w-7 h-7 rounded-lg grid place-items-center text-gray-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-500/15 text-xs transition-colors shrink-0"
                    >
                      ✕
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="py-6 text-center text-xs text-gray-500 dark:text-zinc-400">
            All caught up — no pending leave requests require your decision.
          </div>
        )}
      </Card>

      {/* Row 3: 3 Equal 1/3-Width Operational Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-stretch">
        {whosOffCard}
        {deptCoverageCard}
        {opsWatchCard}
      </div>
    </section>
  );
}
