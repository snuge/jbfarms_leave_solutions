import { useState } from 'react';
import type { User } from '../types';
import { period, statusLabel, stepLabel } from '../lib/core';
import { balance, canDecide, onLeaveToday, useDb, userById } from '../lib/db';
import { useHighlight } from '../components/highlight';
import { Kpis } from '../components/Kpis';
import { WeekChart } from '../components/WeekChart';
import { eligibleTypeKeys } from '../lib/policy';
import { typeKeyForName } from '../lib/config';
import { Badge, Button, Card, StatusPill } from '../components/ui';
import { useUI } from '../state/ui';

export function Dashboard({ user }: { user: User }) {
  const db = useDb();
  const { setModal, showView } = useUI();
  const [week, setWeek] = useState('This Week');
  useHighlight('dashboard');

  const isEmp = user.role === 'EMPLOYEE';
  const isOfficer = user.role === 'HR_OFFICER';

  const eligKeys = eligibleTypeKeys(user);
  const applyTypes = db.types.filter((t) => t.active && eligKeys.includes(typeKeyForName(t.name) as never));
  const on = onLeaveToday();
  const activeCount = db.users.filter((u) => u.active).length;

  const allPendingForMe = db.leaves
    .filter((l) => l.status === 'Pending' && canDecide(l, user))
    .sort((a, b) => a.submit.localeCompare(b.submit));
  const pendingForMe = allPendingForMe.slice(0, 4);

  const totalReq = Math.max(1, db.leaves.length);
  const supPassed = db.leaves.filter((l) => l.status === 'Approved' || (l.status === 'Pending' && l.stage >= 1)).length;
  const mgrPassed = db.leaves.filter((l) => l.status === 'Approved' || (l.status === 'Pending' && l.stage >= 2)).length;
  const approvedAll = db.leaves.filter((l) => l.status === 'Approved').length;
  const approvalRate = Math.round((approvedAll / totalReq) * 100);

  const funnelStages = [
    { label: 'Submitted', count: db.leaves.length, pct: 100 },
    { label: 'Supervisor', count: supPassed, pct: Math.round((supPassed / totalReq) * 100) },
    { label: 'Manager', count: mgrPassed, pct: Math.round((mgrPassed / totalReq) * 100) },
    { label: 'Approved', count: approvedAll, pct: approvalRate },
  ];

  const myAnn = balance(user.id, 'Annual Leave');
  const gaugeMain = isEmp ? myAnn.remaining : Math.max(0, activeCount - on.length);
  const gaugeSub = isEmp ? 'Annual Days Left' : 'Staff Available';
  const gaugeRatio = isEmp
    ? (myAnn.ent ? myAnn.remaining / myAnn.ent : 0)
    : (activeCount ? (activeCount - on.length) / activeCount : 1);
  const gaugeFooterLabel = isEmp ? 'Annual Entitlement' : 'Total Headcount';
  const gaugeFooterVal = isEmp ? `${myAnn.ent}d` : String(activeCount);

  const balItems = applyTypes.map((t) => ({ type: t, bal: balance(user.id, t.name) }));
  const totalRem = balItems.reduce((a, x) => a + x.bal.remaining, 0);
  const totalUsed = balItems.reduce((a, x) => a + x.bal.used, 0);
  const totalPend = balItems.reduce((a, x) => a + x.bal.pend, 0);
  const totalEnt = Math.max(1, balItems.reduce((a, x) => a + x.bal.ent, 0));

  return (
    <section id="view-dashboard" className="flex flex-col gap-5">
      {/* Row 1: 4 Equal-Height KPI Cards */}
      <div id="dashKpis"><Kpis user={user} /></div>

      {/* Row 2: Dual-Curve Trend (7 cols) + Approval Pipeline (5 cols) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
        <Card className="xl:col-span-7">
          <WeekChart week={week} setWeek={setWeek} />
        </Card>
        <Card className="xl:col-span-5 flex flex-col justify-between">
          <div className="flex items-start justify-between gap-3 mb-4">
            <div>
              <h2 className="text-sm font-semibold text-gray-900 dark:text-gray-100 m-0">Approval Pipeline</h2>
              <p className="text-xs text-gray-500 dark:text-zinc-400 mt-0.5 mb-0">Submission to final approval</p>
            </div>
            <div className="text-right">
              <div className="text-[11px] text-gray-400">Approval rate</div>
              <div className="text-lg font-semibold text-gray-900 dark:text-gray-100 flex items-center justify-end gap-1.5 tabular-nums">
                {approvalRate}% <Badge tone="green">live</Badge>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-4 gap-3 items-end h-[186px] pt-2" aria-label="Approval funnel chart">
            {funnelStages.map((st, gi) => {
              const barHeights = [1, 0.94, 0.88, 0.82, 0.76];
              return (
                <div className="flex flex-col justify-end h-full gap-1.5" key={st.label}>
                  <span className="text-[11px] font-semibold text-gray-900 dark:text-gray-100 tabular-nums">{st.pct}%</span>
                  <div className="flex items-end gap-[3px] h-[120px]">
                    {barHeights.map((mult, bi) => {
                      const h = Math.max(12, Math.round(st.pct * mult));
                      const isHi = bi === 0;
                      return (
                        <span
                          key={bi}
                          style={{ height: `${h}%`, opacity: isHi ? 1 : 0.78 - gi * 0.04 }}
                          className={`flex-1 rounded-full min-h-[10px] transition-all ${isHi ? 'bg-emerald-600' : 'bg-gray-200 dark:bg-zinc-700'}`}
                        />
                      );
                    })}
                  </div>
                  <div className="pt-1">
                    <div className="text-[11px] text-gray-500 dark:text-zinc-400 truncate">{st.label}</div>
                    <div className="text-xs font-semibold text-gray-900 dark:text-gray-100 tabular-nums">{st.count}</div>
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      </div>

      {/* Row 3: 3-Column Bento (Gauge | Segmented Leave Balance | Pending Decisions / Apps) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <Card className="lg:col-span-3 flex flex-col justify-between">
          <h2 className="text-sm font-semibold text-gray-900 dark:text-gray-100 m-0">{isEmp ? 'Annual Balance' : 'Workforce Status'}</h2>
          <div className="relative grid place-items-center my-3">
            <svg viewBox="0 0 200 116" className="w-48 max-w-full h-auto block" aria-hidden="true">
              <path d="M 22 102 A 78 78 0 0 1 178 102" fill="none" className="stroke-gray-200 dark:stroke-zinc-800" strokeWidth="12" strokeLinecap="round" />
              <path
                d="M 22 102 A 78 78 0 0 1 178 102"
                fill="none"
                stroke="#16a34a"
                strokeWidth="12"
                strokeLinecap="round"
                strokeDasharray={`${Math.round(245 * Math.max(0.05, Math.min(1, gaugeRatio)))} 245`}
              />
            </svg>
            <div className="absolute bottom-2 text-center">
              <div className="text-3xl font-semibold tracking-tight text-gray-900 dark:text-gray-100 tabular-nums">{gaugeMain}</div>
              <div className="text-xs text-gray-500 dark:text-zinc-400">{gaugeSub}</div>
            </div>
          </div>
          <div className="flex items-center justify-between pt-3 border-t border-dashed border-gray-200 dark:border-zinc-800 text-xs">
            <span className="text-gray-500 dark:text-zinc-400">{gaugeFooterLabel}</span>
            <strong className="font-semibold text-gray-900 dark:text-gray-100 tabular-nums">{gaugeFooterVal}</strong>
          </div>
        </Card>

        <Card className="lg:col-span-4 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2 mb-4">
              <h2 id="typesTitle" className="text-sm font-semibold text-gray-900 dark:text-gray-100 m-0">My Leave Balance ({new Date().getFullYear()})</h2>
              <span className="text-[11px] text-gray-400">Click to apply</span>
            </div>
            <div className="grid grid-cols-3 gap-3 mb-3.5">
              <div><div className="text-[11px] text-gray-400">Remaining</div><div className="text-base font-semibold text-gray-900 dark:text-gray-100 tabular-nums">{totalRem}d</div></div>
              <div><div className="text-[11px] text-gray-400">Used</div><div className="text-base font-semibold text-gray-900 dark:text-gray-100 tabular-nums">{totalUsed}d</div></div>
              <div><div className="text-[11px] text-gray-400">Pending</div><div className="text-base font-semibold text-gray-900 dark:text-gray-100 tabular-nums">{totalPend}d</div></div>
            </div>
            <div className="flex gap-1 h-2 rounded-full overflow-hidden mb-4" role="presentation">
              {balItems.map(({ type, bal }) => (
                <span
                  key={type.id}
                  className="h-full rounded-full block"
                  style={{ width: `${Math.max(4, (bal.remaining / totalEnt) * 100)}%`, background: type.color }}
                  title={`${type.name}: ${bal.remaining} of ${bal.ent} days left`}
                />
              ))}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-x-3 gap-y-1.5" id="typeRows">
            {balItems.map(({ type, bal }) => (
              <button
                key={type.id}
                type="button"
                data-apply-type={type.name}
                onClick={() => setModal({ name: 'newLeave', type: type.name })}
                className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg text-xs text-gray-600 dark:text-zinc-300 hover:bg-gray-100 dark:hover:bg-zinc-800 hover:text-gray-900 dark:hover:text-gray-100 transition-colors text-left"
              >
                <span className="inline-flex items-center gap-1.5 min-w-0 truncate">
                  <i className="w-2 h-2 rounded-full shrink-0" style={{ background: type.color }} />
                  <span className="truncate">{type.name.replace(' Leave', '')}</span>
                </span>
                <strong className="font-semibold text-gray-900 dark:text-gray-100 tabular-nums shrink-0">{bal.remaining}/{bal.ent}d</strong>
              </button>
            ))}
          </div>
        </Card>

        <Card className="lg:col-span-5 flex flex-col">
          {isEmp ? (
            <>
              <div className="flex items-center justify-between gap-2 mb-3">
                <h2 className="text-sm font-semibold text-gray-900 dark:text-gray-100 m-0">My Applications</h2>
                <Button variant="link" size="sm" onClick={() => showView('myapps')}>View all →</Button>
              </div>
              <div className="divide-y divide-gray-100 dark:divide-zinc-800">
                {db.leaves.filter((l) => l.userId === user.id).slice(-4).reverse().map((l) => (
                  <div className="py-2.5 flex items-center justify-between gap-3" key={l.id}>
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-gray-900 dark:text-gray-100 truncate">{l.type}</div>
                      <div className="text-[11px] text-gray-500 dark:text-zinc-400">{period(l)}</div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <StatusPill status={l.status} label={statusLabel(l.status)} />
                      <Button variant="link" size="sm" onClick={() => setModal({ name: 'progress', id: l.id })}>Track</Button>
                    </div>
                  </div>
                ))}
                {!db.leaves.some((l) => l.userId === user.id) ? <p className="text-xs text-gray-500 py-6 text-center m-0">No applications yet.</p> : null}
              </div>
            </>
          ) : isOfficer ? (
            <>
              <div className="flex items-center justify-between gap-2 mb-3">
                <h2 className="text-sm font-semibold text-gray-900 dark:text-gray-100 m-0">Ready to File</h2>
                <Button variant="link" size="sm" onClick={() => showView('allapps')}>All records →</Button>
              </div>
              <div className="divide-y divide-gray-100 dark:divide-zinc-800">
                {db.leaves.filter((l) => l.status === 'Approved').slice(0, 4).map((l) => {
                  const u = userById(l.userId);
                  return (
                    <div className="py-2.5 flex items-center justify-between gap-3" key={l.id}>
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-gray-900 dark:text-gray-100 truncate">{u?.name || ''}</div>
                        <div className="text-[11px] text-gray-500 dark:text-zinc-400">{l.type} · {period(l)}</div>
                      </div>
                      <Button variant="link" size="sm" onClick={() => setModal({ name: 'letter', id: l.id })}>Letter</Button>
                    </div>
                  );
                })}
              </div>
            </>
          ) : (
            <>
              <div className="flex items-center justify-between gap-2 mb-3">
                <h2 className="text-sm font-semibold text-gray-900 dark:text-gray-100 m-0">Pending Decisions</h2>
                <Button variant="link" size="sm" onClick={() => showView('approvals')}>View all ({allPendingForMe.length}) →</Button>
              </div>
              <div className="divide-y divide-gray-100 dark:divide-zinc-800">
                {pendingForMe.map((l) => {
                  const u = userById(l.userId);
                  const step = l.chain[Math.min(l.stage, l.chain.length - 1)];
                  return (
                    <div className="py-2.5 flex items-center justify-between gap-3" key={l.id}>
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-gray-900 dark:text-gray-100 truncate">{u?.name || ''}</div>
                        <div className="text-[11px] text-gray-500 dark:text-zinc-400 truncate">
                          {l.type} · {period(l)} · {step ? stepLabel(step) : 'Pending'}
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <Button variant="approve" size="sm" onClick={() => setModal({ name: 'decide', id: l.id, action: 'Approved', override: false })}>Approve</Button>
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
                {!pendingForMe.length ? <p className="text-xs text-gray-500 py-6 text-center m-0">All caught up. No pending requests.</p> : null}
              </div>
            </>
          )}
        </Card>
      </div>
    </section>
  );
}
