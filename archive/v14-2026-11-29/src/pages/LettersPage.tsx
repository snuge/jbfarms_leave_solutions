import { useEffect, useState } from 'react';
import { Dialog } from '../components/Modal.tsx';
import { countWorkingDays, periodLabel, todayISO } from '../lib/dates.ts';
import { useDb } from '../store/DbContext.tsx';
import type { Database, LeaveRecord, User } from '../store/types.ts';

const OFFICE_ADDR = '8, Okuwa Avenue off Okun-Owa Road, Odogbolu';
const SIGN_NAME = 'Michael Ojogun';
const SIGN_TITLE = 'Head, HR/Admin';

const CC_BY_DEPT: Record<string, string> = {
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

const CLOSING: Record<string, string> = {
  Annual: 'Wishing you a nice vacation.',
  Sick: 'Wishing you a speedy recovery.',
  Casual: 'Please ensure your duties are properly handed over before you proceed.',
  Exam: 'Wishing you success in your exam.',
  Maternity: 'Wishing you a safe delivery.',
};

function esc(s: unknown): string {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));
}

function ordPart(iso: string): string {
  const d = new Date(`${iso}T00:00`);
  const n = d.getDate();
  const v = n % 100;
  const suf = v >= 11 && v <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[n % 10] ?? 'th';
  return `${n}${suf} ${d.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}`;
}

function longOrd(iso: string): string {
  const d = new Date(`${iso}T00:00`);
  return `${d.toLocaleDateString('en-GB', { weekday: 'long' })}, ${ordPart(iso)}`;
}

export function letterFor(db: Database, l: LeaveRecord): { html: string; ref: string } {
  const u = db.users.find((x) => x.id === l.userId) ?? ({} as User);
  const dept = u.dept ?? '';
  const holidays = new Set(db.holidays.map((h) => h.date));
  const isWork = (iso: string): boolean => {
    const day = new Date(`${iso}T00:00`).getDay();
    if (day === 0) return false;
    if (dept !== 'Security' && day === 6) return false;
    return !holidays.has(iso);
  };
  const wd = countWorkingDays(l.start, l.end, dept, holidays);
  let back = new Date(`${l.end}T00:00`);
  for (let i = 0; i < 366; i++) {
    back.setDate(back.getDate() + 1);
    const k = `${back.getFullYear()}-${String(back.getMonth() + 1).padStart(2, '0')}-${String(back.getDate()).padStart(2, '0')}`;
    if (isWork(k)) {
      back = new Date(`${k}T00:00`);
      break;
    }
  }
  const backISO = `${back.getFullYear()}-${String(back.getMonth() + 1).padStart(2, '0')}-${String(back.getDate()).padStart(2, '0')}`;
  const now = new Date();
  const ref = `JB/HHR/${(dept || 'GEN').toUpperCase()}/${String(now.getMonth() + 1).padStart(2, '0')}/${now.getFullYear()}`;
  const mgr = dept ? CC_BY_DEPT[dept] : null;
  const cc =
    (u.role && u.role !== 'EMPLOYEE') || !mgr
      ? '<p>cc: Personal File</p>'
      : `<p>cc: ${mgr}</p><p style="margin-left:12.7mm">Personal File</p>`;
  const closingKey = Object.keys(CLOSING).find((k) => l.type.startsWith(k));
  const html = `<div class="letter-paper"><div style="text-align:right"><img src="logo-full.png" alt="JB Farms Limited" style="height:44px;width:auto"></div><p>${ordPart(todayISO())}</p><p>${ref}</p><p><b>${esc(u.name)}</b><br>${dept ? `${esc(dept)} Department` : ''}<br>JB Farms Limited<br>${OFFICE_ADDR}</p><p>Dear ${esc((u.name ?? '').split(' ')[0] ?? '')},</p><p><b>Re: ${esc(l.type)} Leave</b></p><p>Your request on the above subject matter refers:</p><p>Management has approved that you proceed on ${wd} working day${wd === 1 ? '' : 's'} of ${esc(l.type.toLowerCase())} leave with effect from ${longOrd(l.start).replace(',', '')}.</p><p>You are expected to be back in the office on ${longOrd(backISO)}.</p><p>Please leave your contact address while on leave with the Security department.</p>${closingKey ? `<p>${CLOSING[closingKey]}</p>` : ''}<div style="margin-top:24px"><p>Yours faithfully,</p><p>FOR: JB Farms Limited</p><div style="height:48px"></div><p><b>${SIGN_NAME}</b></p><p>${SIGN_TITLE}</p></div><div style="margin-top:16px;font-weight:700">${cc}</div></div>`;
  return { html, ref };
}

/** Exact v13 letters view: letter dialog with copy + print. */
export function LettersPage({ db, user, onToast }: { db: Database; user: User; onToast: (m: string) => void }): JSX.Element {
  const api = useDb();
  const [letter, setLetter] = useState<{ id: number; html: string } | null>(null);

  useEffect(() => {
    const root = document.getElementById('printRoot');
    if (root) root.innerHTML = letter?.html ?? '';
  }, [letter]);

  const open = (l: LeaveRecord): void => {
    if (l.status !== 'Approved') {
      onToast('Letters are available for approved leave only.');
      return;
    }
    const { html } = letterFor(db, l);
    api.appendRecord(user.name, `Generated leave letter for #${l.id}`, `#${l.id}`);
    setLetter({ id: l.id, html });
  };

  const copy = (): void => {
    const el = document.getElementById('letterBody');
    const text = el?.innerText ?? '';
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(
        () => onToast('Letter copied.'),
        () => onToast('Copy unavailable here.'),
      );
    } else {
      onToast('Copy unavailable here.');
    }
  };

  return (
    <>
      <div className="card" style={{ padding: '18px 14px' }}>
        <h2 style={{ fontSize: 15 }}>Approved letters</h2>
        <ul className="plain">
          {db.leaves
            .filter((l) => l.status === 'Approved')
            .map((l) => {
              const u = db.users.find((x) => x.id === l.userId);
              return (
                <li key={l.id}>
                  <strong>{u?.name}</strong> — {l.type} {periodLabel(l.start, l.end)}{' '}
                  <button type="button" className="mini" onClick={() => open(l)}>
                    View letter
                  </button>
                </li>
              );
            })}
        </ul>
      </div>
      <Dialog id="letterDlg" title="Leave letter" open={letter != null} onClose={() => setLetter(null)}>
        <div id="letterBody" dangerouslySetInnerHTML={{ __html: letter?.html ?? '' }} />
        <div className="row" style={{ justifyContent: 'flex-end', marginTop: 14, gap: 8 }}>
          <button type="button" className="btn ghost" id="copyLetterBtn" onClick={copy}>
            Copy text
          </button>
          <button type="button" className="btn primary" id="printLetterBtn" onClick={() => window.print()}>
            Print / Save PDF
          </button>
        </div>
      </Dialog>
    </>
  );
}
