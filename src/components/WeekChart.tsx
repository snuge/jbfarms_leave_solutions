import { useMemo, useState } from 'react';
import { iso } from '../lib/core';
import { approvedOn, useDb } from '../lib/db';
import { Badge, SELECT_CLS } from './ui';

export function WeekChart({ week, setWeek }: { week: string; setWeek: (w: string) => void }) {
  const db = useDb();
  const [hover, setHover] = useState<number | null>(null);
  const labels = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

  const { dates, approvedVals, pendingVals } = useMemo(() => {
    const now = new Date();
    const mon = new Date(now);
    mon.setDate(now.getDate() - ((now.getDay() + 6) % 7));
    if (week === 'Last Week') mon.setDate(mon.getDate() - 7);
    const ds = labels.map((_, i) => {
      const d = new Date(mon);
      d.setDate(mon.getDate() + i);
      return d;
    });
    const app = ds.map((d) => approvedOn(iso(d)).length);
    const pen = ds.map((d) => {
      const s = iso(d);
      return db.leaves.filter((l) => l.status === 'Pending' && l.start <= s && l.end >= s).length;
    });
    return { dates: ds, approvedVals: app, pendingVals: pen };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [week, db]);

  const totalApproved = approvedVals.reduce((a, b) => a + b, 0);
  const totalPending = pendingVals.reduce((a, b) => a + b, 0);
  const maxV = Math.max(4, ...approvedVals, ...pendingVals);

  const W = 520;
  const H = 190;
  const padL = 28;
  const padR = 14;
  const padT = 18;
  const padB = 28;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const pts = (arr: number[]) =>
    arr.map((v, i) => ({
      x: padL + (i / (arr.length - 1)) * plotW,
      y: padT + plotH - (v / maxV) * plotH,
      v,
    }));

  const smoothPath = (points: { x: number; y: number }[]) => {
    if (!points.length) return '';
    let d = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
    for (let i = 0; i < points.length - 1; i++) {
      const p0 = points[i];
      const p1 = points[i + 1];
      const cx = ((p0.x + p1.x) / 2).toFixed(1);
      d += ` C ${cx} ${p0.y.toFixed(1)}, ${cx} ${p1.y.toFixed(1)}, ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`;
    }
    return d;
  };

  const aPts = pts(approvedVals);
  const pPts = pts(pendingVals);
  const aLine = smoothPath(aPts);
  const pLine = smoothPath(pPts);
  const aArea = `${aLine} L ${aPts[aPts.length - 1].x.toFixed(1)} ${(padT + plotH).toFixed(1)} L ${aPts[0].x.toFixed(1)} ${(padT + plotH).toFixed(1)} Z`;

  const hi = hover ?? Math.max(0, approvedVals.indexOf(Math.max(...approvedVals)));
  const hiPt = aPts[hi];
  const hiDate = dates[hi];

  return (
    <div className="flex flex-col h-full justify-between">
      <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
        <div>
          <h2 className="text-sm font-semibold text-gray-900 dark:text-gray-100 m-0">Leave &amp; Requests Trend</h2>
          <p className="text-xs text-gray-500 dark:text-zinc-400 mt-0.5 mb-0">Approved absences vs pending requests across the week</p>
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <div>
            <div className="text-[11px] text-gray-400 flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-emerald-600" />Approved
            </div>
            <div className="text-lg font-semibold text-gray-900 dark:text-gray-100 flex items-center gap-1.5 tabular-nums">
              {totalApproved} <Badge tone="green">days</Badge>
            </div>
          </div>
          <div>
            <div className="text-[11px] text-gray-400 flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-gray-400" />Pending
            </div>
            <div className="text-lg font-semibold text-gray-900 dark:text-gray-100 flex items-center gap-1.5 tabular-nums">
              {totalPending} <Badge tone="neutral">days</Badge>
            </div>
          </div>
          <select className={SELECT_CLS} value={week} onChange={(e) => setWeek(e.target.value)} aria-label="Select week">
            <option>This Week</option>
            <option>Last Week</option>
          </select>
        </div>
      </div>

      <div className="relative">
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-[190px] block overflow-visible" role="img" aria-label="Weekly leave trend">
          <defs>
            <linearGradient id="skyGreenGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#16a34a" stopOpacity="0.18" />
              <stop offset="100%" stopColor="#16a34a" stopOpacity="0" />
            </linearGradient>
          </defs>

          {[0, 0.25, 0.5, 0.75, 1].map((r, i) => {
            const y = padT + plotH * (1 - r);
            const val = Math.round(maxV * r);
            return (
              <g key={i}>
                <line x1={padL} y1={y} x2={W - padR} y2={y} className="stroke-gray-200 dark:stroke-zinc-800" strokeDasharray={i === 0 ? undefined : '3 3'} />
                <text x={padL - 8} y={y + 3.5} textAnchor="end" fontSize="10" className="fill-gray-400 dark:fill-zinc-500">{val}</text>
              </g>
            );
          })}

          <path d={pLine} fill="none" className="stroke-gray-300 dark:stroke-zinc-600" strokeWidth="1.75" />
          <path d={aArea} fill="url(#skyGreenGrad)" />
          <path d={aLine} fill="none" stroke="#16a34a" strokeWidth="2.2" strokeLinecap="round" />

          {hiPt ? (
            <line x1={hiPt.x} y1={padT} x2={hiPt.x} y2={padT + plotH} stroke="#16a34a" strokeOpacity="0.28" strokeDasharray="3 3" />
          ) : null}

          {aPts.map((pt, i) => {
            const active = i === hi;
            const colW = plotW / labels.length;
            return (
              <g
                key={labels[i]}
                className="cursor-pointer"
                onMouseEnter={() => setHover(i)}
                onMouseLeave={() => setHover(null)}
              >
                <rect x={pt.x - colW / 2} y={padT} width={colW} height={plotH + padB} fill="transparent" />
                {active ? (
                  <>
                    <circle cx={pt.x} cy={pt.y} r="6.5" fill="#16a34a" fillOpacity="0.2" />
                    <circle cx={pt.x} cy={pt.y} r="3.5" fill="#16a34a" className="stroke-white dark:stroke-[#181a1d]" strokeWidth="1.8" />
                  </>
                ) : null}
                {active ? <rect x={pt.x - 16} y={H - 20} width="32" height="17" rx="5" className="fill-gray-900 dark:fill-gray-100" /> : null}
                <text
                  x={pt.x}
                  y={H - 8}
                  textAnchor="middle"
                  fontSize="10.5"
                  fontWeight={active ? 600 : 500}
                  className={active ? 'fill-white dark:fill-gray-900' : 'fill-gray-400 dark:fill-zinc-500'}
                >
                  {labels[i]}
                </text>
              </g>
            );
          })}
        </svg>

        {hiDate && hiPt ? (
          <div
            style={{
              left: `${Math.min(74, Math.max(10, (hiPt.x / W) * 100))}%`,
              top: `${Math.max(4, (hiPt.y / H) * 100 - 16)}%`,
            }}
            className="absolute -translate-x-1/2 -translate-y-full pointer-events-none z-10 rounded-xl border border-gray-200 dark:border-zinc-700 bg-white dark:bg-[#181a1d] px-2.5 py-1.5 shadow-md text-[11px] whitespace-nowrap"
          >
            <div className="text-gray-400">{hiDate.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}</div>
            <div className="font-semibold text-gray-900 dark:text-gray-100">{approvedVals[hi]} approved · {pendingVals[hi]} pending</div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
