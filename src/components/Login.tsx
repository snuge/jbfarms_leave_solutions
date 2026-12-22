import { useState } from 'react';
import { DEFAULT_PASSWORD, ENABLE_QUICK_SIGN_IN } from '../lib/config';
import { useSession } from '../state/session';

const QUICK_PERSONAS = [
  { label: 'General Manager', reg: 'JB1059', email: 'gm@jbfarms.ng', name: 'Adebayo Falana' },
  { label: 'HR Manager', reg: 'JB1001', email: 'hr@jbfarms.ng', name: 'Adaeze Okafor' },
  { label: 'HR Officer', reg: 'JB1007', email: 'hr.officer1@jbfarms.ng', name: 'Mia Torres' },
  { label: 'Dept Manager', reg: 'JB1009', email: 'mill.manager@jbfarms.ng', name: 'Olumide Bakare' },
  { label: 'Supervisor', reg: 'JB1010', email: 'supervisor.ops@jbfarms.ng', name: 'Bola Adeyemi' },
  { label: 'Employee', reg: 'JB1011', email: 'tunde@jbfarms.ng', name: 'Tunde Alabi' },
] as const;

export function Login() {
  const { signIn, signingIn, loginError } = useSession();
  const [reg, setReg] = useState('');
  const [pw, setPw] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [quickReg, setQuickReg] = useState<string | null>(null);

  async function handleQuickSignIn(persona: (typeof QUICK_PERSONAS)[number]) {
    setQuickReg(persona.reg);
    setReg(persona.reg);
    setPw(DEFAULT_PASSWORD);
    // Pass the persona email directly to skip the resolve_login_email RPC round trip.
    const ok = await signIn(persona.email, DEFAULT_PASSWORD);
    if (!ok) {
      await signIn(persona.reg, DEFAULT_PASSWORD);
    }
    setQuickReg(null);
  }

  return (
    <div
      id="loginScreen"
      className="relative min-h-dvh grid place-items-center p-5 overflow-hidden"
      style={{ background: 'linear-gradient(160deg, #cfe3d4, #e9f4cd 55%, #d9e6dd)' }}
    >
      {/* Subtle centered logo watermark */}
      <div
        id="logoBg"
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 grid place-items-center overflow-hidden"
      >
        <img
          src="/assets/logo/logo-full.svg"
          alt=""
          className="w-[clamp(260px,38vmin,560px)] h-auto opacity-20 translate-x-[4%] translate-y-[3%]"
          style={{ filter: 'drop-shadow(0 24px 48px rgba(11,77,54,0.25)) saturate(1.05)' }}
        />
      </div>

      {/* Glass split card */}
      <div
        className="relative z-10 w-[min(940px,95vw)] grid grid-cols-1 md:grid-cols-[1.08fr_0.92fr] rounded-[20px] overflow-hidden border border-white/75"
        style={{
          background: 'linear-gradient(135deg, rgba(255,255,255,0.74), rgba(255,255,255,0.46) 42%, rgba(255,255,255,0.62))',
          backdropFilter: 'blur(20px) saturate(180%) brightness(1.06)',
          WebkitBackdropFilter: 'blur(20px) saturate(180%) brightness(1.06)',
          boxShadow: '0 10px 34px rgba(30,60,45,0.14), inset 0 1px 0 rgba(255,255,255,0.95)',
        }}
      >
        {/* Left column: JB Farms brand panel + temporary build-mode Quick Sign-In */}
        <div
          className="p-7 flex flex-col justify-between gap-6 text-[#123c2b]"
          style={{
            background: 'linear-gradient(150deg, rgba(238,245,238,0.94), rgba(216,233,222,0.9))',
            backdropFilter: 'blur(12px)',
          }}
        >
          <div className="flex flex-col items-center text-center pt-2">
            <img
              src="/assets/logo/logo-full.svg"
              alt="JB Farms Limited logo"
              className="w-[min(210px,62%)] h-auto block"
            />
          </div>

          {ENABLE_QUICK_SIGN_IN ? (
            <div className="rounded-2xl bg-white/72 border border-[#046a38]/12 p-3.5">
              <div className="flex items-center justify-between gap-2 mb-2.5">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#123c2b]">Quick Sign-In</span>
                <span className="text-[10.5px] font-medium text-[#4b6358]">Build mode · 6 roles</span>
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                {QUICK_PERSONAS.map((p) => {
                  const busy = signingIn && quickReg === p.reg;
                  return (
                    <button
                      key={p.reg}
                      type="button"
                      disabled={signingIn}
                      onClick={() => void handleQuickSignIn(p)}
                      className="text-left rounded-xl border border-[#c8dcd1] bg-white/90 hover:border-[#046a38] hover:bg-[#edf7f1] px-2.5 py-2 transition-colors disabled:opacity-60"
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[11px] font-bold text-[#046a38] truncate">
                          {busy ? 'Signing in...' : p.label}
                        </span>
                        <span className="font-mono text-[10px] text-[#557063] shrink-0">{p.reg}</span>
                      </div>
                      <div className="text-[11px] text-[#1f3b2e] truncate mt-0.5">{p.name}</div>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="rounded-2xl bg-white/72 border border-[#046a38]/12 p-4 flex flex-col gap-2">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#046a38]">
                Staff Leave Portal
              </div>
              <p className="text-xs leading-relaxed text-[#2c4a3d] m-0">
                Submit leave requests, track multi-stage approvals, view department schedules, and download approved leave letters.
              </p>
              <div className="pt-2 mt-1 border-t border-[#046a38]/10 text-[11px] text-[#4b6358]">
                First-time accounts are prompted to set a personal password immediately after sign-in. Contact HR if you need a password reset.
              </div>
            </div>
          )}
        </div>

        {/* Right column: Sign-in form + Eye toggle */}
        <div className="p-7 md:p-8 bg-white/65 flex flex-col justify-center">
          <h2 className="text-[22px] font-semibold tracking-tight text-[#123c2b] m-0">Sign in</h2>
          <p className="text-[13px] text-[#4b6358] mt-1 mb-0">
            Use your JB registration number or work email.
          </p>

          <form
            id="loginForm"
            className="grid gap-3.5 mt-5"
            autoComplete="on"
            onSubmit={(e) => {
              e.preventDefault();
              void signIn(reg, pw);
            }}
          >
            <label className="grid gap-1.5 text-xs font-semibold text-[#1f3b2e]">
              Registration number or email
              <input
                required
                name="reg_number"
                placeholder="JB1001 or name@jbfarms.ng"
                autoComplete="username"
                disabled={signingIn}
                value={reg}
                onChange={(e) => setReg(e.target.value)}
                className="w-full rounded-xl border border-[#c6dad0] bg-white px-3 py-2.5 text-[14px] text-[#11241c] placeholder:text-[#8aa397] focus:border-[#046a38] focus:outline-none focus:ring-2 focus:ring-[#046a38]/20 transition disabled:opacity-60"
              />
            </label>

            <label className="grid gap-1.5 text-xs font-semibold text-[#1f3b2e]">
              Password
              <div className="relative">
                <input
                  required
                  type={showPw ? 'text' : 'password'}
                  name="password"
                  placeholder="Enter your password"
                  autoComplete="current-password"
                  disabled={signingIn}
                  value={pw}
                  onChange={(e) => setPw(e.target.value)}
                  className="w-full rounded-xl border border-[#c6dad0] bg-white pl-3 pr-10 py-2.5 text-[14px] text-[#11241c] placeholder:text-[#8aa397] focus:border-[#046a38] focus:outline-none focus:ring-2 focus:ring-[#046a38]/20 transition disabled:opacity-60"
                />
                <button
                  type="button"
                  onClick={() => setShowPw((v) => !v)}
                  aria-label={showPw ? 'Hide password' : 'Show password'}
                  title={showPw ? 'Hide password' : 'Show password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 w-7 h-7 rounded-lg grid place-items-center text-[#557063] hover:text-[#046a38] hover:bg-emerald-50 transition-colors"
                >
                  {showPw ? (
                    <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M17.94 17.94A10.07 10.07 0 0112 20c-7 0-11-8-11-8a18.45 18.45 0 015.06-5.94M9.9 4.24A9.12 9.12 0 0112 4c7 0 11 8 11 8a18.5 18.5 0 01-2.16 3.19m-6.72-1.07a3 3 0 11-4.24-4.24" />
                      <line x1="1" y1="1" x2="23" y2="23" />
                    </svg>
                  ) : (
                    <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                      <circle cx="12" cy="12" r="3" />
                    </svg>
                  )}
                </button>
              </div>
            </label>

            {loginError ? (
              <p id="loginErr" className="text-xs font-medium text-red-600 m-0">
                {loginError}
              </p>
            ) : null}

            <button
              type="submit"
              disabled={signingIn}
              className="w-full mt-1 rounded-xl bg-[#046a38] hover:bg-[#03532c] text-white font-semibold text-[13.5px] py-2.5 transition-colors shadow-xs disabled:opacity-60"
            >
              {signingIn ? 'Signing in...' : 'Sign in →'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
