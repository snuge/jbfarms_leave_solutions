import { useEffect, useState } from 'react';

function useInstallReady(set: (v: boolean) => void) {
  useEffect(() => {
    const onReady = () => set(consumeInstallEvent());
    window.addEventListener('jb-install-ready', onReady);
    return () => window.removeEventListener('jb-install-ready', onReady);
  }, [set]);
}
import type { User } from '../types';
import { fmt, hashPassword } from '../lib/core';
import { csvAudit, getDb, saveDb, useDb, userById, verifyLedger } from '../lib/db';
import { consumeInstallEvent, promptInstall } from '../lib/install';
import { currentPush, disablePush, enablePush, pushSupported } from '../lib/push';
import { useSession } from '../state/session';
import { useUI } from '../state/ui';
import { Avatar } from '../components/Avatar';

export function Settings({ user }: { user: User }) {
  return (
    <section className="view active" id="view-settings">
      <div className="grid2">
        <div className="card">
          <h2>Profile</h2>
          <ProfileBox user={user} />
          <SignOut />
        </div>
        <div className="card">
          <h2>Alerts &amp; app</h2>
          <Toggles user={user} />
          <InstallBox />
          <h2 style={{ marginTop: 22 }}>Notifications</h2>
          <p className="muted">Push and in-app alerts for your leave activity.</p>
          <EmailLog />
        </div>
      </div>
      <div className="card" style={{ marginTop: 14 }}>
        <h2>Leave Activity Record</h2>
        <AuditList />
      </div>
    </section>
  );
}

function resizePhoto(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read image'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image'));
      img.onload = () => {
        const size = 180;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result || ''));
          return;
        }
        const side = Math.min(img.width, img.height);
        const sx = (img.width - side) / 2;
        const sy = (img.height - side) / 2;
        ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);
        resolve(canvas.toDataURL('image/jpeg', 0.82));
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

function ProfileBox({ user }: { user: User }) {
  const db = useDb();
  const { toast } = useUI();
  const [cur, setCur] = useState('');
  const [nxt, setNxt] = useState('');
  const [err, setErr] = useState('');
  const liveUser = db.users.find((x) => x.id === user.id) ?? user;

  async function onPickPhoto(file: File | null) {
    if (!file) return;
    if (!/^image\/(jpeg|png|webp)$/i.test(file.type)) {
      toast('Use a JPG, PNG, or WebP image.');
      return;
    }
    try {
      const dataUrl = await resizePhoto(file);
      const d = getDb();
      const u = d.users.find((x) => x.id === user.id);
      if (u) {
        u.photo = dataUrl;
        saveDb();
        toast('Profile photo updated.');
      }
    } catch {
      toast('Could not load that image.');
    }
  }

  return (
    <>
      <div id="profileBox" style={{ marginTop: 12 }}>
        <div style={{ display: 'flex', gap: 14, alignItems: 'center', flexWrap: 'wrap' }}>
          <Avatar name={liveUser.name} photo={liveUser.photo} size={56} fontSize={18} />
          <div style={{ flex: 1, minWidth: 180 }}>
            <strong>{liveUser.name}</strong><br />
            <span className="muted">{liveUser.title} • {liveUser.dept} • {liveUser.reg_number || ''}</span><br />
            <span className="chip">{liveUser.role}</span>{' '}
            <span className="muted">Supervisor: {userById(liveUser.supervisorId)?.name || 'HR (none assigned)'}</span>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 12, flexWrap: 'wrap' }}>
          <label className="btn ghost" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
            {liveUser.photo ? 'Change photo' : 'Upload photo'}
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              style={{ display: 'none' }}
              onChange={(e) => {
                void onPickPhoto(e.target.files?.[0] ?? null);
                e.target.value = '';
              }}
            />
          </label>
          {liveUser.photo ? (
            <button
              type="button"
              className="btn ghost"
              onClick={() => {
                const d = getDb();
                const u = d.users.find((x) => x.id === user.id);
                if (u) {
                  u.photo = null;
                  saveDb();
                  toast('Profile photo removed.');
                }
              }}
            >
              Remove photo
            </button>
          ) : null}
        </div>
        <form
          id="pwForm" style={{ display: 'grid', gap: 10, marginTop: 16 }}
          onSubmit={(e) => {
            e.preventDefault();
            if (user.passwordHash !== hashPassword(cur)) {
              setErr('Current password is wrong.');
              return;
            }
            if (nxt.length < 8) {
              setErr('Use at least 8 characters.');
              return;
            }
            const d = getDb();
            const u = d.users.find((x) => x.id === user.id);
            if (u) {
              u.passwordHash = hashPassword(nxt);
              u.must_change_password = false;
              saveDb();
            }
            setErr('');
            setCur('');
            setNxt('');
            toast('Password updated.');
          }}
        >
          <h3 style={{ margin: 0, fontSize: 13.5 }}>Change password</h3>
          <label className="f">Current password<input required type="password" name="cur" value={cur} onChange={(e) => setCur(e.target.value)} /></label>
          <label className="f">New password (min 8 chars)<input required type="password" name="nxt" minLength={8} value={nxt} onChange={(e) => setNxt(e.target.value)} /></label>
          <p id="pwErr" className="muted" style={{ display: err ? 'block' : 'none' }}>{err}</p>
          <button className="btn primary">Update password</button>
        </form>
      </div>
    </>
  );
}

function SignOut() {
  const { signOut } = useSession();
  const { showView, toast } = useUI();
  return (
    <button
      className="btn danger" id="logoutBtn" style={{ marginTop: 16, width: '100%' }}
      onClick={() => {
        signOut();
        showView('dashboard');
        toast('Signed out.');
      }}
    >
      Sign out
    </button>
  );
}

function Toggles({ user }: { user: User }) {
  const { toast } = useUI();
  const [sound, setSound] = useState((user.prefs || {}).sound !== false);
  const [pushOn, setPushOn] = useState(false);
  const [pushKnown, setPushKnown] = useState(false);
  const pushOk = pushSupported();
  if (!pushKnown) {
    void currentPush().then((s) => {
      setPushOn(!!s);
      setPushKnown(true);
    });
  }
  return (
    <div id="settingsToggles" style={{ marginTop: 12, display: 'grid', gap: 12 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
        <span>Notification sound</span>
        <input
          type="checkbox" id="soundSwitch" style={{ width: 'auto' }} checked={sound}
          onChange={(e) => {
            const d = getDb();
            const u = d.users.find((x) => x.id === user.id);
            if (u) {
              u.prefs = u.prefs || { sound: true };
              u.prefs.sound = e.target.checked;
              saveDb();
            }
            setSound(e.target.checked);
            toast('Notification sound ' + (e.target.checked ? 'on' : 'off'));
          }}
        />
      </div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
        <span>In-app notifications</span>
        <input type="checkbox" id="inappSwitch" checked disabled title="Always on" style={{ width: 'auto' }} />
      </div>
      {pushOk ? (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
          <span>Push alerts on this device</span>
          <input
            type="checkbox" id="pushSwitch" style={{ width: 'auto' }} checked={pushOn}
            onChange={(e) => {
              if (e.target.checked) {
                void enablePush(user.id, toast).then((s) => setPushOn(!!s));
              } else {
                void disablePush(user.id, toast).then(() => setPushOn(false));
              }
            }}
          />
        </div>
      ) : null}
      {!pushOk ? <div className="muted" style={{ fontSize: 12 }}>Push alerts need a browser with push support plus a configured server key.</div> : <div className="muted" style={{ fontSize: 12 }}>Push asks permission only when you turn it on. iPhone needs the app installed to the home screen.</div>}
      <div className="muted" style={{ fontSize: 12 }}>Version V15</div>
    </div>
  );
}

function InstallBox() {
  const [standalone] = useState(() => {
    try {
      return matchMedia('(display-mode: standalone)').matches;
    } catch {
      return false;
    }
  });
  const [canInstall, setCanInstall] = useState(() => consumeInstallEvent());
  useInstallReady(setCanInstall);
  if (standalone) return <div id="installBox" style={{ marginTop: 12 }}><p className="muted">App is installed. You are running standalone.</p></div>;
  if (canInstall) {
    return (
      <div id="installBox" style={{ marginTop: 12 }}>
        <button className="btn primary" onClick={() => { void promptInstall(); }}>
          Install app
        </button>
      </div>
    );
  }
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent || '');
  return <div id="installBox" style={{ marginTop: 12 }}>{ios ? <p className="muted">To install on iPhone/iPad: Share, then Add to Home Screen.</p> : <p className="muted">Install the app from your browser menu to use it offline.</p>}</div>;
}

function EmailLog() {
  const db = useDb();
  return (
    <div id="emailLog" style={{ marginTop: 10, display: 'grid', gap: 8 }}>
      {db.emails.slice(0, 8).map((e, i) => (
        <div key={i} style={{ border: '1px solid #eef2ee', borderRadius: 10, padding: 10 }}>
          <b style={{ fontSize: 12 }}>{e.subject}</b><br />
          <span className="muted">To {e.to} • {fmt(e.at)}</span><br />
          <span style={{ fontSize: 12.5 }}>{e.body}</span>
        </div>
      ))}
      {!db.emails.length ? <p className="muted">No notifications yet.</p> : null}
    </div>
  );
}

function AuditList() {
  const db = useDb();
  const { user } = useSession();
  const [q, setQ] = useState('');
  const [verifyOut, setVerifyOut] = useState('');
  if (!user) return null;
  const canSee = user.role !== 'EMPLOYEE';
  const rows = (db.audit || []).filter((a) => !q.trim() || ((a.actor || '') + ' ' + (a.action || '') + ' ' + (a.at || '')).toLowerCase().includes(q.toLowerCase().trim())).slice(0, 50);
  if (!canSee) return <p className="muted">Record is visible to HR and supervisors.</p>;
  return (
    <div id="auditList" style={{ marginTop: 10 }}>
      {user.role === 'HR_MANAGER' ? (
        <div className="row" style={{ gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
          <input type="search" id="auditFilter" placeholder="Search record" value={q} onChange={(e) => setQ(e.target.value)} style={{ flex: 1, minWidth: 140, border: '1px solid var(--line)', borderRadius: 8, padding: 8 }} />
          <button className="btn ghost" onClick={() => csvAudit()}>Export CSV</button>
        </div>
      ) : null}
      <div id="auditRows">
        {rows.map((a) => (
          <div className="trow" key={String(a.id)}><span className="tn">{fmt(a.at)}</span><span>{a.actor} — {a.action}</span></div>
        ))}
        {!rows.length ? <p className="muted">No record entries match.</p> : null}
      </div>
      {user.role === 'HR_MANAGER' ? (
        <div style={{ marginTop: 10 }}>
          <button
            className="btn ghost"
            onClick={() => {
              const r = verifyLedger();
              setVerifyOut(r.ok ? `OK — ${r.count} entries, chain intact.` : 'Broken at entry ' + r.at);
            }}
          >
            Verify record integrity
          </button>{' '}
          <span className="muted" id="verifyOut">{verifyOut}</span>
        </div>
      ) : null}
    </div>
  );
}

