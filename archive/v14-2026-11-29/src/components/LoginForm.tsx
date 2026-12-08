import { useState } from 'react';
import { login } from '../auth/auth.ts';
import type { User } from '../store/types.ts';

export function LoginForm({ users, onLogin }: { users: User[]; onLogin: (u: User) => void }): JSX.Element {
  const [reg, setReg] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);

  const submit = (e: React.FormEvent): void => {
    e.preventDefault();
    const result = login(users, reg, password);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setError(null);
    onLogin(result.user);
  };

  return (
    <div id="loginScreen" className="loginwrap">
      <div className="logincard">
        <div className="loginleft">
          <img src="logo-full.png" alt="JB Farms Limited logo" />
        </div>
        <div className="loginright">
          <h2 style={{ margin: 0, letterSpacing: '-.02em' }}>Sign in</h2>
          <p className="muted">Use your registration number and password.</p>
          <form id="loginForm" style={{ display: 'grid', gap: 12, marginTop: 16 }} autoComplete="off" onSubmit={submit}>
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
            <p id="loginErr" style={{ color: 'var(--red)', fontSize: 12.5, margin: 0, display: error ? 'block' : 'none' }}>
              {error ?? ''}
            </p>
            <button className="btn primary" style={{ padding: 11 }}>
              Sign in →
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
