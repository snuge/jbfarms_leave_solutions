import { useState } from 'react';
import type { User } from '../types';
import { csvDownload } from '../lib/core';
import { balance, useDb, userById, visibleLeavesFor, visibleUserIdsFor, workingDays } from '../lib/db';
import { isTypeEligibleForUser } from '../lib/policy';
import { Avatar } from '../components/Avatar';
import { Badge, Button, Card, INPUT_CLS, PageHeader } from '../components/ui';

type PeriodKey = 'month' | 'quarter' | 'year';

/** Monotone cubic spline path clamped to baseline yMax so curves never dip below 0 */
function clampedSpline(pts: Array<{ x: number; y: number }>, yMax: number): string {
  if (!pts.length) return '';
  if (pts.length === 1) return `M ${pts[0].x} ${pts[0].y}`;
  const clamp = (y: number) => Math.min(yMax, Math.max(14, y));
  let d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(pts.length - 1, i + 2)];
    const c1x = p1.x + (p2.x - p0.x) / 6;
    const c1y = clamp(p1.y + (p2.y - p0.y) / 6);
    const c2x = p2.x - (p3.x - p1.x) / 6;
    const c2y = clamp(p2.y - (p3.y - p1.y) / 6);
    d += ` C ${c1x.toFixed(1)} ${c1y.toFixed(1)}, ${c2x.toFixed(1)} ${c2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
  }
  return d;
}

function pieSlicePath(cx: number, cy: number, r: number, startAngle: number, endAngle: number): string {
  const rad = (deg: number) => ((deg - 90) * Math.PI) / 180;
  const x1 = cx + r * Math.cos(rad(startAngle));
  const y1 = cy + r * Math.sin(rad(startAngle));
  const x2 = cx + r * Math.cos(rad(endAngle));
  const y2 = cy + r * Math.sin(rad(endAngle));
  const largeArc = endAngle - startAngle > 180 ? 1 : 0;
  return `M ${cx} ${cy} L ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 ${largeArc} 1 ${x2.toFixed(2)} ${y2.toFixed(2)} Z`;
}

export function Reports({ user }: { user: User }) {
  const db = useDb();
  const [periodKey, setPeriodKey] = useState<PeriodKey>('month');
  const [pieMode, setPieMode] = useState<'type' | 'dept'>('type');
  const [showBalances, setShowBalances] = useState(false);
  const [balQuery, setBalQuery] = useState('');

  const scopedUserIds = new Set(visibleUserIdsFor(user));
  const scopedUsers = db.users.filter((u) => u.active && scopedUserIds.has(u.id));
  const scopedLeaves = visibleLeavesFor(user);
  const deptSet = new Set(scopedUsers.map((u) => u.dept));

  const now = new Date();
  const year = now.getFullYear();
  const curMonth = now.getMonth(); // 0..11
  const curQuarter = Math.floor(curMonth / 3); // 0..3
  const monthLabel = now.toLocaleDateString('en-GB', { month: 'short' }).toUpperCase();
  const quarterLabel = `Q${curQuarter + 1}`;
  const mmStr = String(curMonth + 1).padStart(2, '0');
  const lastDayOfMonth = new Date(year, curMonth + 1, 0).getDate();

  const yearApproved = scopedLeaves.filter((l) => l.status === 'Approved' && l.start.startsWith(`${year}-`));
  const yearPending = scopedLeaves.filter((l) => l.status === 'Pending' && l.start.startsWith(`${year}-`));

  const periodRange = (() => {
    if (periodKey === 'month') {
      return { start: `${year}-${mmStr}-01`, end: `${year}-${mmStr}-${String(lastDayOfMonth).padStart(2, '0')}` };
    }
    if (periodKey === 'quarter') {
      const qStartM = String(curQuarter * 3 + 1).padStart(2, '0');
      const qEndMonthNum = curQuarter * 3 + 3;
      const qEndDay = new Date(year, qEndMonthNum, 0).getDate();
      return { start: `${year}-${qStartM}-01`, end: `${year}-${String(qEndMonthNum).padStart(2, '0')}-${String(qEndDay).padStart(2, '0')}` };
    }
    return { start: `${year}-01-01`, end: `${year}-12-31` };
  })();

  const inPeriod = (l: { start: string }) => l.start >= periodRange.start && l.start <= periodRange.end;
  const approvedLeaves = scopedLeaves.filter((l) => l.status === 'Approved' && inPeriod(l));
  const pendingLeaves = scopedLeaves.filter((l) => l.status === 'Pending' && inPeriod(l));

  const ytdApprovedDays = yearApproved.reduce((a, l) => a + workingDays(l.start, l.end, userById(l.userId)?.dept), 0);
  const ytdPendingDays = yearPending.reduce((a, l) => a + workingDays(l.start, l.end, userById(l.userId)?.dept), 0);
  const periodApprovedDays = approvedLeaves.reduce((a, l) => a + workingDays(l.start, l.end, userById(l.userId)?.dept), 0);
  const periodPendingDays = pendingLeaves.reduce((a, l) => a + workingDays(l.start, l.end, userById(l.userId)?.dept), 0);

  // Pool remaining % across scoped active staff annual entitlements
  let totalEnt = 0;
  let totalRem = 0;
  scopedUsers.forEach((u) => {
    const b = balance(u.id, 'Annual Leave', year);
    totalEnt += b.ent;
    totalRem += b.remaining;
  });
  const poolPct = totalEnt ? ((totalRem / totalEnt) * 100).toFixed(1) : '100.0';

  // Dual-series spline data driven by live scopedLeaves across dynamic buckets
  let labels: string[] = [];
  let apSeries: number[] = [];
  let pdSeries: number[] = [];

  if (periodKey === 'month') {
    const windows = [
      { lb: 'W1', s: `${year}-${mmStr}-01`, e: `${year}-${mmStr}-07` },
      { lb: 'W2', s: `${year}-${mmStr}-08`, e: `${year}-${mmStr}-14` },
      { lb: 'W3', s: `${year}-${mmStr}-15`, e: `${year}-${mmStr}-21` },
      { lb: 'W4', s: `${year}-${mmStr}-22`, e: `${year}-${mmStr}-${String(lastDayOfMonth).padStart(2, '0')}` },
    ];
    labels = windows.map((w) => w.lb);
    apSeries = windows.map((w) =>
      approvedLeaves
        .filter((l) => l.start >= w.s && l.start <= w.e)
        .reduce((a, l) => a + workingDays(l.start, l.end, userById(l.userId)?.dept), 0),
    );
    pdSeries = windows.map((w) =>
      pendingLeaves
        .filter((l) => l.start >= w.s && l.start <= w.e)
        .reduce((a, l) => a + workingDays(l.start, l.end, userById(l.userId)?.dept), 0),
    );
  } else if (periodKey === 'quarter') {
    const months = [0, 1, 2].map((offsetIdx) => {
      const mIdx = curQuarter * 3 + offsetIdx;
      const d = new Date(year, mIdx, 1);
      return { lb: d.toLocaleDateString('en-GB', { month: 'short' }), ym: `${year}-${String(mIdx + 1).padStart(2, '0')}` };
    });
    labels = months.map((m) => m.lb);
    apSeries = months.map((m) =>
      approvedLeaves
        .filter((l) => l.start.startsWith(m.ym))
        .reduce((a, l) => a + workingDays(l.start, l.end, userById(l.userId)?.dept), 0),
    );
    pdSeries = months.map((m) =>
      pendingLeaves
        .filter((l) => l.start.startsWith(m.ym))
        .reduce((a, l) => a + workingDays(l.start, l.end, userById(l.userId)?.dept), 0),
    );
  } else {
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    labels = months;
    apSeries = months.map((_, idx) => {
      const ym = `${year}-${String(idx + 1).padStart(2, '0')}`;
      return approvedLeaves
        .filter((l) => l.start.startsWith(ym))
        .reduce((a, l) => a + workingDays(l.start, l.end, userById(l.userId)?.dept), 0);
    });
    pdSeries = months.map((_, idx) => {
      const ym = `${year}-${String(idx + 1).padStart(2, '0')}`;
      return pendingLeaves
        .filter((l) => l.start.startsWith(ym))
        .reduce((a, l) => a + workingDays(l.start, l.end, userById(l.userId)?.dept), 0);
    });
  }

  const W = 540;
  const H = 210;
  const padL = 32;
  const padR = 24;
  const padT = 30;
  const padB = 28;
  const chartW = W - padL - padR;
  const chartH = H - padT - padB;
  const yBase = padT + chartH;
  const maxY = Math.max(6, ...apSeries, ...pdSeries) * 1.15;
  const stepX = chartW / Math.max(1, labels.length - 1);

  const toPts = (vals: number[]) =>
    vals.map((v, i) => ({ x: padL + i * stepX, y: yBase - (v / maxY) * chartH, v }));

  const apPts = toPts(apSeries);
  const pdPts = toPts(pdSeries);
  const apPath = clampedSpline(apPts, yBase);
  const pdPath = clampedSpline(pdPts, yBase);
  const apArea = `${apPath} L ${apPts[apPts.length - 1].x.toFixed(1)} ${yBase.toFixed(1)} L ${apPts[0].x.toFixed(1)} ${yBase.toFixed(1)} Z`;
  const pdArea = `${pdPath} L ${pdPts[pdPts.length - 1].x.toFixed(1)} ${yBase.toFixed(1)} L ${pdPts[0].x.toFixed(1)} ${yBase.toFixed(1)} Z`;

  // Pie breakdown (Type or Dept), folding 5th+ items cleanly into "Other"
  const palette = ['#1b6546', '#1ea866', '#eab308', '#17a89a', '#6366f1'];
  const breakdownMap = new Map<string, { label: string; days: number; color: string }>();
  const pieSource = approvedLeaves.length ? approvedLeaves : yearApproved.length ? yearApproved : scopedLeaves;
  pieSource.forEach((l) => {
    const days = workingDays(l.start, l.end, userById(l.userId)?.dept);
    const key = pieMode === 'type' ? l.type.replace(' Leave', '') : (userById(l.userId)?.dept || 'Other');
    const typeColor = pieMode === 'type' ? db.types.find((t) => t.name === l.type)?.color : undefined;
    const existing = breakdownMap.get(key);
    if (existing) existing.days += days;
    else breakdownMap.set(key, { label: key, days, color: typeColor || palette[breakdownMap.size % palette.length] });
  });
  const sortedItems = Array.from(breakdownMap.values()).sort((a, b) => b.days - a.days);
  const pieItems = sortedItems.length <= 4
    ? sortedItems
    : [
        ...sortedItems.slice(0, 3),
        {
          label: 'Other',
          days: sortedItems.slice(3).reduce((acc, item) => acc + item.days, 0),
          color: '#94a3b8',
        },
      ];
  const pieTotal = Math.max(1, pieItems.reduce((a, x) => a + x.days, 0));

  let angleCursor = 0;
  const slices = pieItems.map((it) => {
    const sweep = (it.days / pieTotal) * 360;
    const start = angleCursor;
    const end = angleCursor + sweep;
    angleCursor = end;
    return { ...it, pct: Math.round((it.days / pieTotal) * 100), start, end };
  });

  const exportCsv = () =>
    csvDownload(
      [
        ['Employee', 'Reg No.', 'Email', 'Department', 'Type', 'Start', 'End', 'WorkingDays', 'Status', 'Reason', 'Comment'],
        ...yearApproved.map((l) => {
          const u = userById(l.userId);
          return [
            u?.name ?? '', u?.reg_number ?? '', u?.email ?? '', u?.dept ?? '', l.type, l.start, l.end,
            String(workingDays(l.start, l.end, u?.dept)), l.status, l.reason, l.comment,
          ];
        }),
      ],
      `jbfarms-leave-report-${year}.csv`,
    );

  const filteredBalanceUsers = scopedUsers.filter((u) => {
    const qq = balQuery.toLowerCase().trim();
    return !qq || `${u.name} ${u.dept} ${u.reg_number}`.toLowerCase().includes(qq);
  });

  return (
    <section id="view-reports" className="flex flex-col gap-5">
      <PageHeader
        title="Usage & Balances"
        subtitle={
          user.role === 'MANAGER' && !user.isGM
            ? `${user.dept} department leave analytics & ${year} entitlements`
            : `JB Farms visual leave analytics & ${year} balance ledger`
        }
        actions={
          <div className="flex flex-wrap items-center gap-2 no-print">
            <Button
              variant={showBalances ? 'primary' : 'ghost'}
              onClick={() => setShowBalances((v) => !v)}
            >
              {showBalances ? '← Back to Analytics' : `${year} Balances (${scopedUsers.length})`}
            </Button>
            <Button variant="ghost" onClick={() => window.print()}>Print</Button>
            <Button variant="primary" onClick={exportCsv}>Export CSV</Button>
          </div>
        }
      />

      {showBalances ? (
        <Card className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-[14px] font-semibold text-gray-900 dark:text-gray-100 m-0">
                {year} Leave Balance Ledger
              </h2>
              <p className="text-xs text-gray-500 dark:text-zinc-400 mt-0.5 mb-0">
                Remaining / entitlement days across {scopedUsers.length} active staff
              </p>
            </div>
            <input
              type="search"
              placeholder="Filter staff or department..."
              className={INPUT_CLS + ' w-56! py-1.5! text-xs! no-print'}
              value={balQuery}
              onChange={(e) => setBalQuery(e.target.value)}
            />
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[740px] border-collapse text-xs">
              <thead>
                <tr className="border-b border-emerald-950/10 dark:border-white/10 text-left text-[10.5px] font-semibold uppercase tracking-wider text-gray-400">
                  <th className="py-2.5 px-2">Employee</th>
                  {db.types.filter((t) => t.active).map((t) => (
                    <th key={t.id} className="py-2.5 px-2">{t.name.replace(' Leave', '')}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-emerald-950/[0.06] dark:divide-white/[0.06]">
                {filteredBalanceUsers.map((u) => (
                  <tr key={u.id} className="hover:bg-[#f4f8f5] dark:hover:bg-white/[0.03]">
                    <td className="py-2.5 px-2">
                      <div className="flex items-center gap-2.5">
                        <Avatar name={u.name} photo={u.photo} size={28} fontSize={10} />
                        <div>
                          <div className="font-semibold text-gray-900 dark:text-gray-100">{u.name}</div>
                          <div className="text-[10.5px] text-gray-400">{u.dept} · {u.reg_number}</div>
                        </div>
                      </div>
                    </td>
                    {db.types.filter((t) => t.active).map((t) => {
                      if (!isTypeEligibleForUser(u, t)) {
                        return <td key={t.id} className="py-2.5 px-2 text-gray-300 dark:text-zinc-600">—</td>;
                      }
                      const b = balance(u.id, t.name, year);
                      return (
                        <td key={t.id} className="py-2.5 px-2 tabular-nums">
                          <strong className="text-gray-900 dark:text-gray-100">{b.remaining}/{b.ent}d</strong>
                          {b.pend > 0 ? <span className="text-amber-600 dark:text-amber-400 ml-1 text-[10.5px]">({b.pend}p)</span> : null}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      ) : (
        <>
          {/* Row 1: 4 Vibrant Botanical KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <div
              className="rounded-2xl p-4 text-white flex items-end justify-between gap-2 shadow-[0_6px_16px_rgba(22,94,62,0.18)]"
              style={{ background: 'linear-gradient(135deg, #1e7a52 0%, #165e3e 100%)' }}
            >
              <div className="min-w-0">
                <div className="text-[11px] font-semibold text-white/85">Approved Days ({year})</div>
                <div className="text-[24px] font-bold tracking-tight leading-tight tabular-nums mt-0.5">{ytdApprovedDays}d</div>
                <div className="text-[10.5px] text-white/80 mt-0.5">{yearApproved.length} requests YTD</div>
              </div>
              <svg viewBox="0 0 64 34" className="w-16 h-9 shrink-0 opacity-90" aria-hidden="true">
                <path d="M2 28 L16 20 L28 24 L44 10 L62 6" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
                <circle cx="62" cy="6" r="2.6" fill="#fff" />
              </svg>
            </div>

            <div
              className="rounded-2xl p-4 text-white flex items-end justify-between gap-2 shadow-[0_6px_16px_rgba(25,148,87,0.18)]"
              style={{ background: 'linear-gradient(135deg, #25b86f 0%, #199457 100%)' }}
            >
              <div className="min-w-0">
                <div className="text-[11px] font-semibold text-white/90">Active Staff</div>
                <div className="text-[24px] font-bold tracking-tight leading-tight tabular-nums mt-0.5">{scopedUsers.length}</div>
                <div className="text-[10.5px] text-white/85 mt-0.5">{deptSet.size} department{deptSet.size === 1 ? '' : 's'}</div>
              </div>
              <svg viewBox="0 0 64 34" className="w-16 h-9 shrink-0 opacity-90" aria-hidden="true">
                <path d="M2 26 Q18 22 30 17 T62 8 L62 32 L2 32 Z" fill="rgba(255,255,255,0.24)" />
                <path d="M2 26 Q18 22 30 17 T62 8" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" />
              </svg>
            </div>

            <div
              className="rounded-2xl p-4 text-white flex items-end justify-between gap-2 shadow-[0_6px_16px_rgba(217,155,8,0.2)]"
              style={{ background: 'linear-gradient(135deg, #f0b818 0%, #d99b08 100%)' }}
            >
              <div className="min-w-0">
                <div className="text-[11px] font-semibold text-white/95">Pending Queue ({year})</div>
                <div className="text-[24px] font-bold tracking-tight leading-tight tabular-nums mt-0.5">{ytdPendingDays}d</div>
                <div className="text-[10.5px] text-white/90 mt-0.5">{yearPending.length} open requests</div>
              </div>
              <svg viewBox="0 0 58 34" className="w-14 h-9 shrink-0 opacity-90" aria-hidden="true">
                {[14, 24, 18, 30, 22, 28].map((h, i) => (
                  <rect key={i} x={i * 9 + 2} y={34 - h} width="5.5" height={h} rx="2" fill="rgba(255,255,255,0.88)" />
                ))}
              </svg>
            </div>

            <div
              className="rounded-2xl p-4 text-white flex items-end justify-between gap-2 shadow-[0_6px_16px_rgba(15,132,121,0.18)]"
              style={{ background: 'linear-gradient(135deg, #17a89a 0%, #0f8479 100%)' }}
            >
              <div className="min-w-0">
                <div className="text-[11px] font-semibold text-white/90">Pool Remaining</div>
                <div className="text-[24px] font-bold tracking-tight leading-tight tabular-nums mt-0.5">{poolPct}%</div>
                <div className="text-[10.5px] text-white/85 mt-0.5">10 / 15 / 20d tiers</div>
              </div>
              <svg viewBox="0 0 64 34" className="w-16 h-9 shrink-0 opacity-90" aria-hidden="true">
                <path d="M2 10 L18 11 L34 10 L48 12 L62 11" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
                <circle cx="62" cy="11" r="2.6" fill="#fff" />
              </svg>
            </div>
          </div>

          {/* Row 2: Main 2-Column Visual Analytics */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
            <Card className="xl:col-span-8 flex flex-col justify-between gap-4">
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <h2 className="text-[14px] font-semibold text-gray-900 dark:text-gray-100 m-0">Leave Activity Analytics</h2>
                <div className="inline-flex rounded-lg border border-emerald-950/12 dark:border-white/12 overflow-hidden no-print">
                  {([
                    { key: 'month', label: monthLabel },
                    { key: 'quarter', label: quarterLabel },
                    { key: 'year', label: String(year) },
                  ] as const).map((tab) => (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => setPeriodKey(tab.key)}
                      className={`px-3 py-1 text-[11px] font-semibold uppercase transition-colors border-r last:border-r-0 border-emerald-950/10 dark:border-white/10 ${
                        periodKey === tab.key
                          ? 'bg-[#1b6546] text-white'
                          : 'bg-white dark:bg-transparent text-gray-600 dark:text-zinc-300 hover:bg-[#f4f8f5] dark:hover:bg-white/[0.05]'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-6">
                <div className="flex items-center gap-2.5">
                  <span className="w-9 h-9 rounded-full bg-[#1b6546] text-white grid place-items-center shrink-0">
                    <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M20 6L9 17l-5-5" />
                    </svg>
                  </span>
                  <div>
                    <div className="text-[11px] text-gray-400">Approved Days (selected)</div>
                    <div className="text-base font-bold text-gray-900 dark:text-gray-100 tabular-nums leading-tight">{periodApprovedDays} days</div>
                  </div>
                </div>

                <div className="flex items-center gap-2.5">
                  <span className="w-9 h-9 rounded-full bg-amber-500 text-white grid place-items-center shrink-0">
                    <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                      <circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" />
                    </svg>
                  </span>
                  <div>
                    <div className="text-[11px] text-gray-400">Pending Pipeline (selected)</div>
                    <div className="text-base font-bold text-gray-900 dark:text-gray-100 tabular-nums leading-tight">{periodPendingDays} days</div>
                  </div>
                </div>
              </div>

              <div className="w-full overflow-hidden">
                <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto block select-none" role="img" aria-label="Leave activity spline analytics">
                  <defs>
                    <linearGradient id="repApGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#1b6546" stopOpacity="0.22" />
                      <stop offset="100%" stopColor="#1b6546" stopOpacity="0.01" />
                    </linearGradient>
                    <linearGradient id="repPdGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#eab308" stopOpacity="0.18" />
                      <stop offset="100%" stopColor="#eab308" stopOpacity="0.01" />
                    </linearGradient>
                  </defs>

                  {[0, 0.5, 1].map((t, i) => {
                    const y = yBase - chartH * t;
                    const v = Math.round(maxY * t);
                    return (
                      <g key={i}>
                        <line x1={padL} y1={y} x2={W - padR} y2={y} className="stroke-emerald-950/[0.07] dark:stroke-white/[0.07]" strokeDasharray={i === 0 ? undefined : '3 3'} />
                        <text x={padL - 8} y={y + 3.5} textAnchor="end" className="fill-gray-400 text-[10px] tabular-nums">{v}d</text>
                      </g>
                    );
                  })}

                  <path d={pdArea} fill="url(#repPdGrad)" />
                  <path d={apArea} fill="url(#repApGrad)" />
                  <path d={pdPath} fill="none" stroke="#eab308" strokeWidth="2.2" strokeLinecap="round" />
                  <path d={apPath} fill="none" stroke="#1b6546" className="dark:stroke-emerald-400" strokeWidth="2.6" strokeLinecap="round" />

                  {apPts.map((pt, i) => (
                    <g key={'ap' + i}>
                      <circle cx={pt.x} cy={pt.y} r="3.6" fill="#fff" stroke="#1b6546" strokeWidth="2.2" />
                      {pt.v > 0 ? (
                        <g transform={`translate(${pt.x - 16}, ${Math.max(4, pt.y - 24)})`}>
                          <rect width="32" height="17" rx="8.5" fill="#1b6546" />
                          <text x="16" y="11.5" textAnchor="middle" className="fill-white text-[9.5px] font-semibold tabular-nums">{pt.v}d</text>
                        </g>
                      ) : null}
                    </g>
                  ))}

                  {pdPts.map((pt, i) => (
                    <g key={'pd' + i}>
                      <circle cx={pt.x} cy={pt.y} r="3.2" fill="#fff" stroke="#eab308" strokeWidth="2" />
                      {pt.v > 0 && Math.abs(pt.y - apPts[i].y) > 16 ? (
                        <g transform={`translate(${pt.x - 16}, ${Math.max(4, pt.y - 23)})`}>
                          <rect width="32" height="17" rx="8.5" fill="#d99b08" />
                          <text x="16" y="11.5" textAnchor="middle" className="fill-white text-[9.5px] font-semibold tabular-nums">{pt.v}d</text>
                        </g>
                      ) : null}
                    </g>
                  ))}

                  {labels.map((lb, i) => (
                    <text key={lb + i} x={padL + i * stepX} y={H - 6} textAnchor="middle" className="fill-gray-400 text-[10px] font-medium">
                      {lb}
                    </text>
                  ))}
                </svg>
              </div>
            </Card>

            <Card className="xl:col-span-4 flex flex-col justify-between gap-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-[14px] font-semibold text-gray-900 dark:text-gray-100 m-0">Leave Analytics</h2>
                <div className="inline-flex rounded-lg border border-emerald-950/12 dark:border-white/12 overflow-hidden no-print">
                  {(['type', 'dept'] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setPieMode(m)}
                      className={`px-2.5 py-1 text-[11px] font-semibold transition-colors border-r last:border-r-0 border-emerald-950/10 dark:border-white/10 ${
                        pieMode === m
                          ? 'bg-[#1b6546] text-white'
                          : 'bg-white dark:bg-transparent text-gray-600 dark:text-zinc-300 hover:bg-[#f4f8f5] dark:hover:bg-white/[0.05]'
                      }`}
                    >
                      {m === 'type' ? 'Type' : 'Dept'}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid place-items-center py-1">
                {slices.length ? (
                  <svg viewBox="0 0 180 180" className="w-[164px] h-[164px]" role="img" aria-label="Leave breakdown pie chart">
                    {slices.length === 1 ? (
                      <circle cx="90" cy="90" r="76" fill={slices[0].color} />
                    ) : (
                      slices.map((s) => (
                        <path
                          key={s.label}
                          d={pieSlicePath(90, 90, 76, s.start, s.end)}
                          fill={s.color}
                          stroke="#ffffff"
                          strokeWidth="2.5"
                          className="dark:stroke-[#171c1a]"
                        />
                      ))
                    )}
                  </svg>
                ) : (
                  <div className="py-10 text-xs text-gray-400">No leave data in scope.</div>
                )}
              </div>

              <div className="flex flex-col gap-3 pt-2 border-t border-emerald-950/[0.06] dark:border-white/[0.07]">
                {slices.map((s) => (
                  <div key={s.label} className="flex flex-col gap-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="inline-flex items-center gap-2 font-medium text-gray-800 dark:text-zinc-200 truncate">
                        <i className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: s.color }} />
                        <span className="truncate">{s.label}</span>
                      </span>
                      <span className="tabular-nums text-[11.5px]">
                        <strong className="text-gray-900 dark:text-gray-100">{s.days}d</strong>{' '}
                        <Badge tone="neutral" className="ml-1">{s.pct}%</Badge>
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-emerald-950/[0.07] dark:bg-white/[0.08] overflow-hidden">
                      <div className="h-full rounded-full transition-all" style={{ width: `${Math.max(6, s.pct)}%`, background: s.color }} />
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          </div>
        </>
      )}
    </section>
  );
}
