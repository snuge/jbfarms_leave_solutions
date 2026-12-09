import type { User } from '../types';
import { period, statusLabel, stepLabel, todayISO } from '../lib/core';
import { balance, canDecide, onLeaveToday, useDb, userById, workingDays } from '../lib/db';
import { eligibleTypeKeys } from '../lib/policy';
import { typeKeyForName } from '../lib/config';
import { useHighlight } from '../components/highlight';
import { Kpis } from '../components/Kpis';
import { MonthCal, useCalState } from '../components/Cal';
import { Avatar } from '../components/Avatar';
import { Badge, Button, Card, StatusPill } from '../components/ui';
import { useUI } from '../state/ui';

export function Dashboard({ user }: { user: User }) {
  const db = useDb();
  const { setModal, showView } = useUI();
  const cal = useCalState();
  useHighlight('dashboard');

  const isEmp = user.role === 'EMPLOYEE';
  const isOfficer = user.role === 'HR_OFFICER';
  const today = todayISO();

  const onToday = onLeaveToday();
  const activeCount = db.users.filter((u) => u.active).length;

  const upcomingApproved = db.leaves
    .filter((l) => l.status === 'Approved' && l.start > today)
    .sort((a, b) => a.start.localeCompare(b.start))
    .slice(0, 5);

  const allPendingForMe = db.leaves
    .filter((l) => l.status === 'Pending' && canDecide(l, user))
    .sort((a, b) => a.submit.localeCompare(b.submit));
  const pendingForMe = allPendingForMe.slice(0, 6);

  const typeColor = (name: string) => db.types.find((t) => t.name === name)?.color || '#046a38';

  // Shared right-hand panel for Approvers & HR Officers: Who's Off Today + Upcoming Approved
  const coveragePanel = (
    <Card className="xl:col-span-5 flex flex-col justify-between gap-5">
      <div>
        <div className="flex items-center justify-between gap-2 mb-3.5">
          <div>
            <h2 className="text-sm font-semibold text-gray-900 dark:text-gray-100 m-0">Who&apos;s Off Today</h2>
            <p className="text-xs text-gray-500 dark:text-zinc-400 mt-0.5 mb-0">
              {activeCount - onToday.length} of {activeCount} staff available
            </p>
          </div>
          <Badge tone={onToday.length ? 'green' : 'neutral'}>{onToday.length} away</Badge>
        </div>

        {onToday.length ? (
          <div className="divide-y divide-gray-100 dark:divide-zinc-800">
            {onToday.slice(0, 5).map((l) => {
              const u = userById(l.userId);
              if (!u) return null;
              return (
                <div
                  key={l.id}
                  onClick={() => setModal({ name: 'detail', id: l.id })}
                  className="py-2.5 flex items-center justify-between gap-3 cursor-pointer hover:bg-gray-50/80 dark:hover:bg-zinc-800/40 -mx-2 px-2 rounded-lg transition-colors"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Avatar name={u.name} photo={u.photo} size={32} fontSize={11} />
                    <div className="min-w-0">
                      <div className="text-[13px] font-medium text-gray-900 dark:text-gray-100 truncate">{u.name}</div>
                      <div className="text-[11px] text-gray-500 dark:text-zinc-400 truncate">
                        {u.dept} · {l.type}
                      </div>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-[11px] font-medium text-gray-700 dark:text-zinc-300 tabular-nums">{period(l)}</div>
                    <div className="text-[10.5px] text-gray-400">
                      {workingDays(l.start, l.end, u.dept)}d
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="py-5 px-3 rounded-xl bg-gray-50 dark:bg-zinc-800/50 text-center text-xs text-gray-500 dark:text-zinc-400">
            Full team attendance today. No staff on approved leave.
          </div>
        )}
      </div>

      <div className="pt-4 border-t border-gray-100 dark:border-zinc-800">
        <div className="flex items-center justify-between gap-2 mb-3">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-gray-400 dark:text-zinc-500 m-0">
            Upcoming Approved
          </h3>
          <Button variant="link" size="sm" onClick={() => showView('calendar')}>Open Calendar →</Button>
        </div>

        {upcomingApproved.length ? (
          <div className="flex flex-col gap-2">
            {upcomingApproved.map((l) => {
              const u = userById(l.userId);
              if (!u) return null;
              return (
                <div
                  key={l.id}
                  onClick={() => setModal({ name: 'detail', id: l.id })}
                  className="flex items-center justify-between gap-3 py-1.5 px-2 -mx-2 rounded-lg cursor-pointer hover:bg-gray-50 dark:hover:bg-zinc-800/50 transition-colors"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="w-2 h-2 rounded-full shrink-0" style={{ background: typeColor(l.type) }} />
                    <span className="text-xs font-medium text-gray-800 dark:text-zinc-200 truncate">{u.name}</span>
                    <span className="text-[11px] text-gray-400 truncate hidden sm:inline">· {u.dept}</span>
                  </div>
                  <span className="text-[11px] text-gray-500 dark:text-zinc-400 tabular-nums shrink-0">{period(l)}</span>
                </div>
              );
            })}
          </div>
        ) : (
          <p className="text-xs text-gray-400 m-0">No upcoming approved leaves scheduled.</p>
        )}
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
                <div className="flex items-center gap-2">
                  <Button variant="link" size="sm" onClick={() => showView('myapps')}>View all →</Button>
                </div>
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

  // HR Officer Dashboard: KPIs + Approved Leaves Ready to File (Left) + Who's Off & Upcoming (Right)
  if (isOfficer) {
    const readyToFile = db.leaves
      .filter((l) => l.status === 'Approved')
      .slice()
      .reverse()
      .slice(0, 6);

    return (
      <section id="view-dashboard" className="flex flex-col gap-5">
        <div id="dashKpis"><Kpis user={user} /></div>

        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
          <Card className="xl:col-span-7 flex flex-col">
            <div className="flex items-center justify-between gap-3 mb-4">
              <div>
                <h2 className="text-sm font-semibold text-gray-900 dark:text-gray-100 m-0">Approved Leaves Ready to File</h2>
                <p className="text-xs text-gray-500 dark:text-zinc-400 mt-0.5 mb-0">Generate official leave letters and verify supporting documents</p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <Button variant="ghost" size="sm" onClick={() => setModal({ name: 'emp', id: null })}>+ Add Staff</Button>
                <Button variant="link" size="sm" onClick={() => showView('allapps')}>All records →</Button>
              </div>
            </div>

            {readyToFile.length ? (
              <div className="divide-y divide-gray-100 dark:divide-zinc-800">
                {readyToFile.map((l) => {
                  const u = userById(l.userId);
                  if (!u) return null;
                  return (
                    <div key={l.id} className="py-3 flex items-center justify-between gap-4">
                      <div className="flex items-center gap-3 min-w-0">
                        <Avatar name={u.name} photo={u.photo} size={32} fontSize={11} />
                        <div className="min-w-0">
                          <div className="text-[13px] font-semibold text-gray-900 dark:text-gray-100 truncate">
                            {u.name} <span className="font-normal text-gray-400">· {u.dept}</span>
                          </div>
                          <div className="text-xs text-gray-500 dark:text-zinc-400 truncate">
                            {l.type} · {period(l)} · {workingDays(l.start, l.end, u.dept)}d
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <Button variant="ghost" size="sm" onClick={() => setModal({ name: 'detail', id: l.id })}>View</Button>
                        <Button variant="primary" size="sm" onClick={() => setModal({ name: 'letter', id: l.id })}>Leave Letter</Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="py-10 text-center text-xs text-gray-500">No approved leave records to file yet.</div>
            )}
          </Card>

          {coveragePanel}
        </div>
      </section>
    );
  }

  // HR Manager / GM / Manager / Supervisor Dashboard:
  // Lean 2-tier layout: 4 KPIs + Hero Action Row (Pending Decisions 7 cols | Who's Off & Upcoming 5 cols)
  return (
    <section id="view-dashboard" className="flex flex-col gap-5">
      <div id="dashKpis"><Kpis user={user} /></div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
        <Card className="xl:col-span-7 flex flex-col">
          <div className="flex items-center justify-between gap-3 mb-4">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-semibold text-gray-900 dark:text-gray-100 m-0">Pending Decisions</h2>
                {allPendingForMe.length > 0 ? <Badge tone="amber">{allPendingForMe.length} awaiting you</Badge> : null}
              </div>
              <p className="text-xs text-gray-500 dark:text-zinc-400 mt-0.5 mb-0">
                Review and act on leave requests in your approval queue
              </p>
            </div>
            <Button variant="link" size="sm" onClick={() => showView('approvals')}>
              View all ({allPendingForMe.length}) →
            </Button>
          </div>

          {pendingForMe.length ? (
            <div className="divide-y divide-gray-100 dark:divide-zinc-800">
              {pendingForMe.map((l) => {
                const u = userById(l.userId);
                if (!u) return null;
                const step = l.chain[Math.min(l.stage, l.chain.length - 1)];
                const days = workingDays(l.start, l.end, u.dept);
                const ageDays = Math.floor((Date.now() - new Date(l.submit + 'T00:00').getTime()) / 86400000);
                const overdue = ageDays > 3;
                return (
                  <div key={l.id} className="py-3.5 flex items-center justify-between gap-4">
                    <div className="flex items-start gap-3 min-w-0">
                      <Avatar name={u.name} photo={u.photo} size={32} fontSize={11} />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-[13px] font-semibold text-gray-900 dark:text-gray-100">{u.name}</span>
                          <span className="text-[11px] text-gray-400">{u.dept}</span>
                          {overdue ? <Badge tone="red">Overdue · {ageDays}d</Badge> : null}
                        </div>
                        <div className="flex items-center gap-2 text-xs text-gray-600 dark:text-zinc-300 mt-0.5 flex-wrap">
                          <span className="inline-flex items-center gap-1.5 font-medium">
                            <i className="w-1.5 h-1.5 rounded-full" style={{ background: typeColor(l.type) }} />
                            {l.type}
                          </span>
                          <span className="text-gray-300 dark:text-zinc-700">·</span>
                          <span className="tabular-nums">{period(l)} ({days}d)</span>
                          <span className="text-gray-300 dark:text-zinc-700">·</span>
                          <span className="text-gray-500 dark:text-zinc-400">Stage: {step ? stepLabel(step) : 'Pending'}</span>
                          {l.doc ? <Badge tone="neutral">📎 Doc</Badge> : null}
                        </div>
                        {l.reason ? (
                          <div className="text-[11.5px] text-gray-400 dark:text-zinc-500 truncate mt-0.5 max-w-md">
                            {l.reason}
                          </div>
                        ) : null}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <Button variant="ghost" size="sm" onClick={() => setModal({ name: 'detail', id: l.id })}>
                        View
                      </Button>
                      <Button
                        variant="approve"
                        size="sm"
                        onClick={() => setModal({ name: 'decide', id: l.id, action: 'Approved', override: false })}
                      >
                        Approve
                      </Button>
                      <button
                        title="Reject"
                        onClick={() => setModal({ name: 'decide', id: l.id, action: 'Rejected', override: false })}
                        className="w-7 h-7 rounded-lg grid place-items-center text-gray-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-500/15 text-xs transition-colors"
                      >
                        ✕
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="py-12 text-center">
              <div className="text-sm font-medium text-gray-900 dark:text-gray-100">All caught up</div>
              <p className="text-xs text-gray-500 dark:text-zinc-400 mt-1 mb-0">No pending leave requests require your decision right now.</p>
            </div>
          )}
        </Card>

        {coveragePanel}
      </div>
    </section>
  );
}
