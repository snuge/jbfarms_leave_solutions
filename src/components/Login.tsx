import { useState } from 'react';
import { useSession } from '../state/session';
import { Button, INPUT_CLS } from './ui';

export function Login() {
  const { signIn, loginError } = useSession();
  const [reg, setReg] = useState('');
  const [pw, setPw] = useState('');

  return (
    <div id="loginScreen" className="min-h-dvh grid place-items-center p-6 bg-gradient-to-br from-[#edf6ef] via-[#f6f7f8] to-[#eef5e8] dark:from-[#111214] dark:via-[#111214] dark:to-[#141816]">
      <div className="w-full max-w-[840px] grid grid-cols-1 md:grid-cols-2 rounded-3xl overflow-hidden border border-gray-200 dark:border-zinc-800 bg-white dark:bg-[#181a1d] shadow-xl">
        <div className="flex flex-col items-center justify-center p-10 bg-gradient-to-br from-[#f2faf4] via-[#e4f3e8] to-[#eef6e0] dark:from-[#14201a] dark:to-[#181a1d] border-b md:border-b-0 md:border-r border-gray-200 dark:border-zinc-800">
          <img src="/assets/logo/logo-full.svg" alt="JB Farms Limited" className="w-56 max-w-[75%] h-auto" />
        </div>
        <div className="p-8 sm:p-10 flex flex-col justify-center">
          <h2 className="text-2xl font-semibold tracking-tight text-gray-900 dark:text-gray-100 m-0">Sign in</h2>
          <p className="text-sm text-gray-500 dark:text-zinc-400 mt-1.5 mb-0">Use your registration number and password.</p>
          <form
            id="loginForm"
            className="grid gap-4 mt-6"
            autoComplete="off"
            onSubmit={(e) => {
              e.preventDefault();
              signIn(reg, pw);
            }}
          >
            <label className="grid gap-1.5 text-xs font-semibold text-gray-700 dark:text-zinc-300">
              Registration number
              <input
                required
                name="reg_number"
                placeholder="JB1001"
                autoComplete="username"
                className={INPUT_CLS}
                value={reg}
                onChange={(e) => setReg(e.target.value)}
              />
            </label>
            <label className="grid gap-1.5 text-xs font-semibold text-gray-700 dark:text-zinc-300">
              Password
              <input
                required
                type="password"
                name="password"
                autoComplete="current-password"
                className={INPUT_CLS}
                value={pw}
                onChange={(e) => setPw(e.target.value)}
              />
            </label>
            {loginError ? <p id="loginErr" className="text-xs font-medium text-red-600 m-0">{loginError}</p> : null}
            <Button type="submit" variant="primary" className="w-full py-2.5 text-sm mt-1">
              Sign in →
            </Button>
          </form>
        </div>
      </div>
    </div>
  );
}
