// Port of the data helpers in js/utils.js. DB is an explicit argument, no globals.
import { typeKeyFor } from './config';
import { fmt, iso, todayISO } from './dates';
import { ANNUAL_NOTICE_DAYS } from './policy';
import type { DB, Leave, User } from './types';

export function userById(db: DB, id: number | string | null | undefined): User | undefined {
  return db.users.find((u) => u.id === +(id as number));
}

export function typeByName(db: DB, name: string) {
  return db.types.find((t) => t.name === name);
}

export function isHoliday(db: DB, s: string): boolean {
  return db.holidays.some((h) => h.date === s);
}

export function workDept(db: DB, uid: number): string | undefined {
  return userById(db, uid)?.dept;
}

export function isWorkday(db: DB, s: string, dept: string | undefined): boolean {
  const d = new Date(s + 'T00:00');
  const day = d.getDay();
  if (day === 0) return false;
  if (dept !== 'Security' && day === 6) return false;
  return !isHoliday(db, s);
}

export function workingDays(db: DB, start: string, end: string, dept: string | undefined): number {
  let c = 0;
  const d = new Date(start + 'T00:00');
  const e = new Date(end + 'T00:00');
  while (d <= e) {
    if (isWorkday(db, iso(d), dept)) c++;
    d.setDate(d.getDate() + 1);
  }
  return c;
}

export function nextWorkday(db: DB, s: string, dept: string | undefined): string {
  const d = new Date(s + 'T00:00');
  for (let i = 0; i < 366; i++) {
    d.setDate(d.getDate() + 1);
    const k = iso(d);
    if (isWorkday(db, k, dept)) return k;
  }
  return iso(d);
}

export function leaveEnd(db: DB, startISO: string, days: number, dept: string | undefined): string {
  const d = new Date(startISO + 'T00:00');
  let n = 0;
  for (let i = 0; i < 732 && n < days; i++) {
    const k = iso(d);
    if (isWorkday(db, k, dept)) {
      n++;
      if (n === days) return k;
    }
    d.setDate(d.getDate() + 1);
  }
  return iso(d);
}

export const CC_BY_DEPT: Record<string, string> = {
  Mill: 'Mill Manager',
  Crushing: 'Crushing Manager',
  Plantations: 'Plantation Manager',
  Admin: 'Admin Manager',
  Security: 'CSO',
  Account: 'CFO',
  'QC/QA': 'QC/QA Manager',
  Store: 'Store Manager',
  'Kernel Recovery': 'Kernel Recovery Manager',
  Facility: 'Facility Manager',
  Workshop: 'Workshop Manager',
};

export const OFFICE_ADDR = '8, Okuwa Avenue off Okun-Owa Road, Odogbolu';
export const SIGN_NAME = 'Michael Ojogun';
export const SIGN_TITLE = 'Head, HR/Admin';

export const CLOSING_LINES: Record<string, string> = {
  Annual: 'Wishing you a nice vacation.',
  Sick: 'Wishing you a speedy recovery.',
  Casual: 'Please ensure your duties are properly handed over before you proceed.',
  Exam: 'Wishing you success in your exam.',
  Maternity: 'Wishing you a safe delivery.',
};

export function typeKeyOf(type: string): string {
  return typeKeyFor(type);
}

export function annualNotice(startISO: string, typeKey: string): string {
  if (typeKey !== 'annual' || !startISO) return '';
  const t = todayISO();
  if (startISO < t) return '';
  const days = Math.round(
    (new Date(startISO + 'T00:00').getTime() - new Date(t + 'T00:00').getTime()) / 86400000,
  );
  if (days < ANNUAL_NOTICE_DAYS)
    return 'Handbook asks for 2 weeks\u2019 notice for Annual Leave (non-blocking).';
  return '';
}

export function period(l: Pick<Leave, 'start' | 'end'>): string {
  return l.start === l.end
    ? fmt(l.start)
    : `${new Date(l.start + 'T00:00').toLocaleDateString('en-GB', { day: '2-digit' })}\u2013${fmt(l.end)}`;
}

export function whoLabel(u: Pick<User, 'name' | 'title'> | undefined): string {
  return u ? u.name + ' (' + (u.title || '') + ')' : '';
}
