import React from 'react';
import { AbsoluteFill, Img, staticFile, useCurrentFrame } from 'remotion';
import { at, Cues, db, ease, fonts, mix, Music, Words } from '../../kit';
import { sfx } from '../../sfx';

// Real-capture walkthrough: every screen below is a live capture from
// https://jbfarms-leave-preview.vercel.app driven in a browser
// (sign in -> request -> supervisor -> manager -> HR -> reports).
// No UI is rebuilt or drawn in code.

export const T = {
  login: 0, dash: 105, request: 225, filled: 345, pending: 465,
  calendar: 555, supervisor: 645, queue: 765, modal: 855,
  reports: 945, employees: 1050, approved: 1140, lockup: 1230, end: 1320,
} as const;
export const JOINS: ({ at: number; len: number } | number)[] = [
  { at: T.dash, len: 16 }, { at: T.request, len: 16 }, { at: T.filled, len: 16 },
  { at: T.pending, len: 16 }, { at: T.calendar, len: 16 }, { at: T.supervisor, len: 16 },
  { at: T.queue, len: 16 }, { at: T.modal, len: 16 }, { at: T.reports, len: 16 },
  { at: T.employees, len: 16 }, { at: T.approved, len: 16 }, { at: T.lockup, len: 18 },
];
export const LOCKUP = T.lockup;

const INK = '#0E241A', DEEP = '#046A38', PAPER = '#F4F8F2';
const F = fonts.inter;

type ShotProps = {
  img: string; s: number; e: number;
  fx?: number; fy?: number; zoom?: number;
  caption?: string; accent?: string;
};

// One real screen, full-bleed, with a slow push toward the action.
// The incoming shot slides over the outgoing one, so joins carry, never fade.
const Shot: React.FC<ShotProps> = ({ img, s, e, fx = 50, fy = 50, zoom = 0.1 }) => {
  const f = useCurrentFrame();
  if (f < s - 18 || f >= e + 4) return null;
  const inn = at(f, s, 16, ease.out);
  const out = at(f, e - 12, 12, ease.inOut);
  const t = Math.min(1, Math.max(0, (f - s) / Math.max(1, e - s)));
  const scale = (1.04 + zoom * t) * mix(inn, 0.985, 1);
  const slideY = mix(inn, 70, 0) - mix(out, 0, 46);
  const slideX = mix(out, 0, -30);
  return (
    <AbsoluteFill style={{ transform: `translate(${slideX}px, ${slideY}px) scale(${scale})`, transformOrigin: `${fx}% ${fy}%`, zIndex: Math.round(s) }}>
      <Img src={staticFile(`captures/${img}`)} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
    </AbsoluteFill>
  );
};

// Caption sits in a fixed overlay layer, never inside the scaled shot,
// so the push-in can never crop its first or last letter.
const Caption: React.FC<{ s: number; e: number; text: string; accent?: string }> = ({ s, e, text, accent }) => {
  const f = useCurrentFrame();
  if (f < s || f >= e) return null;
  return (
    <div style={{ position: 'absolute', left: 96, bottom: 68, zIndex: 4000, fontFamily: F, fontSize: 72, fontWeight: 580, letterSpacing: '-0.02em', color: INK, textShadow: '0 2px 22px rgba(255,255,255,0.95), 0 0 10px rgba(255,255,255,0.9)' }}>
      <Words text={text} start={s + 8} arrive="rise" accent={accent ? [accent] : undefined} />
    </div>
  );
};

const Lockup: React.FC = () => {
  const f = useCurrentFrame();
  if (f < T.lockup - 18) return null;
  const inn = at(f, T.lockup, 18, ease.out);
  const drift = 1 + 0.02 * Math.min(1, (f - T.lockup) / 90);
  return (
    <AbsoluteFill style={{ background: PAPER, zIndex: 5000, transform: `translateY(${mix(inn, 90, 0)}px) scale(${drift})` }}>
      <div style={{ position: 'absolute', left: 90, top: 300, fontFamily: F, color: INK }}>
        <div style={{ fontSize: 44, fontWeight: 500, color: DEEP, marginBottom: 26 }}>JB Farms Limited</div>
        <div style={{ fontSize: 118, fontWeight: 580, letterSpacing: '-0.03em', lineHeight: 1.04 }}>
          <Words text="Leave, approved" start={T.lockup + 6} arrive="rise" />
        </div>
        <div style={{ fontSize: 118, fontWeight: 580, letterSpacing: '-0.03em', lineHeight: 1.04 }}>
          <Words text="and counted" start={T.lockup + 22} arrive="rise" accent={['counted']} />
        </div>
        <div style={{ fontSize: 40, fontWeight: 450, color: '#43564A', marginTop: 34 }}>
          <Words text="jbfarms-leave-preview.vercel.app" start={T.lockup + 40} arrive="blur" />
        </div>
      </div>
    </AbsoluteFill>
  );
};

export const Film: React.FC = () => (
  <AbsoluteFill style={{ background: PAPER }}>
    <Shot img="01-login.png" s={T.login} e={T.dash} fx={42} fy={46} zoom={0.14} />
    <Shot img="02-dashboard.png" s={T.dash} e={T.request} fx={55} fy={38} />
    <Shot img="03-request.png" s={T.request} e={T.filled} fx={38} fy={42} />
    <Shot img="04-filled.png" s={T.filled} e={T.pending} fx={72} fy={58} />
    <Shot img="05-pending.png" s={T.pending} e={T.calendar} fx={50} fy={44} />
    <Shot img="06-calendar.png" s={T.calendar} e={T.supervisor} fx={50} fy={55} />
    <Shot img="07-supervisor.png" s={T.supervisor} e={T.queue} fx={58} fy={42} />
    <Shot img="10-queue.png" s={T.queue} e={T.modal} fx={76} fy={62} />
    <Shot img="11-modal.png" s={T.modal} e={T.reports} fx={50} fy={50} zoom={0.06} />
    <Shot img="12-reports.png" s={T.reports} e={T.employees} fx={45} fy={40} />
    <Shot img="13-employees.png" s={T.employees} e={T.approved} fx={50} fy={45} />
    <Shot img="14-approved.png" s={T.approved} e={T.lockup} fx={55} fy={42} />
    <Caption s={T.login} e={T.dash} text="Sign in as anyone" accent="anyone" />
    <Caption s={T.dash} e={T.request} text="Balances at a glance" accent="Balances" />
    <Caption s={T.request} e={T.filled} text="Pick a leave type" accent="type" />
    <Caption s={T.filled} e={T.pending} text="Three days, summed live" accent="live" />
    <Caption s={T.pending} e={T.calendar} text="Submitted and tracked" accent="tracked" />
    <Caption s={T.calendar} e={T.supervisor} text="See it on the calendar" accent="calendar" />
    <Caption s={T.supervisor} e={T.queue} text="Supervisor decides first" accent="Supervisor" />
    <Caption s={T.queue} e={T.modal} text="Then manager, then HR" accent="HR" />
    <Caption s={T.modal} e={T.reports} text="One click to approve" accent="approve" />
    <Caption s={T.reports} e={T.employees} text="Counted in reports" accent="reports" />
    <Caption s={T.employees} e={T.approved} text="All 59 staff, one ledger" accent="59" />
    <Caption s={T.approved} e={T.lockup} text="Approved, back on the 24th" accent="Approved" />
    <Lockup />
    <Music src="music/bed.mp3" startFrom={2.98} enterAt={0} />
    <Cues cues={[
      { at: T.filled + 30, ...sfx['mixkit-3124'], volume: db(-14) },
      { at: T.pending + 12, ...sfx['mixkit-3124'], volume: db(-14) },
      { at: T.modal + 10, ...sfx['mixkit-3124'], volume: db(-14) },
      { at: T.approved + 12, ...sfx['mixkit-3124'], volume: db(-14) },
    ]} />
  </AbsoluteFill>
);
export const duration = T.end;
