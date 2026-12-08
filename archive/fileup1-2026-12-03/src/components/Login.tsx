import { useState } from 'react';
import type { FormEvent } from 'react';
import { useApp } from '../app/store';
import logoFull from '../assets/logo-full.png';

export default function Login() {
  const { login, showView, toast } = useApp();
  const [reg, setReg] = useState('');
  const [password, setPassword] = useState('');
  const [err, setErr] = useState('');

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const r = login(reg, password);
    if (!r.ok) {
      setErr(r.error || 'Invalid registration number or password.');
      return;
    }
    setErr('');
    if (r.mustChangePassword) {
      showView('settings');
      toast('Please set a new password to continue.');
    }
  };

  return (
    <div id="loginScreen" className="loginwrap">
      <div className="logincard">
        <div className="loginleft">
          <img src={logoFull} alt="JB Farms Limited logo" />
        </div>
        <div className="loginright">
          <h2 style={{ margin: 0, letterSpacing: '-.02em' }}>Sign in</h2>
          <p className="muted">Use your registration number and password.</p>
          <form id="loginForm" onSubmit={submit} style={{ display: 'grid', gap: 12, marginTop: 16 }} autoComplete="off">
            <label className="f">
              Registration number
              <input
                required
                name="reg_number"
                placeholder="JB1001"
                autoComplete="username"
                value={reg}
                onChange={(e) => setReg(e.target.value)}
              />
            </label>
            <label className="f">
              Password
              <input
                required
                type="password"
                name="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </label>
            <p style={{ color: 'var(--red)', fontSize: 12.5, margin: 0, display: err ? 'block' : 'none' }}>{err}</p>
            <button className="btn primary" style={{ padding: 11 }}>
              Sign in →
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
