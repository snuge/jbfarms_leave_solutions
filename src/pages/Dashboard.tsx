import { useState } from 'react';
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

function nextReturnDate(endISO: string, dept?: string): string {
  const isSixDay = deptSchedule(dept) === 'mon-sat';
  const d = new Date(endISO + 'T00:00');
  for (let i = 0; i < 14; i++) {
    d.setDate(d.getDate() + 1);
    const wd = d.getDay();
    const s = iso(d);
    const off = isSixDay ? wd === 0 : wd === 0 || wd === 6;
    if (!off && !isHoliday(s)) {
      return d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
    }
  }
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

function smoothPath(pts: Array<{ x: number; y: number }>): string {
  if (!pts.length) return '';
  if (pts.length === 1) return `M ${pts[0].x} ${pts[0].y}`;
  let d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(pts.length - 1, i + 2)];
    const c1x = p1.x + (p2.x - p0.x) / 6;
    const c1y = p1.y + (p2.y - p0.y) / 6;
    const c2x = p2.x - (p3.x - p1.x) / 6;
    const c2y = p2.y - (p3.y - p1.y) / 6;
    d += ` C ${c1x.toFixed(1)} ${c1y.toFixed(1)}, ${c2x.toFixed(1)} ${c2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
  }
  return d;
}

/** Visual-first smooth area chart modeled on Space + SnowUI with real leave data */
function LeaveActivityChart() {
  const db = useDb();
  const [range, setRange] = useState<'week' | '6m'>('week');
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  // Build real series from db.leaves
  const now = new Date();
  let labels: string[] = [];
  let approvedSeries: number[] = [];
  let pendingSeries: number[] = [];

  if (range === 'week') {
    const start = new Date(now);
    const diffToMon = (start.getDay() + 6) % 7;
    start.setDate(start.getDate() - diffToMon);
    const dayNames = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    for (let i = 0; i < 7; i++) {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      const s = iso(d);
      labels.push(dayNames[i]);
      approvedSeries.push(db.leaves.filter((l) => l.status === 'Approved' && l.start <= s && l.end >= s).length);
      pendingSeries.push(db.leaves.filter((l) => l.status === 'Pending' && l.start <= s && l.end >= s).length);
    }
  } else {
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      labels.push(d.toLocaleDateString('en-GB', { month: 'short' }));
      approvedSeries.push(
        db.leaves
          .filter((l) => l.status === 'Approved' && l.start.startsWith(ym))
          .reduce((a, l) => a + workingDays(l.start, l.end, userById(l.userId)?.dept), 0),
      );
      pendingSeries.push(
        db.leaves
          .filter((l) => l.status === 'Pending' && l.start.startsWith(ym))
          .reduce((a, l) => a + workingDays(l.start, l.end, userById(l.userId)?.dept), 0),
      );
    }
  }

  const maxVal = Math.max(4, ...approvedSeries, ...pendingSeries);
  const W = 440;
  const H = 176;
  const padL = 26;
  const padR = 14;
  const padT = 26;
  const padB = 26;
  const chartW = W - padL - padR;
  const chartH = H - padT - padB;
  const stepX = chartW / Math.max(1, labels.length - 1);

  const toPts = (vals: number[]) =>
    vals.map((v, i) => ({
      x: padL + i * stepX,
      y: padT + chartH - (v / maxVal) * chartH,
      v,
    }));

  const apPts = toPts(approvedSeries);
  const pdPts = toPts(pendingSeries);
  const apLine = smoothPath(apPts);
  const pdLine = smoothPath(pdPts);
  const apArea = `${apLine} L ${apPts[apPts.length - 1].x.toFixed(1)} ${(padT + chartH).toFixed(1)} L ${apPts[0].x.toFixed(1)} ${(padT + chartH).toFixed(1)} Z`;

  // Default highlight peak or today
  const defaultIdx = range === 'week'
    ? Math.min(6, (now.getDay() + 6) % 7)
    : Math.max(0, labels.length - 1);
  const activeIdx = hoverIdx ?? defaultIdx;
  const activePt = apPts[activeIdx] || apPts[0];
  const activeTotal = (approvedSeries[activeIdx] || 0) + (pendingSeries[activeIdx] || 0);

  return (
    <Card className="xl:col-span-5 flex flex-col justify-between">
      <div className="flex items-center justify-between gap-2 mb-2">
        <div className="flex items-center gap-3">
          <h2 className="text-[13px] font-semibold text-gray-900 dark:text-gray-100 m-0">Leave Activity</h2>
          <div className="flex items-center gap-2.5 text-[11px] text-gray-400">
            <span className="inline-flex items-center gap-1"><i className="w-2 h-2 rounded-full bg-[#046a38] dark:bg-emerald-400" />Approved</span>
            <span className="inline-flex items-center gap-1"><i className="w-2 h-2 rounded-full bg-[#80c324]" />Pending</span>
          </div>
        </div>
        <div className="inline-flex rounded-lg border border-emerald-950/10 dark:border-white/10 bg-[#f4f8f5] dark:bg-white/[0.04] p-0.5">
          {(['week', '6m'] as const).map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => { setRange(k); setHoverIdx(null); }}
              className={`px-2 py-0.5 rounded-md text-[10.5px] font-semibold transition-colors ${
                range === k
                  ? 'bg-white dark:bg-emerald-600 text-gray-900 dark:text-white shadow-xs'
                  : 'text-gray-500 dark:text-zinc-400 hover:text-gray-800'
              }`}
            >
              {k === 'week' ? 'This Week' : '6 Months'}
            </button>
          ))}
        </div>
      </div>

      <div className="w-full overflow-hidden">
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto block select-none" role="img" aria-label="Leave activity chart">
          <defs>
            <linearGradient id="jbAreaGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#046a38" stopOpacity="0.22" />
              <stop offset="100%" stopColor="#046a38" stopOpacity="0.01" />
            </linearGradient>
          </defs>

          {/* Subtle horizontal gridlines */}
          {[0, 0.5, 1].map((t, i) => {
            const y = padT + chartH * (1 - t);
            const val = Math.round(maxVal * t);
            return (
              <g key={i}>
                <line x1={padL} y1={y} x2={W - padR} y2={y} className="stroke-emerald-950/[0.07] dark:stroke-white/[0.07]" strokeDasharray={i === 0 ? undefined : '3 3'} />
                <text x={padL - 8} y={y + 3.5} textAnchor="end" className="fill-gray-400 text-[10px] tabular-nums">{val}</text>
              </g>
            );
          })}

          {/* Area + curves */}
          <path d={apArea} fill="url(#jbAreaGrad)" />
          <path d={pdLine} fill="none" stroke="#80c324" strokeWidth="2" strokeDasharray="4 4" strokeLinecap="round" />
          <path d={apLine} fill="none" stroke="#046a38" className="dark:stroke-emerald-400" strokeWidth="2.5" strokeLinecap="round" />

          {/* Vertical guide + active dot + Space-style dark tooltip pill */}
          {activePt ? (
            <g>
              <line x1={activePt.x} y1={padT} x2={activePt.x} y2={padT + chartH} className="stroke-[#046a38]/25 dark:stroke-emerald-400/25" strokeDasharray="3 3" />
              <circle cx={activePt.x} cy={activePt.y} r="5" fill="#fff" stroke="#046a38" strokeWidth="2.5" />
              <g transform={`translate(${Math.min(W - 96, Math.max(padL, activePt.x - 42))}, ${Math.max(2, activePt.y - 26)})`}>
                <rect width="84" height="20" rx="6" className="fill-[#0e1f18] dark:fill-emerald-500" />
                <text x="42" y="13.5" textAnchor="middle" className="fill-white dark:fill-[#09120e] text-[10px] font-semibold tabular-nums">
                  {labels[activeIdx]} · {activeTotal}{range === '6m' ? 'd' : ' staff'}
                </text>
              </g>
            </g>
          ) : null}

          {/* X-axis labels & invisible hover hitboxes */}
          {labels.map((lb, i) => {
            const x = padL + i * stepX;
            const isAct = i === activeIdx;
            return (
              <g key={lb + i} onMouseEnter={() => setHoverIdx(i)} className="cursor-pointer">
                <rect x={x - stepX / 2} y={padT} width={stepX} height={chartH + 22} fill="transparent" />
                <text
                  x={x}
                  y={H - 6}
                  textAnchor="middle"
                  className={`text-[10.5px] ${isAct ? 'fill-[#046a38] dark:fill-emerald-400 font-semibold' : 'fill-gray-400'}`}
                >
                  {lb}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </Card>
  );
}

/** Visual-first Donut Ring chart modeled on Space's Monthly Transaction / SnowUI's Traffic by Location */
function LeaveMixDonut() {
  const db = useDb();
  const activeLeaves = db.leaves.filter((l) => l.status === 'Approved' || l.status === 'Pending');
  const map = new Map<string, { name: string; days: number; color: string }>();

  activeLeaves.forEach((l) => {
    const days = workingDays(l.start, l.end, userById(l.userId)?.dept);
    const t = db.types.find((x) => x.name === l.type);
    const cur = map.get(l.type) || { name: l.type.replace(' Leave', ''), days: 0, color: t?.color || '#046a38' };
    cur.days += days;
    map.set(l.type, cur);
  });

  const segments = Array.from(map.values()).sort((a, b) => b.days - a.days).slice(0, 4);
  const totalDays = segments.reduce((a, s) => a + s.days, 0);

  const R = 52;
  const C = 2 * Math.PI * R;
  let offset = 0;

  return (
    <Card className="xl:col-span-3 flex flex-col justify-between">
      <div className="flex items-center justify-between gap-2 mb-2">
        <h2 className="text-[13px] font-semibold text-gray-900 dark:text-gray-100 m-0">Leave Mix</h2>
        <span className="text-[11px] text-gray-400">Days</span>
      </div>

      <div className="relative grid place-items-center my-1">
        <svg viewBox="0 0 140 140" className="w-[136px] h-[136px] -rotate-90" role="img" aria-label="Leave mix donut chart">
          <circle cx="70" cy="70" r={R} fill="none" className="stroke-emerald-950/[0.06] dark:stroke-white/[0.08]" strokeWidth="18" />
          {totalDays > 0
            ? segments.map((seg) => {
                const len = (seg.days / totalDays) * C;
                const dash = `${Math.max(4, len - 3)} ${C}`;
                const el = (
                  <circle
                    key={seg.name}
                    cx="70"
                    cy="70"
                    r={R}
                    fill="none"
                    stroke={seg.color}
                    strokeWidth="18"
                    strokeDasharray={dash}
                    strokeDashoffset={-offset}
                  />
                );
                offset += len;
                return el;
              })
            : null}
        </svg>
        <div className="absolute inset-0 grid place-items-center text-center pointer-events-none">
          <div>
            <div className="text-[20px] font-bold leading-none text-gray-900 dark:text-gray-100 tabular-nums">{totalDays}d</div>
            <div className="text-[10px] text-gray-400 mt-1">Total</div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 pt-2 border-t border-emerald-950/[0.06] dark:border-white/[0.07]">
        {segments.map((seg) => (
          <div key={seg.name} className="flex items-center justify-between gap-1.5 text-[11px]">
            <span className="inline-flex items-center gap-1.5 text-gray-600 dark:text-zinc-300 truncate">
              <i className="w-2 h-2 rounded-full shrink-0" style={{ background: seg.color }} />
              <span className="truncate">{seg.name}</span>
            </span>
            <strong className="font-semibold text-gray-900 dark:text-gray-100 tabular-nums">{seg.days}d</strong>
          </div>
        ))}
      </div>
    </Card>
  );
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

  const nextHol = db.holidays
    .filter((h) => h.date >= today)
    .sort((a, b) => a.date.localeCompare(b.date))[0];
  const holDays = nextHol
    ? Math.max(0, Math.round((new Date(nextHol.date + 'T00:00').getTime() - new Date(today + 'T00:00').getTime()) / 86400000))
    : null;

  // Compact 1/3-width Who's Off Today card (minimal text, avatar-led)
  const whosOffCard = (
    <Card className="xl:col-span-4 flex flex-col justify-between gap-3">
      <div>
        <div className="flex items-center justify-between gap-2 mb-3">
          <h2 className="text-[13px] font-semibold text-gray-900 dark:text-gray-100 m-0">Who&apos;s Off Today</h2>
          <Badge tone={onToday.length ? 'green' : 'neutral'}>{onToday.length} / {activeUsers.length}</Badge>
        </div>

        {onToday.length ? (
          <div className="divide-y divide-emerald-950/[0.06] dark:divide-white/[0.06]">
            {onToday.slice(0, 4).map((l) => {
              const u = userById(l.userId);
              if (!u) return null;
              return (
                <div
                  key={l.id}
                  onClick={() => setModal({ name: 'detail', id: l.id })}
                  className="py-2.5 flex items-center justify-between gap-2.5 cursor-pointer hover:bg-[#f4f8f5] dark:hover:bg-white/[0.04] -mx-2 px-2 rounded-xl transition-colors"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Avatar name={u.name} photo={u.photo} size={30} fontSize={10.5} />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-gray-900 dark:text-gray-100 truncate">{u.name}</div>
                      <div className="text-[11px] text-gray-400 truncate">{u.dept} · {l.type.replace(' Leave', '')}</div>
                    </div>
                  </div>
                  <Badge tone="green">Back {nextReturnDate(l.end, u.dept)}</Badge>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="py-6 rounded-xl bg-[#f4f8f5] dark:bg-white/[0.03] text-center text-xs text-gray-500">
            Everyone is on duty today.
          </div>
        )}
      </div>

      <div className="pt-2.5 border-t border-emerald-950/[0.06] dark:border-white/[0.07] flex items-center justify-between gap-2 text-[11px]">
        {nextHol ? (
          <button
            type="button"
            onClick={() => showView('holidays')}
            className="text-gray-500 dark:text-zinc-400 hover:text-[#046a38] truncate"
          >
            Next holiday: <strong className="text-gray-800 dark:text-gray-200">{nextHol.name}</strong> ({holDays}d)
          </button>
        ) : <span />}
        <Button variant="link" size="sm" onClick={() => showView('calendar')}>Calendar →</Button>
      </div>
    </Card>
  );

  // Employee Dashboard
  if (isEmp) {
    const eligKeys = eligibleTypeKeys(user);
    const applyTypes = db.types.filter((t) => t.active && eligKeys.includes(typeKeyForName(t.name) as never));
    const myApps = db.leaves.filter((l) => l.userId === user.id).slice(-4).reverse();

    return (
      <section id="view-dashboard" className="flex flex-col gap-5">
        <div id="dashKpis"><Kpis user={user} /></div>

        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          <div className="xl:col-span-7 flex flex-col gap-5">
            <Card>
              <div className="flex items-center justify-between gap-2 mb-3">
                <h2 className="text-[13px] font-semibold text-gray-900 dark:text-gray-100 m-0">My Applications</h2>
                <Button variant="link" size="sm" onClick={() => showView('myapps')}>View all →</Button>
              </div>
              {myApps.length ? (
                <div className="divide-y divide-emerald-950/[0.06] dark:divide-white/[0.06]">
                  {myApps.map((l) => (
                    <div key={l.id} className="py-2.5 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 text-xs font-semibold text-gray-900 dark:text-gray-100">
                          <span className="w-2 h-2 rounded-full shrink-0" style={{ background: typeColor(l.type) }} />
                          <span className="truncate">{l.type}</span>
                          <span className="text-gray-400 font-normal">· {period(l)}</span>
                        </div>
                        {l.status === 'Pending' && l.chain[l.stage] ? (
                          <div className="text-[11px] text-gray-400 pl-4 mt-0.5">Awaiting {stepLabel(l.chain[l.stage])}</div>
                        ) : null}
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <StatusPill status={l.status} label={statusLabel(l.status)} />
                        <Button variant="ghost" size="sm" onClick={() => setModal({ name: 'progress', id: l.id })}>Track</Button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="py-6 text-center">
                  <Button variant="primary" size="sm" onClick={() => setModal({ name: 'newLeave' })}>+ Apply for Leave</Button>
                </div>
              )}
            </Card>

            <Card>
              <div className="flex items-center justify-between gap-2 mb-3">
                <h2 className="text-[13px] font-semibold text-gray-900 dark:text-gray-100 m-0">Leave Balances ({new Date().getFullYear()})</h2>
                <span className="text-[11px] text-gray-400">Click to apply</span>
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
                      className="p-3 rounded-xl border border-emerald-950/[0.08] dark:border-white/[0.08] bg-[#f8fbf9] dark:bg-white/[0.02] hover:border-[#046a38]/40 text-left transition-all"
                    >
                      <div className="flex items-center justify-between gap-2 mb-2 text-xs">
                        <span className="inline-flex items-center gap-1.5 font-semibold text-gray-800 dark:text-zinc-200 truncate">
                          <i className="w-2 h-2 rounded-full shrink-0" style={{ background: t.color }} />
                          <span className="truncate">{t.name.replace(' Leave', '')}</span>
                        </span>
                        <strong className="tabular-nums text-gray-900 dark:text-gray-100">{b.remaining}/{b.ent}d</strong>
                      </div>
                      <div className="h-1.5 rounded-full bg-emerald-950/[0.07] dark:bg-white/[0.08] overflow-hidden">
                        <div className="h-full rounded-full" style={{ width: `${pct}%`, background: t.color }} />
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

  // HR Officer Dashboard
  if (isOfficer) {
    const readyToFile = db.leaves.filter((l) => l.status === 'Approved').slice().reverse().slice(0, 4);
    return (
      <section id="view-dashboard" className="flex flex-col gap-5">
        <div id="dashKpis"><Kpis user={user} /></div>

        <Card>
          <div className="flex items-center justify-between gap-3 mb-3.5">
            <div className="flex items-center gap-2">
              <h2 className="text-[13px] font-semibold text-gray-900 dark:text-gray-100 m-0">Ready to File</h2>
              <Badge tone="green">{readyToFile.length}</Badge>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <Button variant="ghost" size="sm" onClick={() => setModal({ name: 'emp', id: null })}>+ Add Staff</Button>
              <Button variant="link" size="sm" onClick={() => showView('allapps')}>All records →</Button>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
            {readyToFile.map((l) => {
              const u = userById(l.userId);
              if (!u) return null;
              return (
                <div key={l.id} className="rounded-xl border border-emerald-950/[0.08] dark:border-white/[0.08] bg-[#f7fbf8] dark:bg-white/[0.03] p-3.5 flex flex-col justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Avatar name={u.name} photo={u.photo} size={30} fontSize={10.5} />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-gray-900 dark:text-gray-100 truncate">{u.name}</div>
                      <div className="text-[11px] text-gray-400 truncate">{u.dept}</div>
                    </div>
                  </div>
                  <div className="text-xs text-gray-700 dark:text-zinc-300">
                    <div className="font-medium truncate">{l.type}</div>
                    <div className="text-[11px] text-gray-400 tabular-nums mt-0.5">{period(l)}</div>
                  </div>
                  <div className="flex items-center gap-1.5 pt-2 border-t border-emerald-950/[0.06] dark:border-white/[0.06]">
                    <Button variant="ghost" size="sm" className="flex-1" onClick={() => setModal({ name: 'detail', id: l.id })}>View</Button>
                    <Button variant="primary" size="sm" className="flex-1" onClick={() => setModal({ name: 'letter', id: l.id })}>Letter</Button>
                  </div>
                </div>
              );
            })}
          </div>
        </Card>

        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
          <LeaveActivityChart />
          <LeaveMixDonut />
          {whosOffCard}
        </div>
      </section>
    );
  }

  // HR Manager / GM / Manager / Supervisor:
  // Row 1: 3 Pastel KPI Cards with Mini Bars
  // Row 2: Full-width Horizontal Pending Decisions Quick-Peek (max 4 cards)
  // Row 3: Leave Activity Area Chart (5 cols) | Leave Mix Donut (3 cols) | Who's Off Today (4 cols = 1/3 width)
  return (
    <section id="view-dashboard" className="flex flex-col gap-5">
      <div id="dashKpis"><Kpis user={user} /></div>

      <Card>
        <div className="flex items-center justify-between gap-3 mb-3.5">
          <div className="flex items-center gap-2">
            <h2 className="text-[13px] font-semibold text-gray-900 dark:text-gray-100 m-0">Pending Decisions</h2>
            {allPendingForMe.length > 0 ? <Badge tone="amber">{allPendingForMe.length}</Badge> : null}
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
                  className="rounded-xl border border-emerald-950/[0.08] dark:border-white/[0.08] bg-[#f7fbf8] dark:bg-white/[0.03] hover:border-[#046a38]/40 p-3.5 flex flex-col justify-between gap-3 cursor-pointer transition-colors"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Avatar name={u.name} photo={u.photo} size={30} fontSize={10.5} />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-gray-900 dark:text-gray-100 truncate">{u.name}</div>
                        <div className="text-[11px] text-gray-400 truncate">{u.dept}</div>
                      </div>
                    </div>
                    {overdue ? <Badge tone="red">{ageDays}d</Badge> : null}
                  </div>

                  <div className="text-xs">
                    <div className="flex items-center gap-1.5 font-medium text-gray-800 dark:text-zinc-200 truncate">
                      <i className="w-1.5 h-1.5 rounded-full shrink-0" style={{ background: typeColor(l.type) }} />
                      <span className="truncate">{l.type}</span>
                    </div>
                    <div className="text-[11px] text-gray-400 tabular-nums mt-0.5">
                      {period(l)} · {days}d
                    </div>
                  </div>

                  <div
                    className="flex items-center gap-1.5 pt-2.5 border-t border-emerald-950/[0.06] dark:border-white/[0.06]"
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
          <div className="py-6 text-center text-xs text-gray-500">No pending requests.</div>
        )}
      </Card>

      {/* Row 3: Visual-First Analytics + Compact 1/3 Who's Off */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
        <LeaveActivityChart />
        <LeaveMixDonut />
        {whosOffCard}
      </div>
    </section>
  );
}
