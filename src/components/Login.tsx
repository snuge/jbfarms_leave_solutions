import { useState } from 'react';
import { useSession } from '../state/session';

export function Login() {
  const { signIn, signingIn, loginError } = useSession();
  const [reg, setReg] = useState('');
  const [pw, setPw] = useState('');
  const [showPw, setShowPw] = useState(false);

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
        className="relative z-10 w-[min(900px,95vw)] grid grid-cols-1 md:grid-cols-[1.05fr_0.95fr] rounded-[20px] overflow-hidden border border-white/75"
        style={{
          background: 'linear-gradient(135deg, rgba(255,255,255,0.74), rgba(255,255,255,0.46) 42%, rgba(255,255,255,0.62))',
          backdropFilter: 'blur(20px) saturate(180%) brightness(1.06)',
          WebkitBackdropFilter: 'blur(20px) saturate(180%) brightness(1.06)',
          boxShadow: '0 10px 34px rgba(30,60,45,0.14), inset 0 1px 0 rgba(255,255,255,0.95)',
        }}
      >
        {/* Left column: JB Farms brand panel */}
        <div
          className="p-8 flex flex-col justify-between gap-7 text-[#123c2b]"
          style={{
            background: 'linear-gradient(150deg, rgba(238,245,238,0.94), rgba(216,233,222,0.9))',
            backdropFilter: 'blur(12px)',
          }}
        >
          <div className="flex flex-col items-center text-center pt-4">
            <img
              src="/assets/logo/logo-full.svg"
              alt="JB Farms Limited logo"
              className="w-[min(220px,64%)] h-auto block"
            />
          </div>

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
        </div>

        {/* Right column: Sign-in form + Eye toggle */}
        <div className="p-7 md:p-9 bg-white/65 flex flex-col justify-center">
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
