import { useEffect, useMemo, useRef, useState } from 'react';
import { iso } from '../lib/core';
import { approvedOn, useDb } from '../lib/db';

// Weekly approved-leave column chart with clean hover readout.
export function WeekChart({ week, setWeek }: { week: string; setWeek: (w: string) => void }) {
  const db = useDb();
  const ref = useRef<HTMLCanvasElement>(null);
  const [hover, setHover] = useState(-1);
  const labels = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];

  const { dates, vals } = useMemo(() => {
    void db;
    const now = new Date();
    const mon = new Date(now);
    mon.setDate(now.getDate() - ((now.getDay() + 6) % 7));
    if (week === 'Last Week') mon.setDate(mon.getDate() - 7);
    const ds = labels.map((_, i) => {
      const d = new Date(mon);
      d.setDate(mon.getDate() + i);
      return d;
    });
    const vs = ds.map((d) => approvedOn(iso(d)).length);
    return { dates: ds, vals: vs };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [week, db]);

  const maxV = Math.max(4, Math.ceil(Math.max(...vals, 4) / 2) * 2);
  const peak = Math.max(...vals);
  const activeIdx = hover >= 0 ? hover : vals.indexOf(peak);
  const activeDate = dates[Math.max(0, activeIdx)];
  const activeCount = vals[Math.max(0, activeIdx)] ?? 0;

  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const w = Math.max(280, c.parentElement ? c.parentElement.clientWidth : 400);
    const h = 210;
    const dpr = Math.min(2, devicePixelRatio || 1);
    c.width = Math.round(w * dpr);
    c.height = Math.round(h * dpr);
    const x = c.getContext('2d');
    if (!x) return;
    x.setTransform(dpr, 0, 0, dpr, 0, 0);

    const padTop = 16;
    const base = h - 30;
    const plotH = base - padTop;
    x.clearRect(0, 0, w, h);

    // Subtle horizontal gridlines
    x.strokeStyle = '#edf2ef';
    x.fillStyle = '#8a9a91';
    x.font = '500 11px Inter, system-ui, sans-serif';
    x.textAlign = 'right';
    const steps = 4;
    for (let s = 0; s <= steps; s++) {
      const val = Math.round((maxV / steps) * s);
      const yy = base - (s / steps) * plotH;
      x.beginPath();
      x.moveTo(28, yy);
      x.lineTo(w - 10, yy);
      x.stroke();
      x.fillText(String(val), 20, yy + 4);
    }

    const n = vals.length;
    const slot = (w - 48) / n;
    const bw = Math.min(44, slot * 0.48);

    // Bars
    vals.forEach((v, i) => {
      const bx = 34 + i * slot + (slot - bw) / 2;
      const bh = Math.max(4, (v / maxV) * plotH);
      const isHi = i === hover || (hover < 0 && i === activeIdx && v > 0);
      if (isHi) {
        const grad = x.createLinearGradient(0, base - bh, 0, base);
        grad.addColorStop(0, '#046a38');
        grad.addColorStop(1, '#159a7d');
        x.fillStyle = grad;
      } else {
        x.fillStyle = v > 0 ? '#cfe6dc' : '#eef3f0';
      }
      x.beginPath();
      if (x.roundRect) x.roundRect(bx, base - bh, bw, bh, [8, 8, 2, 2]);
      else x.rect(bx, base - bh, bw, bh);
      x.fill();

      // Day label
      x.fillStyle = isHi ? '#0b4d36' : '#7b8c83';
      x.font = isHi ? '700 11.5px Inter, system-ui, sans-serif' : '500 11.5px Inter, system-ui, sans-serif';
      x.textAlign = 'center';
      x.fillText(labels[i], bx + bw / 2, base + 18);
    });

    // Smooth trend line
    x.beginPath();
    vals.forEach((v, i) => {
      const px = 34 + i * slot + slot / 2;
      const py = base - (v / maxV) * plotH;
      if (i) x.lineTo(px, py);
      else x.moveTo(px, py);
    });
    x.strokeStyle = '#80c324';
    x.lineWidth = 2.2;
    x.stroke();

    // Points
    vals.forEach((v, i) => {
      const px = 34 + i * slot + slot / 2;
      const py = base - (v / maxV) * plotH;
      x.beginPath();
      x.arc(px, py, i === hover ? 5 : 3.5, 0, Math.PI * 2);
      x.fillStyle = '#ffffff';
      x.fill();
      x.lineWidth = 2.2;
      x.strokeStyle = i === hover ? '#046a38' : '#80c324';
      x.stroke();
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vals, hover, maxV, activeIdx]);

  return (
    <div className="week-chart">
      <div className="row" style={{ marginBottom: 12, flexWrap: 'wrap', gap: 10 }}>
        <div>
          <h2>Leave Overview</h2>
          <p className="muted" style={{ margin: '2px 0 0' }}>
            {activeDate ? activeDate.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'short' }) : ''}{' '}
            · <strong style={{ color: 'var(--deep)' }}>{activeCount}</strong> on leave
          </p>
        </div>
        <select className="sel" value={week} onChange={(e) => setWeek(e.target.value)} aria-label="Select week">
          <option>This Week</option>
          <option>Last Week</option>
        </select>
      </div>
      <canvas
        ref={ref}
        width={420}
        height={210}
        style={{ width: '100%', height: 210, cursor: 'crosshair' }}
        onMouseMove={(e) => {
          const c = ref.current;
          if (!c) return;
          const r = c.getBoundingClientRect();
          const slot = (r.width - 48) / vals.length;
          const idx = Math.max(0, Math.min(vals.length - 1, Math.floor((e.clientX - r.left - 34) / slot)));
          setHover(idx);
        }}
        onMouseLeave={() => setHover(-1)}
      />
    </div>
  );
}
