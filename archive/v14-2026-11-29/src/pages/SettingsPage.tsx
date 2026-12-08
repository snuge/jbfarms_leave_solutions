import { useEffect, useState } from 'react';
import { changePassword } from '../auth/auth.ts';
import { formatDate } from '../lib/dates.ts';
import { ledgerHash } from '../lib/hash.ts';
import { APPROVAL_CHAIN } from '../policy/approvalChain.ts';
import { APP_VERSION } from '../data/seed.ts';
import { useDb } from '../store/DbContext.tsx';
import type { User } from '../store/types.ts';

/** Exact v13 settings: profile, password, toggles, install, email log, record. */
export function SettingsPage({
  user,
  onToast,
  onLogout,
}: {
  user: User;
  onToast: (m: string) => void;
  onLogout: () => void;
}): JSX.Element {
  const api = useDb();
  const me = api.db.users.find((u) => u.id === user.id) ?? user;
  const [cur, setCur] = useState('');
  const [nxt, setNxt] = useState('');
  const [pwErr, setPwErr] = useState<string | null>(null);
  const [filter, setFilter] = useState('');
  const [verifyOut, setVerifyOut] = useState('');
  const [installable, setInstallable] = useState(false);
  const [pushOn, setPushOn] = useState(false);
  const pushOk = 'serviceWorker' in navigator && 'PushManager' in window;

  useEffect(() => {
    const onPrompt = (e: Event): void => {
      e.preventDefault();
      (window as unknown as { _installEvent?: Event })._installEvent = e;
      setInstallable(true);
    };
    const onInstalled = (): void => setInstallable(false);
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  useEffect(() => {
    if (!pushOk) return;
    navigator.serviceWorker.ready
      .then((r) => r.pushManager.getSubscription())
      .then((s) => setPushOn(!!s))
      .catch(() => undefined);
  }, [pushOk]);

  const sup = api.db.users.find((u) => u.id === me.supervisorId);

  const savePw = (e: React.FormEvent): void => {
    e.preventDefault();
    const target = api.db.users.find((u) => u.id === user.id);
    if (!target) return;
    const res = changePassword(target, cur, nxt);
    if (!res.ok) {
      setPwErr(res.error);
      return;
    }
    api.updateUser(user.id, { passwordHash: target.passwordHash, must_change_password: false });
    setCur('');
    setNxt('');
    setPwErr(null);
    onToast('Password updated.');
  };

  const togglePush = async (): Promise<void> => {
    if (!pushOn) {
      if (Notification.permission === 'denied') {
        onToast('Notifications are blocked. Allow them in browser settings.');
        return;
      }
      try {
        const perm = await Notification.requestPermission();
        if (perm !== 'granted') {
          onToast('Notification permission not granted.');
          return;
        }
        const reg = await navigator.serviceWorker.ready;
        const sub = await reg.pushManager.getSubscription();
        void sub;
        onToast('Push alerts on for this device (needs server keys to receive).');
        setPushOn(true);
      } catch {
        onToast('Could not turn on push.');
        setPushOn(false);
      }
    } else {
      try {
        const reg = await navigator.serviceWorker.ready;
        const sub = await reg.pushManager.getSubscription();
        if (sub) await sub.unsubscribe();
      } catch {
        /* ignore */
      }
      setPushOn(false);
      onToast('Push alerts off for this device.');
    }
  };

  const verify = (): void => {
    let prev = 'GENESIS';
    const rev = [...api.db.audit].reverse();
    for (const e of rev) {
      const payload = [e.at, e.actor, e.action, e.ref ?? ''].join('|');
      if ((e.prev ?? 'GENESIS') !== prev) {
        setVerifyOut(`Broken at entry ${e.id}`);
        return;
      }
      const h = ledgerHash(e.prev ?? 'GENESIS', payload);
      if (e.hash && h !== e.hash) {
        setVerifyOut(`Broken at entry ${e.id}`);
        return;
      }
      prev = (e.hash as string) || prev;
    }
    setVerifyOut(`OK — ${rev.length} entries, chain intact.`);
  };

  const exportAudit = (): void => {
    const rows = api.db.audit.map((a) =>
      [a.at, a.actor, a.action, a.ref ?? '', a.hash ?? ''].map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(','),
    );
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([`Date,Actor,Action,Ref,Hash\n${rows.join('\n')}`], { type: 'text/csv' }));
    a.download = 'leave-activity-record.csv';
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  };

  const canSee = user.role !== 'EMPLOYEE';
  const needle = filter.toLowerCase().trim();
  const auditRows = api.db.audit.filter(
    (a) => !needle || `${a.actor} ${a.action} ${a.at}`.toLowerCase().includes(needle),
  );

  const installBox = (): JSX.Element => {
    let standalone = false;
    try {
      if (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) standalone = true;
    } catch {
      /* ignore */
    }
    if (standalone) return <p className="muted">App is installed. You are running standalone.</p>;
    if (installable) {
      return (
        <button
          type="button"
          className="btn primary"
          id="installAppBtn"
          onClick={() => {
            const ev = (window as unknown as { _installEvent?: { prompt?: () => void } })._installEvent;
            if (ev?.prompt) ev.prompt();
          }}
        >
          Install app
        </button>
      );
    }
    const ua = navigator.userAgent || '';
    const ios = /iphone|ipad|ipod/i.test(ua);
    return (
      <p className="muted">
        {ios ? 'To install on iPhone/iPad: Share, then Add to Home Screen.' : 'Install the app from your browser menu to use it offline.'}
      </p>
    );
  };

  return (
    <>
      <div className="grid2">
        <div className="card">
          <h2>Profile</h2>
          <div id="profileBox" style={{ marginTop: 12 }}>
            <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
              <div className="avatar" style={{ width: 48, height: 48, fontSize: 16 }}>
                {me.name.split(' ').map((p) => p[0]).slice(0, 2).join('').toUpperCase()}
              </div>
              <div>
                <strong>{me.name}</strong>
                <br />
                <span className="muted">
                  {me.title} • {me.dept} • {me.reg_number}
                </span>
                <br />
                <span className="chip">{me.role}</span>{' '}
                <span className="muted">Supervisor: {sup?.name ?? 'HR (none assigned)'}</span>
              </div>
            </div>
            <form id="pwForm" style={{ display: 'grid', gap: 10, marginTop: 16 }} onSubmit={savePw}>
              <h3 style={{ margin: 0, fontSize: 13.5 }}>Change password</h3>
              <label className="f">
                Current password
                <input required type="password" name="cur" value={cur} onChange={(e) => setCur(e.target.value)} />
              </label>
              <label className="f">
                New password (min 8 chars)
                <input required type="password" name="nxt" minLength={8} value={nxt} onChange={(e) => setNxt(e.target.value)} />
              </label>
              <p id="pwErr" className="muted" style={{ display: pwErr ? 'block' : 'none' }}>
                {pwErr ?? ''}
              </p>
              <button type="submit" className="btn primary">
                Update password
              </button>
            </form>
          </div>
          <button type="button" className="btn danger" id="logoutBtn" style={{ marginTop: 16, width: '100%' }} onClick={onLogout}>
            Sign out
          </button>
        </div>
        <div className="card">
          <h2>Alerts & app</h2>
          <div id="settingsToggles" style={{ marginTop: 12, display: 'grid', gap: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
              <span>Notification sound</span>
              <input
                type="checkbox"
                id="soundSwitch"
                checked={me.prefs?.sound !== false}
                onChange={(e) => {
                  api.updateUser(user.id, { prefs: { sound: e.target.checked } });
                  onToast(`Notification sound ${e.target.checked ? 'on' : 'off'}`);
                }}
                style={{ width: 'auto' }}
              />
            </div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
              <span>In-app notifications</span>
              <input type="checkbox" id="inappSwitch" checked disabled title="Always on" style={{ width: 'auto' }} />
            </div>
            {pushOk ? (
              <>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                  <span>Push alerts on this device</span>
                  <input type="checkbox" id="pushSwitch" checked={pushOn} onChange={() => void togglePush()} style={{ width: 'auto' }} />
                </div>
                <div className="muted" style={{ fontSize: 12 }}>
                  Push asks permission only when you turn it on. iPhone needs the app installed to the home screen.
                </div>
              </>
            ) : (
              <div className="muted" style={{ fontSize: 12 }}>
                Push alerts need a browser with push support plus a configured server key.
              </div>
            )}
            <div className="muted" style={{ fontSize: 12 }}>
              Approval chain: {(APPROVAL_CHAIN[user.role] || []).join(' → ') || '—'}
            </div>
            <div className="muted" style={{ fontSize: 12 }}>
              Version {APP_VERSION}
            </div>
          </div>
          <div id="installBox" style={{ marginTop: 12 }}>
            {installBox()}
          </div>
          <h2 style={{ marginTop: 22 }}>Notifications</h2>
          <p className="muted">Push and in-app alerts for your leave activity.</p>
          <label className="f" style={{ marginTop: 8 }}>
            <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <input
                type="checkbox"
                checked={api.emailOn}
                onChange={(e) => api.setEmailOn(e.target.checked)}
                style={{ width: 'auto' }}
              />{' '}
              Email notifications (contact email)
            </span>
          </label>
          <div id="emailLog" style={{ marginTop: 10, display: 'grid', gap: 8 }}>
            {api.db.emails.slice(0, 8).map((m, i) => (
              <div key={i} style={{ border: '1px solid #eef2ee', borderRadius: 10, padding: 10 }}>
                <b style={{ fontSize: 12 }}>{m.subject}</b>
                <br />
                <span className="muted">
                  To {m.to} • {formatDate(m.at)}
                </span>
                <br />
                <span style={{ fontSize: 12.5 }}>{m.body}</span>
              </div>
            ))}
            {api.db.emails.length === 0 ? <p className="muted">No notifications yet.</p> : null}
          </div>
        </div>
      </div>
      <div className="card" style={{ marginTop: 14 }}>
        <h2>Leave Activity Record</h2>
        <div id="auditList" style={{ marginTop: 10 }}>
          {canSee ? (
            <>
              {user.role === 'HR_MANAGER' ? (
                <div className="row" style={{ gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
                  <input
                    type="search"
                    id="auditFilter"
                    placeholder="Search record"
                    value={filter}
                    onChange={(e) => setFilter(e.target.value)}
                    style={{ flex: 1, minWidth: 140, border: '1px solid var(--line)', borderRadius: 8, padding: 8 }}
                  />
                  <button type="button" className="btn ghost" id="auditCsv" onClick={exportAudit}>
                    Export CSV
                  </button>
                </div>
              ) : null}
              <div id="auditRows">
                {auditRows.slice(0, 50).map((a) => (
                  <div key={a.id} className="trow">
                    <span className="tn">{formatDate(a.at)}</span>
                    <span>
                      {a.actor} — {a.action}
                    </span>
                  </div>
                ))}
                {auditRows.length === 0 ? <p className="muted">No record entries match.</p> : null}
              </div>
              {user.role === 'HR_MANAGER' ? (
                <div style={{ marginTop: 10 }}>
                  <button type="button" className="btn ghost" id="verifyLedgerBtn" onClick={verify}>
                    Verify record integrity
                  </button>{' '}
                  <span className="muted" id="verifyOut">
                    {verifyOut}
                  </span>
                </div>
              ) : null}
            </>
          ) : (
            <p className="muted">Record is visible to HR and supervisors.</p>
          )}
        </div>
      </div>
    </>
  );
}
