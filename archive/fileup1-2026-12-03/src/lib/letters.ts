// Port of js/pages/letters.js — leave letters. Takes the logo URL from the
// React layer (Vite asset import) instead of a relative asset path.
import { esc, longOrd, ordPart, todayISO } from './dates';
import { CLOSING_LINES, CC_BY_DEPT, OFFICE_ADDR, SIGN_NAME, SIGN_TITLE, nextWorkday, userById, workingDays } from './utils';
import type { DB, Leave } from './types';

export interface Letter {
  html: string;
  ref: string;
}

export function letterFor(db: DB, l: Leave, logoUrl: string): Letter {
  const u = userById(db, l.userId);
  const dept = u?.dept || '';
  const wd = workingDays(db, l.start, l.end, dept);
  const back = nextWorkday(db, l.end, dept);
  const dt = new Date();
  const ref = `JB/HHR/${(dept || 'GEN').toUpperCase()}/${String(dt.getMonth() + 1).padStart(2, '0')}/${dt.getFullYear()}`;
  const mgr = dept ? CC_BY_DEPT[dept] : null;
  const cc =
    u?.role && u.role !== 'EMPLOYEE' ? '<p>cc: Personal File</p>' : `<p>cc: ${mgr ? esc(mgr) : ''}</p><p style="margin-left:12.7mm">Personal File</p>`;
  const body = `<div class="letter-paper"><div style="text-align:right"><img src="${logoUrl}" alt="JB Farms Limited" style="height:44px;width:auto"></div><p>${ordPart(todayISO())}</p><p>${ref}</p><p><b>${esc(u?.name || '')}</b><br>${esc(dept ? dept + ' Department' : '')}<br>JB Farms Limited<br>${OFFICE_ADDR}</p><p>Dear ${esc((u?.name || '').split(' ')[0] || '')},</p><p><b>Re: ${esc(l.type)} Leave</b></p><p>Your request on the above subject matter refers:</p><p>Management has approved that you proceed on ${wd} working day${wd === 1 ? 's' : 's'} of ${esc(String(l.type).toLowerCase())} leave with effect from ${longOrd(l.start).replace(',', '')}.</p><p>You are expected to be back in the office on ${longOrd(back)}.</p><p>Please leave your contact address while on leave with the Security department.</p>${CLOSING_LINES[l.type] ? `<p>${CLOSING_LINES[l.type]}</p>` : ''}<div style="margin-top:24px"><p>Yours faithfully,</p><p>FOR: JB Farms Limited</p><div style="height:48px"></div><p><b>${SIGN_NAME}</b></p><p>${SIGN_TITLE}</p></div><div style="margin-top:16px;font-weight:700">${cc}</div></div>`;
  return { html: body, ref };
}
