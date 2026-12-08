// Port of js/pages/settings.js — profile, password, prefs, record, email log.
import { useState } from 'react';
import { useApp } from '../app/store';
import { verifyLedger, csvCell, downloadCsv } from './settingsUtil';
import { initials } from '../lib/avatar';
import { fmt } from '../lib/dates';
import { hashPassword, verifyPassword } from '../lib/auth';
import { saveDB } from '../lib/store';
import { pushCurrent, pushDisable, pushEnable, pushSupported } from '../lib/push';
import { useEffect } from 'react';
import { userById } from '../lib/utils';
import { APPROVAL_CHAIN, APP_VERSION } from '../lib/config';

export default function Settings() {
  const { db, currentUser, commit, toast, logout } = useApp();
  const [auditQ, setAuditQ] = useState('');
  const [verifyOut, setVerifyOut] = useState('');
  const [pushOn, setPushOn] = useState(false);
  const [pushKnown, setPushKnown] = useState(false);

  useEffect(() => {
    let live = true;
    pushCurrent()
      .then((s) => {
        if (live) {
          setPushOn(!!s);
          setPushKnown(true);
        }
      })
      .catch(() => {
        if (live) setPushKnown(true);
      });
    return () => {
      live = false;
    };
  }, []);

  if (!currentUser) return null;

  const changePw = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const cur = String(fd.get('cur') || '');
    const nxt = String(fd.get('nxt') || '');
    const err = document.getElementById('pwErr');
    if (!verifyPassword(currentUser, cur)) {
      if (err) {
        err.textContent = 'Current password is wrong.';
        err.style.display = 'block';
      }
      return;
    }
    if (nxt.length < 8) {
      if (err) {
        err.textContent = 'Use at least 8 characters.';
        err.style.display = 'block';
      }
      return;
    }
    commit((d) => {
      const u = userById(d, currentUser.id);
      if (!u) return;
      u.passwordHash = hashPassword(nxt);
      u.must_change_password = false;
      saveDB(d);
    });
    if (err) err.style.display = 'none';
    toast('Password updated.');
    e.currentTarget.reset();
  };

  const canSee = currentUser.role !== 'EMPLOYEE';
  const rows = (db.audit || []).filter((a) =>
    !auditQ.trim() ? true : ((a.actor || '') + ' ' + (a.action || '') + ' ' + (a.at || '')).toLowerCase().includes(auditQ.toLowerCase().trim()),
  );

  const auditCsv = () => {
    const lines = (db.audit || []).map((a) =>
      [a.at, a.actor, a.action, a.ref || '', a.hash || ''].map(csvCell).join(','),
    );
    downloadCsv('leave-activity-record.csv', ['Date,Actor,Action,Ref,Hash', ...lines]);
  };

  return (
    <>
      <div className="grid2">
        <div className="card">
          <h2>Profile</h2>
          <div id="profileBox" style={{ marginTop: 12 }}>
            <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
              <div className="avatar" style={{ width: 48, height: 48, fontSize: 16 }}>
                {initials(currentUser.name)}
              </div>
              <div>
                <strong>{currentUser.name}</strong>
                <br />
                <span className="muted">
                  {currentUser.title} • {currentUser.dept} • {currentUser.reg_number || ''}
                </span>
                <br />
                <span className="chip">{currentUser.role}</span>{' '}
                <span className="muted">Supervisor: {userById(db, currentUser.supervisorId)?.name || 'HR (none assigned)'}</span>
              </div>
            </div>
            <form id="pwForm" style={{ display: 'grid', gap: 10, marginTop: 16 }} onSubmit={changePw}>
              <h3 style={{ margin: 0, fontSize: 13.5 }}>Change password</h3>
              <label className="f">
                Current password
                <input required type="password" name="cur" />
              </label>
              <label className="f">
                New password (min 8 chars)
                <input required type="password" name="nxt" minLength={8} />
              </label>
              <p id="pwErr" className="muted" style={{ display: 'none' }} />
              <button className="btn primary">Update password</button>
            </form>
          </div>
          <button className="btn danger" id="logoutBtn" style={{ marginTop: 16, width: '100%' }} onClick={logout}>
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
                checked={(currentUser.prefs || {}).sound !== false}
                onChange={(e) => {
                  commit((d) => {
                    const u = userById(d, currentUser.id);
                    if (!u) return;
                    u.prefs = u.prefs || { sound: true };
                    u.prefs.sound = e.target.checked;
                    saveDB(d);
                  });
                  toast('Notification sound ' + (e.target.checked ? 'on' : 'off'));
                }}
                style={{ width: 'auto' }}
              />
            </div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
              <span>In-app notifications</span>
              <input type="checkbox" id="inappSwitch" checked disabled title="Always on" style={{ width: 'auto' }} />
            </div>
            {pushSupported() ? (
              <>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                  <span>Push alerts on this device</span>
                  <input
                    type="checkbox"
                    id="pushSwitch"
                    checked={pushKnown && pushOn}
                    onChange={(e) => {
                      if (e.target.checked) {
                        void pushEnable(db, currentUser.id, toast, () => saveDB(db)).then((s) => {
                          if (s) setPushOn(true);
                        });
                      } else {
                        void pushDisable(db, currentUser.id, toast, () => saveDB(db)).then(() => setPushOn(false));
                      }
                    }}
                    style={{ width: 'auto' }}
                  />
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
              Approval chain: {(APPROVAL_CHAIN[currentUser.role] || []).join(' → ') || '—'}
            </div>
            <div className="muted" style={{ fontSize: 12 }}>
              Version {APP_VERSION}
            </div>
          </div>
          <div id="installBox" style={{ marginTop: 12 }}>
            <InstallBox />
          </div>
          <h2 style={{ marginTop: 22 }}>Notifications</h2>
          <p className="muted">Push and in-app alerts for your leave activity.</p>
          <div id="emailLog" style={{ marginTop: 10, display: 'grid', gap: 8 }}>
            {db.emails.slice(0, 8).map((m, i) => (
              <div key={i} style={{ border: '1px solid #eef2ee', borderRadius: 10, padding: 10 }}>
                <b style={{ fontSize: 12 }}>{m.subject}</b>
                <br />
                <span className="muted">
                  To {m.to} • {fmt(m.at)}
                </span>
                <br />
                <span style={{ fontSize: 12.5 }}>{m.body}</span>
              </div>
            ))}
            {!db.emails.length && <p className="muted">No notifications yet.</p>}
          </div>
        </div>
      </div>
      <div className="card" style={{ marginTop: 14 }}>
        <h2>Leave Activity Record</h2>
        <div id="auditList" style={{ marginTop: 10 }}>
          {canSee ? (
            <>
              {currentUser.role === 'HR_MANAGER' && (
                <div className="row" style={{ gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
                  <input
                    type="search"
                    id="auditFilter"
                    placeholder="Search record"
                    value={auditQ}
                    onChange={(e) => setAuditQ(e.target.value)}
                    style={{ flex: 1, minWidth: 140, border: '1px solid var(--line)', borderRadius: 8, padding: 8 }}
                  />
                  <button className="btn ghost" id="auditCsv" onClick={auditCsv}>
                    Export CSV
                  </button>
                </div>
              )}
              <div id="auditRows">
                {rows.slice(0, 50).map((a) => (
                  <div className="trow" key={String(a.id)}>
                    <span className="tn">{fmt(a.at)}</span>
                    <span>
                      {a.actor} — {a.action}
                    </span>
                  </div>
                ))}
                {!rows.length && <p className="muted">No record entries match.</p>}
              </div>
              {currentUser.role === 'HR_MANAGER' && (
                <div style={{ marginTop: 10 }}>
                  <button
                    className="btn ghost"
                    id="verifyLedgerBtn"
                    onClick={() => {
                      const r = verifyLedger(db);
                      setVerifyOut(r.ok ? 'OK — ' + r.count + ' entries, chain intact.' : 'Broken at entry ' + r.at);
                    }}
                  >
                    Verify record integrity
                  </button>{' '}
                  <span className="muted" id="verifyOut">
                    {verifyOut}
                  </span>
                </div>
              )}
            </>
          ) : (
            <p className="muted">Record is visible to HR and supervisors.</p>
          )}
        </div>
      </div>
    </>
  );
}

function InstallBox() {
  const [mode, setMode] = useState<'none' | 'installed' | 'prompt' | 'ios' | 'hint'>('none');
  useEffect(() => {
    try {
      if (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) {
        setMode('installed');
        return;
      }
    } catch {
      /* ignore */
    }
    setMode(/iphone|ipad|ipod/i.test(navigator.userAgent || '') ? 'ios' : 'hint');
  }, []);
  if (mode === 'installed') return <p className="muted">App is installed. You are running standalone.</p>;
  if (mode === 'ios') return <p className="muted">To install on iPhone/iPad: Share, then Add to Home Screen.</p>;
  return <p className="muted">Install the app from your browser menu to use it offline.</p>;
}
