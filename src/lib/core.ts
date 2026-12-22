// Pure helpers ported from js/v13.js and js/utils.js. No DOM, no store access.
import { ANNUAL_NOTICE_DAYS } from './config';

export function normalizeReg(s: unknown): string {
  return String(s ?? '').trim().toUpperCase().replace(/\s+/g, '');
}

export function isValidReg(s: unknown): boolean {
  return /^JB\d{2,6}$/.test(normalizeReg(s));
}

export function regForId(id: number): string {
  return 'JB' + String(1000 + (+id || 0));
}

export function nextAvailableRegNumber(existingRegs: Array<string | undefined | null>): string {
  let maxNum = 1000;
  for (const raw of existingRegs) {
    const m = /^JB(\d+)$/.exec(normalizeReg(raw));
    if (m) maxNum = Math.max(maxNum, Number(m[1]));
  }
  return 'JB' + String(maxNum + 1);
}

export function computeBalance(entitlement: number, approvedUsed: number, pending: number) {
  const ent = Math.max(0, +entitlement || 0);
  const ap = Math.max(0, +approvedUsed || 0);
  const pe = Math.max(0, +pending || 0);
  return { entitlement: ent, approvedUsed: ap, pending: pe, remaining: Math.max(0, ent - ap - pe) };
}

export function shaHex(str: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  const s = String(str);
  for (let i = 0; i < s.length; i++) {
    h1 = (Math.imul(h1 ^ s.charCodeAt(i), 16777619)) >>> 0;
    h2 = (Math.imul(h2 + s.charCodeAt(i), 31)) >>> 0;
  }
  return ('0000000' + h1.toString(16)).slice(-8) + ('0000000' + h2.toString(16)).slice(-8);
}

export function hashPassword(pw: string): string {
  return shaHex('v13$' + String(pw));
}

export function ledgerHash(prev: string, payload: string): string {
  return shaHex(String(prev || 'GENESIS') + '|' + payload);
}

export function personHue(id: number): number {
  return Math.round((Math.abs(+id || 0) * 137.508) % 360);
}

export function personColor(id: number): string {
  return `hsl(${personHue(id)}, 55%, 42%)`;
}

// --- dates & text ---

export function iso(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function todayISO(): string {
  return iso(new Date());
}

export function offset(n: number): string {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return iso(d);
}

export function fmt(s: string): string {
  if (!s) return '—';
  return new Date(s + 'T00:00').toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function esc(s: unknown): string {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));
}

export function initials(n: string): string {
  return n.split(' ').filter(Boolean).map((x) => x[0]).join('').slice(0, 2).toUpperCase();
}

export function period(l: { start: string; end: string }): string {
  if (l.start === l.end) return fmt(l.start);
  const a = new Date(l.start + 'T00:00');
  const b = new Date(l.end + 'T00:00');
  if (a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth()) {
    return `${a.toLocaleDateString('en-GB', { day: '2-digit' })}–${fmt(l.end)}`;
  }
  if (a.getFullYear() === b.getFullYear()) {
    return `${a.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' })} – ${fmt(l.end)}`;
  }
  return `${fmt(l.start)} – ${fmt(l.end)}`;
}

export function ordPart(s: string): string {
  const d = new Date(s + 'T00:00');
  const n = d.getDate();
  const v = n % 100;
  const suf = v >= 11 && v <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[n % 10] || 'th';
  return n + suf + ' ' + d.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
}

export function longOrd(s: string): string {
  return new Date(s + 'T00:00').toLocaleDateString('en-GB', { weekday: 'long' }) + ', ' + ordPart(s);
}

export const STEP_LABEL: Record<string, string> = {
  SUPERVISOR: 'Supervisor',
  MANAGER: 'Manager',
  HR_MANAGER: 'HR Manager',
  GM: 'General Manager',
  CANCELLED: 'Cancelled',
};
export const stepLabel = (s: string): string => STEP_LABEL[s] || s;

export const STATUS_LABEL: Record<string, string> = {
  Pending: 'Pending',
  Approved: 'Approved',
  Rejected: 'Rejected',
  Cancelled: 'Cancelled',
};
export const statusLabel = (s: string): string => STATUS_LABEL[s] || s;

export function whoLabel(u: { name: string; title?: string } | null | undefined): string {
  return u ? `${u.name}${u.title ? ` (${u.title})` : ''}` : '';
}

export function annualNotice(startISO: string, typeKey: string, noticeDays = ANNUAL_NOTICE_DAYS): string {
  if (typeKey !== 'annual' || !startISO) return '';
  const t = todayISO();
  if (startISO < t) return '';
  const days = Math.round((new Date(startISO + 'T00:00').getTime() - new Date(t + 'T00:00').getTime()) / 86400000);
  if (days < noticeDays) {
    return `Handbook asks for ${noticeDays} days' notice for Annual Leave (non-blocking).`;
  }
  return '';
}

export function csvDownload(rows: string[][], filename: string) {
  const lines = rows.map((r) => r.map((v) => '"' + String(v ?? '').replace(/"/g, '""') + '"').join(','));
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/csv' }));
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
