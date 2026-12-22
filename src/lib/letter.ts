import type { Leave } from '../types';
import { CC_BY_DEPT, OFFICE_ADDR, SIGN_NAME, SIGN_TITLE, typeKeyForName } from './config';
import { esc, longOrd, ordPart, todayISO } from './core';
import { getDb, nextWorkday, workingDays } from './db';

const CLOSING_LINES: Record<string, string> = {
  annual: 'Wishing you a nice vacation.',
  sick: 'Wishing you a speedy recovery.',
  casual: 'Please ensure your duties are properly handed over before you proceed.',
  exam: 'Wishing you success in your exam.',
  maternity: 'Wishing you a safe delivery.',
};

export function letterFor(
  l: Leave,
  user: { name: string; dept: string; role: string },
): { html: string; ref: string } {
  const db = getDb();
  const dept = user.dept || '';
  const wd = workingDays(l.start, l.end, dept);
  const back = nextWorkday(l.end, dept);
  const letterDate = l.decidedAt || todayISO();
  const dt = new Date(letterDate + 'T00:00');
  const deptCode = (dept || 'GEN').replace(/[^A-Za-z0-9]/g, '').slice(0, 6).toUpperCase() || 'GEN';
  const ref = `JB/HHR/${deptCode}/${String(dt.getMonth() + 1).padStart(2, '0')}/${dt.getFullYear()}/${String(l.id).padStart(4, '0')}`;

  const ccMap = db.departmentCc || CC_BY_DEPT;
  const mgr = dept ? (ccMap[dept] || CC_BY_DEPT[dept] || `${dept} Manager`) : null;
  const cc =
    (user.role && user.role !== 'EMPLOYEE') || !mgr
      ? '<p>cc: Personal File</p>'
      : `<p>cc: ${esc(mgr)}</p><p style="margin-left:12.7mm">Personal File</p>`;

  const hrMgr = db.users.find((u) => u.active && u.role === 'HR_MANAGER');
  const officeAddr = db.settings?.letter?.officeAddr || OFFICE_ADDR;
  const signName = db.settings?.letter?.signName || hrMgr?.name || SIGN_NAME;
  const signTitle = db.settings?.letter?.signTitle || hrMgr?.title || SIGN_TITLE;

  const typeTitle = /\bleave$/i.test(l.type) ? l.type : `${l.type} Leave`;
  const typeKey = typeKeyForName(l.type);
  const closing = CLOSING_LINES[typeKey] || '';
  const relief = l.reliefOfficerId ? db.users.find((x) => x.id === l.reliefOfficerId) : undefined;
  const reliefLine = relief
    ? `<p>During your absence, <b>${esc(relief.name)}</b>${relief.title ? ` (${esc(relief.title)})` : ''} will cover your duties as relief officer.</p>`
    : '';
  const body = `<div class="letter-paper"><div style="text-align:right"><img src="/assets/logo/logo-full.svg" alt="JB Farms Limited" style="height:46px;width:auto"></div><p>${ordPart(letterDate)}</p><p>${esc(ref)}</p><p><b>${esc(user.name || '')}</b><br>${esc(dept ? dept + ' Department' : '')}<br>JB Farms Limited<br>${esc(officeAddr)}</p><p>Dear ${esc((user.name || '').split(' ')[0] || '')},</p><p><b>Re: ${esc(typeTitle)}</b></p><p>Your request on the above subject matter refers:</p><p>Management has approved that you proceed on ${wd} working day${wd === 1 ? '' : 's'} of ${esc(typeTitle.toLowerCase())} with effect from ${longOrd(l.start).replace(',', '')}.</p><p>You are expected to be back in the office on ${longOrd(back)}.</p>${reliefLine}<p>Please leave your contact address while on leave with the Security department.</p>${closing ? `<p>${closing}</p>` : ''}<div style="margin-top:24px"><p>Yours faithfully,</p><p>FOR: JB Farms Limited</p><div style="height:48px"></div><p><b>${esc(signName)}</b></p><p>${esc(signTitle)}</p></div><div style="margin-top:16px;font-weight:700">${cc}</div></div>`;
  return { html: body, ref };
}
