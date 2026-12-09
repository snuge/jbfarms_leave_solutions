import type { Leave } from '../types';
import { CC_BY_DEPT, OFFICE_ADDR, SIGN_NAME, SIGN_TITLE } from './config';
import { esc, longOrd, ordPart, todayISO } from './core';
import { nextWorkday, workingDays } from './db';

const workingDaysCount = workingDays;
const nextWorkdayDays = nextWorkday;

const CLOSING_LINES: Record<string, string> = {
  Annual: 'Wishing you a nice vacation.',
  Sick: 'Wishing you a speedy recovery.',
  Casual: 'Please ensure your duties are properly handed over before you proceed.',
  Exam: 'Wishing you success in your exam.',
  Maternity: 'Wishing you a safe delivery.',
};

export function letterFor(
  l: Leave,
  user: { name: string; dept: string; role: string },
): { html: string; ref: string } {
  const dept = user.dept || '';
  const wd = workingDaysCount(l.start, l.end, dept);
  const back = nextWorkdayDays(l.end, dept);
  const dt = new Date();
  const ref = `JB/HHR/${(dept || 'GEN').toUpperCase()}/${String(dt.getMonth() + 1).padStart(2, '0')}/${dt.getFullYear()}`;
  const mgr = dept ? CC_BY_DEPT[dept] : null;
  const cc = user.role && user.role !== 'EMPLOYEE' || !mgr ? '<p>cc: Personal File</p>' : `<p>cc: ${esc(mgr)}</p><p style="margin-left:12.7mm">Personal File</p>`;
  const leaveLabel = /leave$/i.test(l.type) ? l.type : `${l.type} Leave`;
  const closingKey = Object.keys(CLOSING_LINES).find((k) => l.type.toLowerCase().startsWith(k.toLowerCase()));
  const closing = closingKey ? `<p>${CLOSING_LINES[closingKey]}</p>` : '';
  const body = `<div class="letter-paper"><div style="text-align:right"><img src="/assets/logo/logo-full.svg" alt="JB Farms Limited" style="height:44px;width:auto"></div><p>${ordPart(todayISO())}</p><p>${ref}</p><p><b>${esc(user.name || '')}</b><br>${esc(dept ? dept + ' Department' : '')}<br>JB Farms Limited<br>${OFFICE_ADDR}</p><p>Dear ${esc((user.name || '').split(' ')[0] || '')},</p><p><b>Re: ${esc(leaveLabel)}</b></p><p>Your request on the above subject matter refers:</p><p>Management has approved that you proceed on ${wd} working day${wd === 1 ? '' : 's'} of ${esc(leaveLabel.toLowerCase())} with effect from ${longOrd(l.start).replace(',', '')}.</p><p>You are expected to be back in the office on ${longOrd(back)}.</p><p>Please leave your contact address while on leave with the Security department.</p>${closing}<div style="margin-top:24px"><p>Yours faithfully,</p><p>FOR: JB Farms Limited</p><div style="height:48px"></div><p><b>${SIGN_NAME}</b></p><p>${SIGN_TITLE}</p></div><div style="margin-top:16px;font-weight:700">${cc}</div></div>`;
  return { html: body, ref };
}
