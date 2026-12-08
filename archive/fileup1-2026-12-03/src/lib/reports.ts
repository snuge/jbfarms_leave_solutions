// Port of js/pages/reports.js — report rows + CSV export (browser download kept).
import { userById, workingDays } from './utils';
import type { DB, Leave, User } from './types';

export function reportRows(db: DB, from: string, to: string): Leave[] {
  let rows = db.leaves.filter((l) => l.status === 'Approved');
  if (from) rows = rows.filter((l) => l.end >= from);
  if (to) rows = rows.filter((l) => l.start <= to);
  return rows;
}

export function csvCell(v: unknown): string {
  return '"' + String(v ?? '').replace(/"/g, '""') + '"';
}

export function leaveCsvLines(db: DB, rows: Leave[]): string[] {
  const head = ['Employee', 'Email', 'Department', 'Type', 'Start', 'End', 'WorkingDays', 'Status', 'Reason', 'Comment'];
  const lines = [head.join(',')].concat(
    rows.map((l) => {
      const u: User | undefined = userById(db, l.userId);
      return [
        u?.name,
        u?.email,
        u?.dept,
        l.type,
        l.start,
        l.end,
        workingDays(db, l.start, l.end, u?.dept),
        l.status,
        l.reason,
        l.comment,
      ]
        .map(csvCell)
        .join(',');
    }),
  );
  return lines;
}

export function downloadCsv(filename: string, lines: string[]): void {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/csv' }));
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

export function csvExport(db: DB, rows: Leave[], filename: string): void {
  downloadCsv(filename, leaveCsvLines(db, rows));
}
