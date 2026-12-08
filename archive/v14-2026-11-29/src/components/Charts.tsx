import { useEffect, useRef, useState } from 'react';
import { toISO } from '../lib/dates.ts';
import type { Database } from '../store/types.ts';

/** Exact v13 weekly chart: canvas bars + line, hover tip, week selector, draw-in. */
export function WeeklyChart({ db }: { db: Database }): JSX.Element {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [week, setWeek] = useState<'This Week' | 'Last Week'>('This Week');
  const [hover, setHover] = useState(-1);
  const tipRef = useRef<HTMLDivElement>(null);

  const data = (() => {
    const labels = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
    const now = new Date();
    const monday = new Date(now);
    monday.setDate(now.getDate() - ((now.getDay() + 6) % 7));
    if (week === 'Last Week') monday.setDate(monday.getDate() - 7);
    const vals = labels.map((_, i) => {
      const d = new Date(monday);
      d.setDate(monday.getDate() + i);
      const s = toISO(d);
      return db.leaves.filter((l) => l.status === 'Approved' && l.start <= s && l.end >= s).length;
    });
    return { labels, vals, maxV: Math.max(8, ...vals), monday };
  })();

  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    const w = Math.max(260, c.parentElement ? c.parentElement.clientWidth : 300);
    const h = 190;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    c.width = Math.round(w * dpr);
    c.height = Math.round(h * dpr);
    const x = c.getContext('2d');
    if (!x) return;
    x.setTransform(dpr, 0, 0, dpr, 0, 0);
    let raf = 0;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const t0 = performance.now();
    const DUR = 650;
    const { labels, vals, maxV } = data;
    const draw = (p: number, hix: number): void => {
      const base = h - 30;
      x.clearRect(0, 0, w, h);
      x.strokeStyle = '#eef2ee';
      x.fillStyle = '#9aa9a1';
      x.font = '10px Inter';
      x.textAlign = 'right';
      for (let g = 0; g <= 8; g += 2) {
        const yy = base - (g / 8) * 130;
        x.beginPath();
        x.moveTo(22, yy);
        x.lineTo(w - 8, yy);
        x.stroke();
        x.fillText(String(g), 16, yy + 3);
      }
      const n = vals.length;
      const slot = (w - 46) / n;
      const bw = Math.min(30, slot * 0.55);
      vals.forEach((v, i) => {
        const bx = 30 + i * slot + (slot - bw) / 2;
        const bh = Math.max(0, (v / maxV) * 130 * p);
        x.fillStyle = i === hix ? '#159a7d' : i === 0 ? '#22bfa4' : '#e9e9e9';
        x.beginPath();
        if (x.roundRect) x.roundRect(bx, base - bh, bw, Math.max(bh, 0.5), [6, 6, 0, 0]);
        else x.rect(bx, base - bh, bw, Math.max(bh, 0.5));
        x.fill();
        x.fillStyle = i === hix ? '#1c2a24' : '#8a9a91';
        x.font = '11px Inter';
        x.textAlign = 'center';
        x.fillText(labels[i], bx + bw / 2, base + 16);
      });
      x.beginPath();
      vals.forEach((v, i) => {
        const px = 30 + i * slot + slot / 2;
        const py = base - (v / maxV) * 130 * p;
        if (i) x.lineTo(px, py);
        else x.moveTo(px, py);
      });
      x.strokeStyle = '#159a7d';
      x.lineWidth = 2;
      x.stroke();
      vals.forEach((v, i) => {
        x.beginPath();
        x.arc(30 + i * slot + slot / 2, base - (v / maxV) * 130 * p, 3.5, 0, 7);
        x.fillStyle = i === hix ? '#159a7d' : i === 0 ? '#1c2a24' : '#159a7d';
        x.fill();
      });
    };
    const step = (t: number): void => {
      const p = reduce ? 1 : Math.min(1, (t - t0) / DUR);
      draw(1 - Math.pow(1 - p, 3), hover);
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  });

  useEffect(() => {
    const tip = tipRef.current;
    if (!tip) return;
    const { labels: _l, vals, monday } = data;
    void _l;
    if (hover >= 0) {
      const d = new Date(monday);
      d.setDate(monday.getDate() + hover);
      tip.innerHTML = `<span class="muted">${d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'short' })}</span><br><strong>● ${vals[hover]} on leave</strong>`;
    } else {
      tip.innerHTML = `<span class="muted">${monday.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'short' })}</span><br><strong>● ${Math.max(...vals)} Employees</strong>`;
    }
  });

  const onMove = (e: React.MouseEvent): void => {
    const c = canvasRef.current;
    if (!c) return;
    const r = c.getBoundingClientRect();
    const n = data.vals.length;
    const slot = (r.width - 46) / n;
    const idx = Math.max(0, Math.min(n - 1, Math.floor((e.clientX - r.left - 30) / slot)));
    setHover(idx);
  };

  return (
    <>
      <div className="row">
        <h2>Leave Overview</h2>
        <select className="sel" id="weekSel" value={week} onChange={(e) => setWeek(e.target.value as 'This Week' | 'Last Week')}>
          <option>This Week</option>
          <option>Last Week</option>
        </select>
      </div>
      <div style={{ position: 'relative' }}>
        <div
          id="chartTip"
          ref={tipRef}
          style={{ position: 'absolute', left: 12, top: 16, background: '#fff', boxShadow: '0 4px 14px rgba(0,0,0,.12)', borderRadius: 8, padding: '7px 9px', fontSize: 11, zIndex: 2 }}
        />
        <canvas
          id="chart"
          ref={canvasRef}
          width={300}
          height={190}
          style={{ marginTop: 8, width: '100%', height: 'auto' }}
          onMouseMove={onMove}
          onMouseLeave={() => setHover(-1)}
        />
      </div>
    </>
  );
}

/** Exact v13 donut: canvas ring per type, total + Employees center. */
export function Donut({
  total,
  slices,
}: {
  total: number;
  slices: Array<{ name: string; value: number; color: string }>;
}): JSX.Element {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    let ang = -Math.PI / 2;
    ctx.clearRect(0, 0, 168, 168);
    if (!total) {
      ctx.beginPath();
      ctx.arc(84, 84, 70, 0, 7);
      ctx.strokeStyle = '#e5e7eb';
      ctx.lineWidth = 20;
      ctx.stroke();
    }
    slices.forEach((t) => {
      const v = total ? (t.value / total) * Math.PI * 2 : 0;
      if (v > 0) {
        ctx.beginPath();
        ctx.arc(84, 84, 70, ang, ang + v);
        ctx.strokeStyle = t.color;
        ctx.lineWidth = 20;
        ctx.stroke();
      }
      ang += v;
    });
    ctx.fillStyle = '#1c2a24';
    ctx.font = '800 30px Inter';
    ctx.textAlign = 'center';
    ctx.fillText(String(total), 84, 90);
    ctx.font = '500 11px Inter';
    ctx.fillStyle = '#8a9a91';
    ctx.fillText('Employees', 84, 108);
  });

  return (
    <div className="donut-wrap">
      <canvas ref={ref} width={168} height={168} style={{ width: 168 }} />
    </div>
  );
}
