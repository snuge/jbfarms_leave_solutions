import { useEffect, useRef, useState } from 'react';
import { iso } from '../lib/core';
import { approvedOn } from '../lib/db';

// Weekly approved-leave column chart with hover tooltip, like the base version.
export function WeekChart({ week, setWeek }: { week: string; setWeek: (w: string) => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState(-1);
  const labels = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];

  const monday = (() => {
    const now = new Date();
    const d = new Date(now);
    d.setDate(now.getDate() - ((now.getDay() + 6) % 7));
    if (week === 'Last Week') d.setDate(d.getDate() - 7);
    return d;
  })();
  const vals = labels.map((_, i) => {
    const d = new Date(monday);
    d.setDate(monday.getDate() + i);
    const s = iso(d);
    return approvedOn(s).length;
  });
  const maxV = Math.max(8, ...vals);
  const hi = hover;

  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let raf = 0;
    const t0 = performance.now();
    const DUR = 650;
    const draw = (p: number) => {
      const w = Math.max(260, c.parentElement ? c.parentElement.clientWidth : 300);
      const h = 190;
      const dpr = Math.min(2, devicePixelRatio || 1);
      c.width = Math.round(w * dpr);
      c.height = Math.round(h * dpr);
      const x = c.getContext('2d');
      if (!x) return;
      x.setTransform(dpr, 0, 0, dpr, 0, 0);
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
        x.fillStyle = i === hi ? '#159a7d' : i === 0 ? '#22bfa4' : '#e9e9e9';
        x.beginPath();
        if (x.roundRect) x.roundRect(bx, base - bh, bw, Math.max(bh, 0.5), [6, 6, 0, 0]);
        else x.rect(bx, base - bh, bw, Math.max(bh, 0.5));
        x.fill();
        x.fillStyle = i === hi ? '#1c2a24' : '#8a9a91';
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
        x.fillStyle = i === hi ? '#159a7d' : i === 0 ? '#1c2a24' : '#159a7d';
        x.fill();
      });
    };
    const step = (t: number) => {
      const p = reduce ? 1 : Math.min(1, (t - t0) / DUR);
      draw(1 - Math.pow(1 - p, 3));
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [week, JSON.stringify(vals), hi]);

  useEffect(() => {
    const tip = tipRef.current;
    if (!tip) return;
    if (hi >= 0) {
      const d = new Date(monday);
      d.setDate(monday.getDate() + hi);
      tip.innerHTML = `<span class="muted">${d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'short' })}</span><br><strong>● ${vals[hi]} on leave</strong>`;
    } else {
      tip.innerHTML = `<span class="muted">${monday.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'short' })}</span><br><strong>● ${Math.max(...vals)} Employees</strong>`;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hi, week]);

  return (
    <>
      <div className="row">
        <h2>Leave Overview</h2>
        <select className="sel" value={week} onChange={(e) => setWeek(e.target.value)}>
          <option>This Week</option>
          <option>Last Week</option>
        </select>
      </div>
      <div style={{ position: 'relative' }}>
        <div ref={tipRef} style={{ position: 'absolute', left: 12, top: 16, background: '#fff', boxShadow: '0 4px 14px rgba(0,0,0,.12)', borderRadius: 8, padding: '7px 9px', fontSize: 11, zIndex: 2 }} />
        <canvas
          ref={ref} width={300} height={190} style={{ marginTop: 8 }}
          onMouseMove={(e) => {
            const c = ref.current;
            if (!c) return;
            const r = c.getBoundingClientRect();
            const slot = (r.width - 46) / vals.length;
            const idx = Math.max(0, Math.min(vals.length - 1, Math.floor((e.clientX - r.left - 30) / slot)));
            setHover(idx);
          }}
          onMouseLeave={() => setHover(-1)}
        />
      </div>
    </>
  );
}
