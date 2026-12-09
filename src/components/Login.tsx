import { useState } from 'react';
import { useSession } from '../state/session';

export function Login() {
  const { signIn, loginError } = useSession();
  const [reg, setReg] = useState('');
  const [pw, setPw] = useState('');
  return (
    <div id="loginScreen" className="loginwrap">
      <div className="logincard">
        <div className="loginleft">
          <img src="/assets/logo/logo-full.svg" alt="JB Farms Limited logo" />
        </div>
        <div className="loginright">
          <h2 style={{ margin: 0, letterSpacing: '-.02em' }}>Sign in</h2>
          <p className="muted">Use your registration number and password.</p>
          <form
            id="loginForm" style={{ display: 'grid', gap: 12, marginTop: 16 }} autoComplete="off"
            onSubmit={(e) => {
              e.preventDefault();
              signIn(reg, pw);
            }}
          >
            <label className="f">
              Registration number
              <input required name="reg_number" placeholder="JB1001" autoComplete="username" value={reg} onChange={(e) => setReg(e.target.value)} />
            </label>
            <label className="f">
              Password
              <input required type="password" name="password" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} />
            </label>
            <p id="loginErr" style={{ color: 'var(--red)', fontSize: 12.5, margin: 0, display: loginError ? 'block' : 'none' }}>{loginError}</p>
            <button className="btn primary" style={{ padding: 11 }}>Sign in →</button>
          </form>
        </div>
      </div>
    </div>
  );
}
