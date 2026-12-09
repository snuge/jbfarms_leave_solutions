import { useMemo, useState } from 'react';
import { iso } from '../lib/core';
import { approvedOn, useDb } from '../lib/db';

// Skymetrics-inspired smooth dual-line area chart for weekly leave activity.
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
    <div className="sky-chart">
      <div className="sky-chart-head">
        <div>
          <h2>Leave &amp; Requests Trend</h2>
          <p className="muted" style={{ margin: '3px 0 0' }}>Approved absences vs pending requests across the week</p>
        </div>
        <div className="sky-chart-metrics">
          <div className="sky-cm">
            <span className="sky-cm-lab"><i className="dot" style={{ background: '#16a34a' }} />Approved</span>
            <div className="sky-cm-val">{totalApproved} <span className="sky-badge green">days</span></div>
          </div>
          <div className="sky-cm">
            <span className="sky-cm-lab"><i className="dot" style={{ background: '#9ca3af' }} />Pending</span>
            <div className="sky-cm-val">{totalPending} <span className="sky-badge neutral">days</span></div>
          </div>
          <select className="sel" value={week} onChange={(e) => setWeek(e.target.value)} aria-label="Select week">
            <option>This Week</option>
            <option>Last Week</option>
          </select>
        </div>
      </div>

      <div className="sky-svg-wrap" style={{ position: 'relative' }}>
        <svg viewBox={`0 0 ${W} ${H}`} className="sky-line-svg" role="img" aria-label="Weekly leave trend">
          <defs>
            <linearGradient id="skyGreenGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#22c55e" stopOpacity="0.18" />
              <stop offset="100%" stopColor="#22c55e" stopOpacity="0.0" />
            </linearGradient>
          </defs>

          {[0, 0.25, 0.5, 0.75, 1].map((r, i) => {
            const y = padT + plotH * (1 - r);
            const val = Math.round(maxV * r);
            return (
              <g key={i}>
                <line x1={padL} y1={y} x2={W - padR} y2={y} stroke="var(--line)" strokeDasharray={i === 0 ? undefined : '3 3'} />
                <text x={padL - 8} y={y + 3.5} textAnchor="end" fontSize="10" fill="var(--mut2)">{val}</text>
              </g>
            );
          })}

          {/* Pending secondary curve */}
          <path d={pLine} fill="none" stroke="var(--mut2)" strokeOpacity="0.45" strokeWidth="1.75" />

          {/* Approved area + curve */}
          <path d={aArea} fill="url(#skyGreenGrad)" />
          <path d={aLine} fill="none" stroke="#16a34a" strokeWidth="2.2" strokeLinecap="round" />

          {/* Vertical guide on hovered/active day */}
          {hiPt ? (
            <line x1={hiPt.x} y1={padT} x2={hiPt.x} y2={padT + plotH} stroke="#16a34a" strokeOpacity="0.25" strokeDasharray="3 3" />
          ) : null}

          {/* Hover hit columns + points + X labels */}
          {aPts.map((pt, i) => {
            const active = i === hi;
            const colW = plotW / labels.length;
            return (
              <g
                key={labels[i]}
                style={{ cursor: 'pointer' }}
                onMouseEnter={() => setHover(i)}
                onMouseLeave={() => setHover(null)}
              >
                <rect x={pt.x - colW / 2} y={padT} width={colW} height={plotH + padB} fill="transparent" />
                {active ? (
                  <>
                    <circle cx={pt.x} cy={pt.y} r="6.5" fill="#22c55e" fillOpacity="0.22" />
                    <circle cx={pt.x} cy={pt.y} r="3.5" fill="#16a34a" stroke="var(--card)" strokeWidth="1.8" />
                  </>
                ) : null}
                {active ? (
                  <rect x={pt.x - 16} y={H - 20} width="32" height="17" rx="5" fill="var(--ink)" />
                ) : null}
                <text
                  x={pt.x}
                  y={H - 8}
                  textAnchor="middle"
                  fontSize="10.5"
                  fontWeight={active ? 600 : 500}
                  fill={active ? 'var(--card)' : 'var(--mut2)'}
                >
                  {labels[i]}
                </text>
              </g>
            );
          })}
        </svg>

        {hiDate && hiPt ? (
          <div
            className="sky-tooltip"
            style={{
              left: `${Math.min(72, Math.max(8, (hiPt.x / W) * 100))}%`,
              top: `${Math.max(6, (hiPt.y / H) * 100 - 16)}%`,
            }}
          >
            <span className="muted">{hiDate.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}</span>
            <strong>{approvedVals[hi]} approved · {pendingVals[hi]} pending</strong>
          </div>
        ) : null}
      </div>
    </div>
  );
}
