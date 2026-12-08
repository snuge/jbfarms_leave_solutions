// Port of js/charts.js — dashboard leave-overview chart data + canvas drawing.
// Targets a canvas element passed by the React component; animation loop kept.
import { iso } from './dates';
import type { DB } from './types';

export interface WeekData {
  labels: string[];
  vals: number[];
  maxV: number;
  monday: Date;
}

export function weekData(db: DB, weekSel: 'This Week' | 'Last Week'): WeekData {
  const labels = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
  const now = new Date();
  const monday = new Date(now);
  monday.setDate(now.getDate() - ((now.getDay() + 6) % 7));
  if (weekSel === 'Last Week') monday.setDate(monday.getDate() - 7);
  const vals = labels.map((_, i) => {
    const d = new Date(monday);
    d.setDate(monday.getDate() + i);
    const s = iso(d);
    return db.leaves.filter((l) => l.status === 'Approved' && l.start <= s && l.end >= s).length;
  });
  return { labels, vals, maxV: Math.max(8, ...vals), monday };
}

export function approvedOn(db: DB, s: string) {
  return db.leaves.filter((l) => l.status === 'Approved' && l.start <= s && l.end >= s);
}

interface Ctx2D {
  x: CanvasRenderingContext2D;
  w: number;
  h: number;
}

function chartCtx(c: HTMLCanvasElement): Ctx2D {
  const w = Math.max(260, c.parentElement ? c.parentElement.clientWidth : 300);
  const h = 190;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  c.width = Math.round(w * dpr);
  c.height = Math.round(h * dpr);
  const x = c.getContext('2d')!;
  x.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { x, w, h };
}

export function drawChart(c: HTMLCanvasElement, data: WeekData, p: number, hi: number): void {
  const { labels, vals, maxV, monday } = data;
  const { x, w, h } = chartCtx(c);
  const base = h - 30;
  x.clearRect(0, 0, w, h);
  x.strokeStyle = '#eef2ee';
  x.fillStyle = '#9aa9a1';
  x.font = '10px Inter';
  x.textAlign = 'right';
  for (let g = 0; g <= 8; g += 2) {
    const y = base - (g / 8) * 130;
    x.beginPath();
    x.moveTo(22, y);
    x.lineTo(w - 8, y);
    x.stroke();
    x.fillText(String(g), 16, y + 3);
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
    const py = base - ((v / maxV) * 130 * p);
    if (i) x.lineTo(px, py);
    else x.moveTo(px, py);
  });
  x.strokeStyle = '#159a7d';
  x.lineWidth = 2;
  x.stroke();
  vals.forEach((v, i) => {
    x.beginPath();
    x.arc(30 + i * slot + slot / 2, base - ((v / maxV) * 130 * p), 3.5, 0, 7);
    x.fillStyle = i === hi ? '#159a7d' : i === 0 ? '#1c2a24' : '#159a7d';
    x.fill();
  });
  void monday;
}

export function chartTipHTML(data: WeekData, hi: number): string {
  const { vals, monday } = data;
  if (hi >= 0) {
    const d = new Date(monday);
    d.setDate(monday.getDate() + hi);
    return `<span class="muted">${d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'short' })}</span><br><strong>● ${vals[hi]} on leave</strong>`;
  }
  return `<span class="muted">${monday.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'short' })}</span><br><strong>● ${Math.max(...vals)} Employees</strong>`;
}
