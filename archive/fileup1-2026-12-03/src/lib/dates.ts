// Port of the DB-free helpers in js/utils.js — dates, formatting, escaping.
export function iso(d: Date | string): string {
  const x = d instanceof Date ? d : new Date(d);
  return (
    x.getFullYear() +
    '-' +
    String(x.getMonth() + 1).padStart(2, '0') +
    '-' +
    String(x.getDate()).padStart(2, '0')
  );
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
  return new Date(s + 'T00:00').toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

const ESC_MAP: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

export function esc(s: unknown): string {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ESC_MAP[c]);
}

/** Escape haystack HTML while wrapping a case-insensitive needle match in <mark>. */
export function escMark(hay: unknown, needle: string): string {
  const text = String(hay == null ? '' : hay);
  const n = String(needle || '').toLowerCase();
  if (!n) return esc(text);
  const i = text.toLowerCase().indexOf(n);
  if (i < 0) return esc(text);
  return esc(text.slice(0, i)) + '<mark>' + esc(text.slice(i, i + n.length)) + '</mark>' + esc(text.slice(i + n.length));
}

export function ordPart(s: string): string {
  const d = new Date(s + 'T00:00');
  const n = d.getDate();
  const v = n % 100;
  const suf = v >= 11 && v <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[n % 10] || 'th';
  return n + suf + ' ' + d.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
}

export function longOrd(s: string): string {
  const d = new Date(s + 'T00:00');
  return d.toLocaleDateString('en-GB', { weekday: 'long' }) + ', ' + ordPart(s);
}
