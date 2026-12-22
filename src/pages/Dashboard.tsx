import { useState } from 'react';
import type { Leave, User } from '../types';
import { iso, period, statusLabel, stepLabel } from '../lib/core';
import { balance, canDecide, currentStageIndex, deptSchedule, isHoliday, nextWorkday, useDb, userById, visibleLeavesFor, workingDays } from '../lib/db';
import { eligibleLeaveTypes } from '../lib/policy';
import { useHighlight } from '../components/highlight';
import { Kpis } from '../components/Kpis';
import { MonthCal, useCalState } from '../components/Cal';
import { Avatar } from '../components/Avatar';
import { Badge, Button, Card, StatusPill } from '../components/ui';
import { useUI } from '../state/ui';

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

/** Mini 10-day visual calendar/timeline ribbon for a single leave request */
function LeaveTimelineRibbon({ leave, dept, color }: { leave: Leave; dept?: string; color: string }) {
  const startD = new Date(leave.start + 'T00:00');
  const endD = new Date(leave.end + 'T00:00');
  const spanDays = Math.max(1, Math.round((endD.getTime() - startD.getTime()) / 86400000) + 1);
  const windowSize = Math.max(10, Math.min(14, spanDays + 4));
  const lead = Math.max(1, Math.floor((windowSize - spanDays) / 2));

  const isSixDay = deptSchedule(dept) === 'mon-sat';
  const backISO = nextWorkday(leave.end, dept);
  const dowNames = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

  const days = Array.from({ length: windowSize }, (_, i) => {
    const d = new Date(startD);
    d.setDate(startD.getDate() - lead + i);
    const s = iso(d);
    const dow = d.getDay();
    const isWeekend = isSixDay ? dow === 0 : dow === 0 || dow === 6;
    const hol = isHoliday(s);
    const inLeave = s >= leave.start && s <= leave.end;
    const isStart = s === leave.start;
    const isEnd = s === leave.end;
    const isBack = s === backISO;
    return { s, num: d.getDate(), dow: dowNames[dow], month: d.toLocaleDateString('en-GB', { month: 'short' }), isWeekend, hol, inLeave, isStart, isEnd, isBack };
  });

  return (
    <div className="rounded-xl border border-emerald-950/[0.07] dark:border-white/[0.07] bg-[#f7fbf8] dark:bg-white/[0.025] px-3 py-2.5">
      <div className="flex items-center justify-between text-[10.5px] text-gray-400 mb-2">
        <span className="font-semibold uppercase tracking-wider">Off-Days Timeline · {days[0].month}{days[days.length - 1].month !== days[0].month ? `–${days[days.length - 1].month}` : ''}</span>
        <span className="text-[#1b6546] dark:text-emerald-400 font-medium">
          Back {new Date(backISO + 'T00:00').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}
        </span>
      </div>

      <div
        className="grid gap-1"
        style={{ gridTemplateColumns: `repeat(${windowSize}, minmax(0, 1fr))` }}
      >
        {days.map((d) => (
          <div
            key={d.s}
            title={`${d.s}${d.hol ? ' (Holiday)' : d.isWeekend ? ' (Weekend)' : d.inLeave ? ' (On leave)' : d.isBack ? ' (Return to work)' : ''}`}
            className={`flex flex-col items-center rounded-lg py-1 transition-colors ${
              d.isWeekend || d.hol ? 'bg-emerald-950/[0.04] dark:bg-white/[0.04]' : ''
            }`}
          >
            <span className="text-[9.5px] font-medium text-gray-400 leading-none">{d.dow}</span>
            <span
              className={`text-[11px] font-semibold tabular-nums mt-1 leading-none ${
                d.inLeave
                  ? 'text-gray-900 dark:text-white'
                  : d.isBack
                    ? 'text-[#1b6546] dark:text-emerald-400'
                    : d.isWeekend || d.hol
                      ? 'text-gray-400'
                      : 'text-gray-600 dark:text-zinc-300'
              }`}
            >
              {d.num}
            </span>
            <div className="w-full px-0.5 mt-1.5 h-2 flex items-center">
              {d.inLeave ? (
                <div
                  className={`h-2 w-full ${d.isStart && d.isEnd ? 'rounded-full' : d.isStart ? 'rounded-l-full' : d.isEnd ? 'rounded-r-full' : ''}`}
                  style={{ background: d.isWeekend || d.hol ? `${color}55` : color }}
                />
              ) : d.isBack ? (
                <div className="w-1.5 h-1.5 rounded-full mx-auto bg-[#1b6546] dark:bg-emerald-400" />
              ) : d.hol ? (
                <div className="w-1.5 h-1.5 rounded-full mx-auto bg-red-400" />
              ) : null}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Hybrid Pending Decisions: Split Master-Detail Triage Box + Per-Person Timeline Ribbon */
function PendingDecisionsTriage({
  pendingAll,
  typeColor,
}: {
  pendingAll: Leave[];
  typeColor: (name: string) => string;
}) {
  const { setModal, showView } = useUI();
  const peek = pendingAll.slice(0, 4);
  const [selectedId, setSelectedId] = useState<number | null>(peek[0]?.id ?? null);

  const overdueCount = pendingAll.filter(
    (l) => (Date.now() - new Date(l.submit + 'T00:00').getTime()) / 86400000 > 3,
  ).length;

  // Auto-advance if currently selected item was approved/declined
  const activeLeave = peek.find((l) => l.id === selectedId) ?? peek[0] ?? null;
  const activeUser = activeLeave ? userById(activeLeave.userId) : undefined;

  if (!peek.length) {
    return (
      <Card>
        <div className="flex items-center justify-between gap-3 mb-2">
          <h2 className="text-[13px] font-semibold text-gray-900 dark:text-gray-100 m-0">Pending Decisions</h2>
          <Button variant="link" size="sm" onClick={() => showView('approvals')}>Review queue →</Button>
        </div>
        <div className="py-6 text-center text-xs text-gray-500">All caught up. No pending requests awaiting your decision.</div>
      </Card>
    );
  }

  const activeDays = activeLeave && activeUser ? workingDays(activeLeave.start, activeLeave.end, activeUser.dept) : 0;
  const activeAge = activeLeave ? Math.floor((Date.now() - new Date(activeLeave.submit + 'T00:00').getTime()) / 86400000) : 0;
  const activeOverdue = activeAge > 3;
  const activeStageIdx = activeLeave ? currentStageIndex(activeLeave) : 0;
  const activeStep = activeLeave ? activeLeave.chain[Math.min(activeStageIdx, Math.max(0, activeLeave.chain.length - 1))] : '';
  const activeColor = activeLeave ? typeColor(activeLeave.type) : '#1b6546';

  return (
    <Card className="p-0! overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-b border-emerald-950/[0.07] dark:border-white/[0.07]">
        <div className="flex items-center gap-2">
          <h2 className="text-[13px] font-semibold text-gray-900 dark:text-gray-100 m-0">Pending Decisions</h2>
          <Badge tone="amber">{pendingAll.length}</Badge>
          {overdueCount > 0 ? <Badge tone="red">{overdueCount} overdue</Badge> : null}
        </div>
        <Button variant="link" size="sm" onClick={() => showView('approvals')}>
          View all ({pendingAll.length}) →
        </Button>
      </div>

      {/* Split Master-Detail Body */}
      <div className="grid grid-cols-1 lg:grid-cols-12">
        {/* Left Selectable Rail (max 4 items) */}
        <div className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-emerald-950/[0.07] dark:border-white/[0.07] divide-y divide-emerald-950/[0.06] dark:divide-white/[0.06]">
          {peek.map((l) => {
            const u = userById(l.userId);
            if (!u) return null;
            const isSel = activeLeave?.id === l.id;
            const age = Math.floor((Date.now() - new Date(l.submit + 'T00:00').getTime()) / 86400000);
            const late = age > 3;
            const shortDate = new Date(l.start + 'T00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
            return (
              <button
                key={l.id}
                type="button"
                data-detail={l.id}
                onClick={() => setSelectedId(l.id)}
                className={`w-full text-left px-4 py-3 flex items-center justify-between gap-3 transition-colors border-l-[3px] ${
                  isSel
                    ? 'bg-[#edf7f1] dark:bg-emerald-500/12 border-l-[#1b6546] dark:border-l-emerald-400'
                    : 'border-l-transparent hover:bg-[#f6faf7] dark:hover:bg-white/[0.03]'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <Avatar name={u.name} photo={u.photo} size={30} fontSize={10.5} />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-gray-900 dark:text-gray-100 truncate">{u.name}</div>
                    <div className="text-[11px] text-gray-500 dark:text-zinc-400 truncate">
                      {u.dept} · {l.type.replace(' Leave', '')} · {shortDate}
                    </div>
                  </div>
                </div>
                <span
                  title={late ? `Overdue ${age}d` : 'Within SLA'}
                  className={`w-2 h-2 rounded-full shrink-0 ${late ? 'bg-red-500' : 'bg-amber-400'}`}
                />
              </button>
            );
          })}
        </div>

        {/* Right Detail Triage Pane + Timeline Ribbon */}
        {activeLeave && activeUser ? (
          <div className="lg:col-span-8 p-4 sm:p-5 flex flex-col justify-between gap-3.5">
            {/* Person Header */}
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <Avatar name={activeUser.name} photo={activeUser.photo} size={36} fontSize={12} />
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-gray-900 dark:text-gray-100 truncate">{activeUser.name}</div>
                  <div className="text-[11.5px] text-gray-500 dark:text-zinc-400 truncate">
                    {activeUser.title} · {activeUser.dept}
                  </div>
                </div>
              </div>
              <Badge tone={activeOverdue ? 'red' : 'amber'}>
                {activeOverdue ? `Overdue · ${activeAge}d` : `${activeStep ? stepLabel(activeStep) : 'Pending'} stage`}
              </Badge>
            </div>

            {/* Compact 3-Column Summary */}
            <div className="grid grid-cols-3 gap-2.5 text-xs">
              <div className="rounded-xl bg-[#f6faf7] dark:bg-white/[0.03] px-3 py-2">
                <div className="text-[10.5px] text-gray-400">Leave Type</div>
                <div className="font-semibold text-gray-900 dark:text-gray-100 mt-0.5 flex items-center gap-1.5 truncate">
                  <i className="w-2 h-2 rounded-full shrink-0" style={{ background: activeColor }} />
                  <span className="truncate">{activeLeave.type}</span>
                </div>
              </div>
              <div className="rounded-xl bg-[#f6faf7] dark:bg-white/[0.03] px-3 py-2">
                <div className="text-[10.5px] text-gray-400">Dates &amp; Duration</div>
                <div className="font-semibold text-gray-900 dark:text-gray-100 mt-0.5 tabular-nums truncate">
                  {period(activeLeave)} ({activeDays}d)
                </div>
              </div>
              <div className="rounded-xl bg-[#f6faf7] dark:bg-white/[0.03] px-3 py-2">
                <div className="text-[10.5px] text-gray-400">Queue State</div>
                <div className="font-semibold text-gray-900 dark:text-gray-100 mt-0.5 truncate">
                  {activeStep ? `Awaiting ${stepLabel(activeStep)}` : 'In review'}
                </div>
              </div>
            </div>

            {/* Per-Person Timeline Ribbon (from Concept 4) */}
            <LeaveTimelineRibbon leave={activeLeave} dept={activeUser.dept} color={activeColor} />

            {/* Workflow Steps + Attachment Chip + Action Buttons */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-emerald-950/[0.06] dark:border-white/[0.06]">
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                {activeLeave.chain.map((st, idx) => {
                  const done = idx < activeStageIdx;
                  const current = idx === activeStageIdx;
                  return (
                    <span key={st + idx} className="inline-flex items-center gap-1">
                      <span
                        className={`px-2 py-0.5 rounded-md font-semibold ${
                          done
                            ? 'bg-emerald-50 text-[#1b6546] dark:bg-emerald-500/15 dark:text-emerald-400'
                            : current
                              ? 'bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300'
                              : 'bg-gray-100 text-gray-400 dark:bg-white/[0.05] dark:text-zinc-500'
                        }`}
                      >
                        {done ? '✓ ' : ''}{stepLabel(st)}
                      </span>
                      {idx < activeLeave.chain.length - 1 ? <span className="text-gray-300 dark:text-zinc-600">→</span> : null}
                    </span>
                  );
                })}

                {activeLeave.doc ? (
                  <button
                    type="button"
                    onClick={() => setModal({ name: 'doc', id: activeLeave.id })}
                    className="ml-1 inline-flex items-center gap-1 rounded-lg border border-emerald-950/12 dark:border-white/12 bg-white dark:bg-white/[0.04] px-2 py-0.5 text-[11px] font-medium text-gray-700 dark:text-zinc-200 hover:border-[#1b6546]"
                  >
                    📎 {activeLeave.doc}
                  </button>
                ) : null}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <Button variant="link" size="sm" onClick={() => setModal({ name: 'detail', id: activeLeave.id })}>
                  Details
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  className="hover:text-red-600! hover:border-red-200!"
                  onClick={() => setModal({ name: 'decide', id: activeLeave.id, action: 'Rejected', override: false })}
                >
                  Decline
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => setModal({ name: 'decide', id: activeLeave.id, action: 'Approved', override: false })}
                >
                  Approve Request
                </Button>
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </Card>
  );
}

function LeaveActivityChart({ user }: { user: User }) {
  const scopedLeaves = visibleLeavesFor(user);
  const [range, setRange] = useState<'week' | '6m'>('week');
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const todayStr = iso(new Date());
  const onToday = scopedLeaves.filter((l) => l.status === 'Approved' && l.start <= todayStr && l.end >= todayStr);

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
      approvedSeries.push(scopedLeaves.filter((l) => l.status === 'Approved' && l.start <= s && l.end >= s).length);
      pendingSeries.push(scopedLeaves.filter((l) => l.status === 'Pending' && l.start <= s && l.end >= s).length);
    }
  } else {
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      labels.push(d.toLocaleDateString('en-GB', { month: 'short' }));
      approvedSeries.push(
        scopedLeaves
          .filter((l) => l.status === 'Approved' && l.start.startsWith(ym))
          .reduce((a, l) => a + workingDays(l.start, l.end, userById(l.userId)?.dept), 0),
      );
      pendingSeries.push(
        scopedLeaves
          .filter((l) => l.status === 'Pending' && l.start.startsWith(ym))
          .reduce((a, l) => a + workingDays(l.start, l.end, userById(l.userId)?.dept), 0),
      );
    }
  }

  const maxVal = Math.max(4, ...approvedSeries, ...pendingSeries);
  const W = 440;
  const H = 190;
  const padL = 26;
  const padR = 14;
  const padT = 28;
  const padB = 26;
  const chartW = W - padL - padR;
  const chartH = H - padT - padB;
  const stepX = chartW / Math.max(1, labels.length - 1);

  const toPts = (vals: number[]) =>
    vals.map((v, i) => ({ x: padL + i * stepX, y: padT + chartH - (v / maxVal) * chartH, v }));

  const apPts = toPts(approvedSeries);
  const pdPts = toPts(pendingSeries);
  const apLine = smoothPath(apPts);
  const pdLine = smoothPath(pdPts);
  const apArea = `${apLine} L ${apPts[apPts.length - 1].x.toFixed(1)} ${(padT + chartH).toFixed(1)} L ${apPts[0].x.toFixed(1)} ${(padT + chartH).toFixed(1)} Z`;

  const defaultIdx = range === 'week' ? Math.min(6, (now.getDay() + 6) % 7) : Math.max(0, labels.length - 1);
  const activeIdx = hoverIdx ?? defaultIdx;
  const activePt = apPts[activeIdx] || apPts[0];
  const activeTotal = (approvedSeries[activeIdx] || 0) + (pendingSeries[activeIdx] || 0);

  return (
    <Card className="xl:col-span-5 flex flex-col justify-between gap-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-3 min-w-0">
          <h2 className="text-[13px] font-semibold text-gray-900 dark:text-gray-100 m-0 whitespace-nowrap">Leave Activity</h2>
          <div className="hidden sm:flex items-center gap-2.5 text-[11px] text-gray-400">
            <span className="inline-flex items-center gap-1 whitespace-nowrap"><i className="w-2 h-2 rounded-full bg-[#1b6546] dark:bg-emerald-400" />Approved</span>
            <span className="inline-flex items-center gap-1 whitespace-nowrap"><i className="w-2 h-2 rounded-full bg-[#80c324]" />Pending</span>
          </div>
        </div>
        <div className="inline-flex rounded-lg border border-emerald-950/10 dark:border-white/10 bg-[#f4f8f5] dark:bg-white/[0.04] p-0.5 shrink-0">
          {(['week', '6m'] as const).map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => { setRange(k); setHoverIdx(null); }}
              className={`px-2 py-0.5 rounded-md text-[10.5px] font-semibold whitespace-nowrap transition-colors ${
                range === k
                  ? 'bg-white dark:bg-emerald-600 text-gray-900 dark:text-white shadow-xs'
                  : 'text-gray-500 dark:text-zinc-400 hover:text-gray-800'
              }`}
            >
              {k === 'week' ? 'Week' : '6 Months'}
            </button>
          ))}
        </div>
      </div>

      <div className="w-full overflow-hidden">
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto block select-none" role="img" aria-label="Leave activity chart">
          <defs>
            <linearGradient id="jbAreaGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#1b6546" stopOpacity="0.22" />
              <stop offset="100%" stopColor="#1b6546" stopOpacity="0.01" />
            </linearGradient>
          </defs>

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

          <path d={apArea} fill="url(#jbAreaGrad)" />
          <path d={pdLine} fill="none" stroke="#80c324" strokeWidth="2" strokeDasharray="4 4" strokeLinecap="round" />
          <path d={apLine} fill="none" stroke="#1b6546" className="dark:stroke-emerald-400" strokeWidth="2.5" strokeLinecap="round" />

          {activePt ? (
            <g>
              <line x1={activePt.x} y1={padT} x2={activePt.x} y2={padT + chartH} className="stroke-[#1b6546]/25 dark:stroke-emerald-400/25" strokeDasharray="3 3" />
              <circle cx={activePt.x} cy={activePt.y} r="5" fill="#fff" stroke="#1b6546" strokeWidth="2.5" />
              <g transform={`translate(${Math.min(W - 96, Math.max(padL, activePt.x - 42))}, ${Math.max(2, activePt.y - 26)})`}>
                <rect width="84" height="20" rx="6" className="fill-[#15553b] dark:fill-emerald-500" />
                <text x="42" y="13.5" textAnchor="middle" className="fill-white dark:fill-[#09120e] text-[10px] font-semibold tabular-nums">
                  {labels[activeIdx]} · {activeTotal}{range === '6m' ? 'd' : ' staff'}
                </text>
              </g>
            </g>
          ) : null}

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
                  className={`text-[10.5px] ${isAct ? 'fill-[#1b6546] dark:fill-emerald-400 font-semibold' : 'fill-gray-400'}`}
                >
                  {lb}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      <div className="pt-2.5 border-t border-emerald-950/[0.06] dark:border-white/[0.07] flex items-center justify-between gap-2 text-xs">
        <span className="text-[11px] text-gray-500 dark:text-zinc-400">
          Off today:{' '}
          <strong className="text-gray-900 dark:text-gray-100">
            {onToday.length
              ? onToday.slice(0, 2).map((l) => userById(l.userId)?.name.split(' ')[0]).join(', ') + (onToday.length > 2 ? ` +${onToday.length - 2}` : '')
              : 'None'}
          </strong>
        </span>
        <Badge tone="green">{onToday.length} away</Badge>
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
  const typeColor = (name: string) => db.types.find((t) => t.name === name)?.color || '#1b6546';

  const scopedLeaves = visibleLeavesFor(user);
  const allPendingForMe = db.leaves
    .filter((l) => l.status === 'Pending' && canDecide(l, user))
    .sort((a, b) => a.submit.localeCompare(b.submit));

  const recentActivity = scopedLeaves
    .slice()
    .sort((a, b) => b.submit.localeCompare(a.submit) || b.id - a.id)
    .slice(0, 5);

  const isOrgViewer = user.role === 'HR_MANAGER' || user.role === 'HR_OFFICER' || Boolean(user.isGM);

  const recentTableCard = (
    <Card className="xl:col-span-7 flex flex-col justify-between">
      <div>
        <div className="flex items-center justify-between gap-2 mb-3">
          <h2 className="text-[13px] font-semibold text-gray-900 dark:text-gray-100 m-0">Recent Leave Activity</h2>
          <Button variant="link" size="sm" onClick={() => showView(isOrgViewer ? 'allapps' : 'team')}>
            {isOrgViewer ? 'All requests →' : 'Team history →'}
          </Button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr className="border-b border-emerald-950/[0.08] dark:border-white/[0.08] text-left text-[10.5px] font-semibold uppercase tracking-wider text-gray-400">
                <th className="py-2 pr-3">Employee</th>
                <th className="py-2 px-2">Type</th>
                <th className="py-2 px-2">Period</th>
                <th className="py-2 px-2">Status</th>
                <th className="py-2 pl-2 text-right" />
              </tr>
            </thead>
            <tbody className="divide-y divide-emerald-950/[0.06] dark:divide-white/[0.06]">
              {recentActivity.map((l) => {
                const u = userById(l.userId);
                if (!u) return null;
                const wd = workingDays(l.start, l.end, u.dept);
                return (
                  <tr
                    key={l.id}
                    data-detail={l.id}
                    onClick={() => setModal({ name: 'detail', id: l.id })}
                    className="cursor-pointer hover:bg-[#f4f8f5] dark:hover:bg-white/[0.03] transition-colors"
                  >
                    <td className="py-2.5 pr-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Avatar name={u.name} photo={u.photo} size={28} fontSize={10} />
                        <div className="min-w-0">
                          <div className="font-semibold text-gray-900 dark:text-gray-100 truncate">{u.name}</div>
                          <div className="text-[10.5px] text-gray-400 truncate">{u.dept}</div>
                        </div>
                      </div>
                    </td>
                    <td className="py-2.5 px-2 whitespace-nowrap">
                      <span className="inline-flex items-center gap-1.5 text-gray-700 dark:text-zinc-200 font-medium">
                        <i className="w-1.5 h-1.5 rounded-full shrink-0" style={{ background: typeColor(l.type) }} />
                        {l.type.replace(' Leave', '')}
                      </span>
                    </td>
                    <td className="py-2.5 px-2 whitespace-nowrap text-gray-600 dark:text-zinc-300 tabular-nums">
                      {period(l)} <span className="text-gray-400">({wd}d)</span>
                    </td>
                    <td className="py-2.5 px-2 whitespace-nowrap">
                      <StatusPill status={l.status} label={statusLabel(l.status)} />
                    </td>
                    <td className="py-2.5 pl-2 text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                      {l.status === 'Approved' ? (
                        <Button variant="link" size="sm" onClick={() => setModal({ name: 'letter', id: l.id })}>Letter</Button>
                      ) : (
                        <Button variant="link" size="sm" onClick={() => setModal({ name: 'detail', id: l.id })}>View</Button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </Card>
  );

  // Employee Dashboard
  if (isEmp) {
    const applyTypes = eligibleLeaveTypes(user, db.types);
    const myApps = db.leaves
      .filter((l) => l.userId === user.id)
      .sort((a, b) => b.submit.localeCompare(a.submit) || b.id - a.id)
      .slice(0, 4);

    return (
      <section id="view-dashboard" className="flex flex-col gap-5">
        <div id="dashKpis"><Kpis user={user} /></div>

        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          <div className="xl:col-span-7 flex flex-col gap-5">
            <Card>
              <div className="flex items-center justify-between gap-2 mb-3">
                <h2 className="text-[13px] font-semibold text-gray-900 dark:text-gray-100 m-0">My Requests</h2>
                <Button variant="link" size="sm" onClick={() => showView('myapps')}>View all →</Button>
              </div>
              {myApps.length ? (
                <div className="divide-y divide-emerald-950/[0.06] dark:divide-white/[0.06]">
                  {myApps.map((l) => {
                    const stIdx = currentStageIndex(l);
                    return (
                    <div key={l.id} data-detail={l.id} className="py-2.5 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 text-xs font-semibold text-gray-900 dark:text-gray-100">
                          <span className="w-2 h-2 rounded-full shrink-0" style={{ background: typeColor(l.type) }} />
                          <span className="truncate">{l.type}</span>
                          <span className="text-gray-400 font-normal">· {period(l)}</span>
                        </div>
                        {l.status === 'Pending' && l.chain[stIdx] ? (
                          <div className="text-[11px] text-gray-400 pl-4 mt-0.5">Awaiting {stepLabel(l.chain[stIdx])}</div>
                        ) : null}
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <StatusPill status={l.status} label={statusLabel(l.status)} />
                        <Button variant="ghost" size="sm" onClick={() => setModal({ name: 'progress', id: l.id })}>Track</Button>
                      </div>
                    </div>
                    );
                  })}
                </div>
              ) : (
                <div className="py-6 text-center">
                  <Button variant="primary" size="sm" onClick={() => setModal({ name: 'newLeave' })}>+ Request Leave</Button>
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
            <MonthCal cal={cal} idp="dashCal" detailId={true} user={user} />
          </Card>
        </div>
      </section>
    );
  }

  // HR Officer Dashboard
  if (isOfficer) {
    const allApproved = db.leaves
      .filter((l) => l.status === 'Approved')
      .sort((a, b) => (b.decidedAt || b.submit).localeCompare(a.decidedAt || a.submit) || b.id - a.id);
    const readyToFile = allApproved.slice(0, 4);
    return (
      <section id="view-dashboard" className="flex flex-col gap-5">
        <div id="dashKpis"><Kpis user={user} /></div>

        <Card>
          <div className="flex items-center justify-between gap-3 mb-3.5">
            <div className="flex items-center gap-2">
              <h2 className="text-[13px] font-semibold text-gray-900 dark:text-gray-100 m-0">Ready to File</h2>
              <Badge tone="green">{allApproved.length}</Badge>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <Button variant="ghost" size="sm" onClick={() => setModal({ name: 'emp', id: null })}>+ Add Staff</Button>
              <Button variant="link" size="sm" onClick={() => showView('allapps')}>All requests →</Button>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
            {readyToFile.map((l) => {
              const u = userById(l.userId);
              if (!u) return null;
              return (
                <div key={l.id} data-detail={l.id} className="rounded-xl border border-emerald-950/[0.08] dark:border-white/[0.08] bg-[#f7fbf8] dark:bg-white/[0.03] p-3.5 flex flex-col justify-between gap-3">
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
          {recentTableCard}
          <LeaveActivityChart user={user} />
        </div>
      </section>
    );
  }

  // HR Manager / GM / Manager / Supervisor:
  // Row 1: 3 Clickable KPI Cards with ↗ arrow affordance (zero meaningless word badges)
  // Row 2: Hybrid Pending Decisions (Concept 3 Split Master-Detail Triage + Concept 4 Timeline Ribbon)
  // Row 3: Recent Leave Activity Table (7 cols) + Leave Activity Graph (5 cols)
  return (
    <section id="view-dashboard" className="flex flex-col gap-5">
      <div id="dashKpis"><Kpis user={user} /></div>

      <PendingDecisionsTriage pendingAll={allPendingForMe} typeColor={typeColor} />

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
        {recentTableCard}
        <LeaveActivityChart user={user} />
      </div>
    </section>
  );
}
