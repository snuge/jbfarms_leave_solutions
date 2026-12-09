import React from 'react';
import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { at, creep, Cues, db, ease, fonts, Ground, keys, live, mix, Music, Words } from '../../kit';
import { sfx } from '../../sfx';

export const T = {
  open: 0, quick: 90, welcome: 210, apply: 270, summary: 450,
  review: 570, reports: 750, lockup: 960, end: 1080,
} as const;
export const JOINS: ({ at: number; len: number } | number)[] = [
  { at: T.quick, len: 18 }, { at: T.welcome, len: 18 }, { at: T.apply, len: 18 },
  { at: T.summary, len: 18 }, { at: T.review, len: 20 }, { at: T.reports, len: 20 },
  { at: T.lockup, len: 18 },
];
export const LOCKUP = T.lockup;

const INK = '#11241C', GREEN = '#1B6546', DEEP = '#046A38', GOLD = '#D99B08', TEAL = '#0F8479', PAPER = '#FFFFFF';
const F = fonts.inter;
const box: React.CSSProperties = { background: PAPER, borderRadius: 22, boxShadow: '0 24px 60px rgba(17,36,28,0.16)', border: '1px solid #DCE8DE' };

const Leaf: React.FC<{ size?: number; p?: number }> = ({ size = 54, p = 1 }) => (
  <svg width={size} height={size} viewBox="0 0 48 48" style={{ opacity: p }}>
    <path d="M24 42 C8 34 6 16 12 5 C24 3 38 8 43 12 C42 28 36 40 24 42 Z" fill={DEEP} />
    <path d="M24 40 C22 28 18 18 11 10" stroke="#BFE3CC" strokeWidth="2.4" fill="none" strokeLinecap="round" />
  </svg>
);

const Badge: React.FC<{ approved: boolean }> = ({ approved }) => (
  <span style={{ fontFamily: F, fontSize: 26, fontWeight: 600, color: approved ? '#fff' : '#7A5200', background: approved ? DEEP : '#FBE9B7', borderRadius: 999, padding: '8px 18px' }}>
    {approved ? 'Approved' : 'Pending'}
  </span>
);

const enter = (f: number, s: number, e: number) => {
  const inn = at(f, s, 16, ease.out);
  const out = at(f, e - 14, 14, ease.inOut);
  return { inn, slide: mix(inn, 60, 0) - mix(out, 0, 60), vis: f >= s - 4 && f < e + 2 };
};

const Panel: React.FC<{ s: number; e: number; children: React.ReactNode; w?: number }> = ({ s, e, children, w = 1180 }) => {
  const f = useCurrentFrame();
  const { inn, slide, vis } = enter(f, s, e);
  if (!vis) return null;
  const lv = live(f, { drift: 3 });
  const push = 1 + 0.025 * creep(f, s, e);
  return (
    <div style={{ position: 'absolute', left: '50%', top: '50%', width: w, transform: `translate(-50%,-50%) translateY(${slide + lv.y}px) scale(${mix(inn, 0.96, 1) * lv.scale * push})` }}>
      {children}
    </div>
  );
};

const Head: React.FC<{ text: string; start: number; accent?: string; arrive?: 'rise' | 'blur' | 'scale' }> = ({ text, start, accent, arrive = 'rise' }) => (
  <div style={{ fontFamily: F, fontSize: 64, fontWeight: 550, letterSpacing: '-0.02em', color: INK, textAlign: 'center', marginBottom: 28 }}>
    <Words text={text} start={start} arrive={arrive} accent={accent ? [accent] : undefined} />
  </div>
);

const RequestCard: React.FC<{ approved: boolean; compact?: boolean }> = ({ approved, compact }) => (
  <div style={{ ...box, padding: compact ? '20px 26px' : '28px 34px', display: 'flex', alignItems: 'center', gap: 22 }}>
    <div style={{ width: 18, height: 18, borderRadius: 9, background: approved ? DEEP : GOLD, flexShrink: 0 }} />
    <div style={{ flex: 1 }}>
      <div style={{ fontFamily: F, fontSize: compact ? 30 : 36, fontWeight: 600, color: INK }}>Kemi Alabi · Annual Leave</div>
      <div style={{ fontFamily: F, fontSize: compact ? 24 : 28, color: '#4A5D52', marginTop: 4 }}>3 working days · Family trip</div>
    </div>
    <Badge approved={approved} />
  </div>
);

const CursorDot: React.FC<{ x: number; y: number; press?: number }> = ({ x, y, press = 0 }) => (
  <div style={{ position: 'absolute', left: x, top: y, width: 34, height: 34, borderRadius: 17, background: INK, border: '4px solid #fff', boxShadow: '0 6px 18px rgba(0,0,0,0.3)', transform: `scale(${1 - press * 0.18})`, zIndex: 50, pointerEvents: 'none' }} />
);

const LoginScene: React.FC = () => {
  const f = useCurrentFrame();
  const p = at(f, T.open, 20, ease.out);
  return (
    <Panel s={T.open} e={T.quick + 8} w={760}>
      <div style={{ ...box, padding: '52px 56px', textAlign: 'center' }}>
        <div style={{ display: 'flex', justifyContent: 'center' }}><Leaf size={72} p={p} /></div>
        <div style={{ fontFamily: F, fontSize: 44, fontWeight: 600, color: INK, marginTop: 18 }}>JB Farms Limited</div>
        <div style={{ fontFamily: F, fontSize: 32, color: '#4A5D52', marginTop: 8 }}>Leave Management · Sign in</div>
        <div style={{ marginTop: 30, textAlign: 'left' }}>
          <RequestCard approved={false} compact />
        </div>
      </div>
    </Panel>
  );
};

const PEOPLE = [
  ['Adebayo Falana', 'General Manager · JB1059'], ['Adaeze Okafor', 'HR Manager · JB1001'],
  ['Mia Torres', 'HR Officer · JB1007'], ['Olumide Bakare', 'Dept Manager · JB1009'],
  ['Bola Adeyemi', 'Supervisor · JB1010'], ['Kemi Alabi', 'Employee · JB1004'],
];
const QuickScene: React.FC = () => {
  const f = useCurrentFrame();
  const press = at(f, 178, 8, ease.inOut) * (1 - at(f, 190, 8, ease.out));
  const cx = keys(f, [[90, 1500], [150, 1180], [178, 1180], [210, 900]]);
  const cy = keys(f, [[90, 800], [150, 700], [178, 700], [210, 500]]);
  return (
    <Panel s={T.quick} e={T.welcome + 8} w={1240}>
      <Head text="Pick who you are" start={T.quick + 2} arrive="blur" />
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 18 }}>
        {PEOPLE.map(([n, r], i) => {
          const a = at(f, T.quick + 10 + i * 6, 14, ease.out);
          const sel = i === 5;
          return (
            <div key={n} style={{ ...box, padding: '26px 28px', transform: `translateY(${mix(a, 34, 0)}px) scale(${sel ? 1 + press * 0.03 : 1})`, outline: sel ? `3px solid ${DEEP}` : 'none', background: sel && press > 0.3 ? '#EAF4EC' : PAPER }}>
              <div style={{ fontFamily: F, fontSize: 30, fontWeight: 600, color: INK }}>{n}</div>
              <div style={{ fontFamily: F, fontSize: 24, color: '#4A5D52', marginTop: 4 }}>{r}</div>
            </div>
          );
        })}
      </div>
      <div style={{ fontFamily: F, fontSize: 26, color: '#4A5D52', textAlign: 'center', marginTop: 22 }}>or choose from all 59 staff</div>
      <CursorDot x={cx - 620 + 620} y={cy - 300} press={press} />
    </Panel>
  );
};

const WelcomeScene: React.FC = () => (
  <Panel s={T.welcome} e={T.apply + 8} w={900}>
    <Head text="Welcome, Kemi" start={T.welcome + 2} accent="Kemi" />
    <RequestCard approved={false} />
  </Panel>
);

const ApplyScene: React.FC = () => {
  const f = useCurrentFrame();
  const types = ['Annual Leave', 'Sick Leave', 'Casual Leave', 'Exam Leave'];
  const press = at(f, 330, 8, ease.inOut) * (1 - at(f, 344, 8, ease.out));
  return (
    <Panel s={T.apply} e={T.summary + 8} w={1180}>
      <Head text="New leave request" start={T.apply + 2} arrive="scale" />
      <div style={{ ...box, padding: '38px 42px' }}>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1fr', gap: 16 }}>
          {types.map((t, i) => {
            const a = at(f, T.apply + 12 + i * 7, 14, ease.out);
            const sel = i === 0;
            return (
              <div key={t} style={{ borderRadius: 16, padding: '24px 18px', textAlign: 'center', fontFamily: F, fontSize: 27, fontWeight: sel ? 600 : 500, color: sel ? '#fff' : INK, background: sel ? DEEP : '#EFF4F0', transform: `translateY(${mix(a, 26, 0)}px) scale(${sel ? 1 - press * 0.04 : 1})` }}>{t}</div>
            );
          })}
        </div>
        <div style={{ display: 'flex', gap: 18, marginTop: 26, fontFamily: F, fontSize: 28, color: INK }}>
          <div style={{ flex: 1, background: '#EFF4F0', borderRadius: 14, padding: '20px 24px' }}>Start · Mon 12 Jan</div>
          <div style={{ background: '#EFF4F0', borderRadius: 14, padding: '20px 24px', fontWeight: 600 }}>3 working days</div>
          <div style={{ flex: 1, background: '#EFF4F0', borderRadius: 14, padding: '20px 24px' }}>Reason · Family trip</div>
        </div>
        <div style={{ display: 'flex', gap: 14, marginTop: 22 }}>
          {['Supervisor', 'Manager', 'HR Manager'].map((r, i) => {
            const a = at(f, 356 + i * 16, 14, ease.out);
            return <div key={r} style={{ fontFamily: F, fontSize: 24, color: INK, background: '#EFF4F0', borderRadius: 999, padding: '10px 20px', transform: `translateY(${mix(a, 18, 0)}px)`, opacity: a }}>{i === 0 ? 'Next · ' : ''}{r}</div>;
          })}
        </div>
        <div style={{ marginTop: 24 }}>
          <div style={{ fontFamily: F, fontSize: 24, color: '#4A5D52', marginBottom: 8 }}>Annual balance · 17 of 20 days left</div>
          <div style={{ height: 16, background: '#E2ECE4', borderRadius: 8 }}>
            <div style={{ height: 16, borderRadius: 8, background: TEAL, width: `${mix(at(f, 300, 150, ease.inOut), 30, 85)}%` }} />
          </div>
        </div>
      </div>
      {f < 365 ? <CursorDot x={keys(f, [[270, 300], [330, 330], [450, 700]])} y={keys(f, [[270, 500], [330, 330], [450, 420]])} press={press} /> : null}
    </Panel>
  );
};

const SummaryScene: React.FC = () => {
  const f = useCurrentFrame();
  const press = at(f, 520, 8, ease.inOut) * (1 - at(f, 534, 8, ease.out));
  return (
    <Panel s={T.summary} e={T.review + 8} w={980}>
      <Head text="Check and submit" start={T.summary + 2} />
      <div style={{ ...box, padding: '38px 42px' }}>
        <RequestCard approved={false} />
        <div style={{ fontFamily: F, fontSize: 28, color: INK, marginTop: 26, lineHeight: 1.7 }}>
          Approval path · Supervisor → Manager → HR Manager<br />Balance after · 17 days left
        </div>
        <div style={{ marginTop: 28, background: DEEP, color: '#fff', borderRadius: 16, textAlign: 'center', padding: '24px', fontFamily: F, fontSize: 32, fontWeight: 600, transform: `scale(${1 - press * 0.03})` }}>
          {f > 534 ? 'Submitted · Pending' : 'Submit leave request'}
        </div>
      </div>
      <CursorDot x={keys(f, [[450, 800], [520, 490], [570, 600]])} y={keys(f, [[450, 300], [520, 470], [570, 400]])} press={press} />
    </Panel>
  );
};

const ReviewScene: React.FC = () => {
  const f = useCurrentFrame();
  const approved = f > 692;
  const press = at(f, 684, 8, ease.inOut) * (1 - at(f, 698, 8, ease.out));
  return (
    <Panel s={T.review} e={T.reports + 8} w={1020}>
      <Head text="Review queue" start={T.review + 2} arrive="blur" />
      <div style={{ ...box, padding: '38px 42px' }}>
        <RequestCard approved={approved} />
        <div style={{ fontFamily: F, fontSize: 28, color: '#4A5D52', marginTop: 20 }}>Admin Assistant · Admin · Awaiting supervisor · Ngozi Obi</div>
        <div style={{ display: 'flex', gap: 18, marginTop: 28 }}>
          <div style={{ flex: 1, background: DEEP, color: '#fff', borderRadius: 16, textAlign: 'center', padding: '22px', fontFamily: F, fontSize: 32, fontWeight: 600, transform: `scale(${1 - press * 0.04})` }}>{approved ? 'Approved ✓' : 'Approve'}</div>
          <div style={{ flex: 1, background: '#EFF4F0', color: INK, borderRadius: 16, textAlign: 'center', padding: '22px', fontFamily: F, fontSize: 32, fontWeight: 500 }}>Reject</div>
        </div>
      </div>
      <CursorDot x={keys(f, [[570, 300], [684, 300], [750, 700]])} y={keys(f, [[570, 600], [684, 480], [750, 400]])} press={press} />
    </Panel>
  );
};

const ReportsScene: React.FC = () => {
  const f = useCurrentFrame();
  const draw = at(f, T.reports + 60, 90, ease.inOut);
  const KPIS: [string, string, string][] = [['Approved days', '128', DEEP], ['Active staff', '59', INK], ['Pending queue', '6', GOLD], ['Pool remaining', '412', TEAL]];
  const pts = (base: number, amp: number) => [0, 1, 2, 3].map((i) => `${120 + i * 260},${330 - base - Math.sin(i * 1.4) * amp - i * 22}`).join(' ');
  return (
    <Panel s={T.reports} e={T.lockup + 8} w={1420}>
      <Head text="Counted in reports" start={T.reports + 2} accent="reports" arrive="scale" />
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1fr', gap: 16 }}>
        {KPIS.map(([label, val, color], i) => {
          const a = at(f, T.reports + 16 + i * 8, 16, ease.out);
          const n = Math.round(mix(at(f, T.reports + 20 + i * 8, 44, ease.out), 0, parseInt(val, 10)));
          return (
            <div key={label} style={{ ...box, padding: '24px 26px', transform: `translateY(${mix(a, 30, 0)}px)` }}>
              <div style={{ fontFamily: F, fontSize: 24, color: '#4A5D52' }}>{label}</div>
              <div style={{ fontFamily: F, fontSize: 52, fontWeight: 650, color }}>{n}</div>
              <svg width="180" height="36"><polyline points="0,28 45,20 90,24 135,10 180,14" fill="none" stroke={color} strokeWidth="3" strokeDasharray="220" strokeDashoffset={220 * (1 - draw)} /></svg>
            </div>
          );
        })}
      </div>
      <div style={{ ...box, padding: '26px 30px', marginTop: 18, display: 'flex', gap: 26 }}>
        <div style={{ width: 760, height: 360, overflow: 'hidden', flexShrink: 0 }}>
          <div style={{ width: Math.max(2, draw * 760), overflow: 'hidden' }}>
            <svg width="760" height="360" viewBox="0 0 900 360">
              <polyline points={pts(40, 36)} fill="none" stroke={DEEP} strokeWidth="5" strokeLinecap="round" />
              <polyline points={pts(-30, 22)} fill="none" stroke={GOLD} strokeWidth="5" strokeLinecap="round" />
              <circle cx={120 + ((f - T.reports) % 120) / 120 * 780} cy={268 - ((f - T.reports) % 120) / 120 * 60} r="11" fill={DEEP} stroke="#fff" strokeWidth="4" />
              <text x="120" y="352" fontSize="24" fill="#4A5D52">W1</text><text x="640" y="352" fontSize="24" fill="#4A5D52">W4</text>
            </svg>
          </div>
        </div>
        <div style={{ fontFamily: F, fontSize: 26, color: INK, lineHeight: 1.9, paddingTop: 30 }}>
          <span style={{ color: DEEP, fontWeight: 600 }}>■</span> Approved<br />
          <span style={{ color: GOLD, fontWeight: 600 }}>■</span> Pending<br />Annual · Sick · Casual
        </div>
        <div style={{ width: 190, height: 190, borderRadius: '50%', marginTop: 70, flexShrink: 0, transform: `scale(${0.4 + draw * 0.6}) rotate(${draw * 24}deg)`, background: `conic-gradient(${DEEP} 0deg ${draw * 200}deg, ${GOLD} ${draw * 200}deg ${draw * 285}deg, ${TEAL} ${draw * 285}deg ${draw * 360}deg, #E7EFE8 ${draw * 360}deg 360deg)`, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div style={{ width: 104, height: 104, borderRadius: '50%', background: PAPER }} />
        </div>
      </div>
      <div style={{ marginTop: 16 }}><RequestCard approved compact /></div>
    </Panel>
  );
};

const LockupScene: React.FC = () => {
  const f = useCurrentFrame();
  const p = at(f, T.lockup, 24, ease.out);
  const push = 1 + 0.03 * creep(f, T.lockup, 120);
  return (
    <Panel s={T.lockup} e={T.end} w={900}>
      <div style={{ textAlign: 'center', transform: `scale(${push})` }}>
        <div style={{ display: 'flex', justifyContent: 'center', transform: `scale(${mix(p, 0.4, 1)})` }}><Leaf size={110} p={p} /></div>
        <div style={{ fontFamily: F, fontSize: 76, fontWeight: 600, color: INK, marginTop: 20 }}>JB Farms Limited</div>
        <div style={{ fontFamily: F, fontSize: 52, color: GREEN, marginTop: 12 }}>
          <Words text="Leave, approved and counted" start={T.lockup + 8} arrive="rise" />
        </div>
        <div style={{ marginTop: 30 }}><RequestCard approved compact /></div>
      </div>
    </Panel>
  );
};

export const Film: React.FC = () => (
  <AbsoluteFill>
    <Ground color="#F2F7F3" />
    <LoginScene /><QuickScene /><WelcomeScene /><ApplyScene /><SummaryScene /><ReviewScene /><ReportsScene /><LockupScene />
    <Music src="music/bed.mp3" startFrom={2.98} enterAt={0} />
    <Cues cues={[
      { at: 178, ...sfx['mixkit-3124'], volume: db(-14) },
      { at: 330, ...sfx['mixkit-3124'], volume: db(-14) },
      { at: 520, ...sfx['mixkit-3124'], volume: db(-14) },
      { at: 684, ...sfx['mixkit-3124'], volume: db(-14) },
    ]} />
  </AbsoluteFill>
);
export const duration = T.end;
