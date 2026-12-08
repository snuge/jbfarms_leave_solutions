/** Date + working-day helpers. Sundays, Security-only Saturdays, holidays are off. */

export function toISO(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function todayISO(): string {
  return toISO(new Date());
}

export function offsetISO(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return toISO(d);
}

export function formatDate(iso: string): string {
  return new Date(`${iso}T00:00`).toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function periodLabel(start: string, end: string): string {
  if (start === end) return formatDate(start);
  const day = new Date(`${start}T00:00`).toLocaleDateString('en-GB', { day: '2-digit' });
  return `${day}–${formatDate(end)}`;
}

function parseDay(iso: string): Date {
  return new Date(`${iso}T00:00`);
}

export function isWorkday(iso: string, dept: string | undefined, holidays: Set<string>): boolean {
  const day = parseDay(iso).getDay();
  if (day === 0) return false;
  if (dept !== 'Security' && day === 6) return false;
  return !holidays.has(iso);
}

export function countWorkingDays(
  start: string,
  end: string,
  dept: string | undefined,
  holidays: Set<string>,
): number {
  let count = 0;
  const d = parseDay(start);
  const last = parseDay(end);
  while (d <= last) {
    if (isWorkday(toISO(d), dept, holidays)) count++;
    d.setDate(d.getDate() + 1);
  }
  return count;
}

/** Central day-count rule: N working days starting on startISO (inclusive). */
export function leaveEnd(
  startISO: string,
  days: number,
  dept: string | undefined,
  holidays: Set<string>,
): string {
  const d = parseDay(startISO);
  let counted = 0;
  for (let i = 0; i < 732 && counted < days; i++) {
    if (isWorkday(toISO(d), dept, holidays)) {
      counted++;
      if (counted === days) return toISO(d);
    }
    d.setDate(d.getDate() + 1);
  }
  return toISO(d);
}

export function monthsOfService(dateJoined: string | undefined, now = new Date()): number {
  if (!dateJoined) return 0;
  const a = new Date(dateJoined);
  return (now.getFullYear() - a.getFullYear()) * 12 + (now.getMonth() - a.getMonth());
}

export function escapeHtml(input: unknown): string {
  return String(input ?? '').replace(/[&<>"']/g, (c) => {
    const map: Record<string, string> = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    };
    return map[c];
  });
}
