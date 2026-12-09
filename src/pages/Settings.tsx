import { useEffect, useState } from 'react';
import type { User } from '../types';
import { fmt, hashPassword } from '../lib/core';
import { csvAudit, getDb, saveDb, useDb, userById, verifyLedger } from '../lib/db';
import { consumeInstallEvent, promptInstall } from '../lib/install';
import { currentPush, disablePush, enablePush, pushSupported } from '../lib/push';
import { useSession } from '../state/session';
import { useUI } from '../state/ui';
import { Avatar } from '../components/Avatar';
import { Badge, Button, Card, INPUT_CLS, PageHeader } from '../components/ui';

function useInstallReady(set: (v: boolean) => void) {
  useEffect(() => {
    const onReady = () => set(consumeInstallEvent());
    window.addEventListener('jb-install-ready', onReady);
    return () => window.removeEventListener('jb-install-ready', onReady);
  }, [set]);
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
        ctx.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, size, size);
        resolve(canvas.toDataURL('image/jpeg', 0.82));
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

export function Settings({ user }: { user: User }) {
  return (
    <section id="view-settings" className="flex flex-col gap-5">
      <PageHeader title="Account & Preferences" subtitle="Profile photo, password security, alerts, and activity ledger" />
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
        <Card className="flex flex-col gap-5">
          <h2 className="text-sm font-semibold text-gray-900 dark:text-gray-100 m-0">Profile &amp; security</h2>
          <ProfileBox user={user} />
          <SignOut />
        </Card>
        <Card className="flex flex-col gap-5">
          <h2 className="text-sm font-semibold text-gray-900 dark:text-gray-100 m-0">Alerts &amp; app</h2>
          <Toggles user={user} />
          <InstallBox />
          <div className="pt-4 border-t border-gray-100 dark:border-zinc-800">
            <h3 className="text-sm font-semibold text-gray-900 dark:text-gray-100 m-0">Notifications log</h3>
            <p className="text-xs text-gray-500 mt-0.5 mb-3">Push and in-app alerts for your leave activity.</p>
            <EmailLog />
          </div>
        </Card>
      </div>
      <Card>
        <h2 className="text-sm font-semibold text-gray-900 dark:text-gray-100 m-0 mb-3">Leave Activity Record</h2>
        <AuditList />
      </Card>
    </section>
  );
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
    <div id="profileBox" className="flex flex-col gap-4">
      <div className="flex items-center gap-3.5">
        <Avatar name={liveUser.name} photo={liveUser.photo} size={56} fontSize={18} />
        <div className="min-w-0">
          <div className="text-sm font-semibold text-gray-900 dark:text-gray-100">{liveUser.name}</div>
          <div className="text-xs text-gray-500 dark:text-zinc-400">{liveUser.title} · {liveUser.dept} · {liveUser.reg_number}</div>
          <div className="flex items-center gap-2 mt-1">
            <Badge tone="green">{liveUser.role}</Badge>
            <span className="text-[11px] text-gray-400">Supervisor: {userById(liveUser.supervisorId)?.name || 'HR'}</span>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <label className="inline-flex items-center justify-center rounded-xl border border-gray-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 py-1.5 text-xs font-semibold text-gray-700 dark:text-zinc-200 hover:bg-gray-50 dark:hover:bg-zinc-800 cursor-pointer">
          {liveUser.photo ? 'Change photo' : 'Upload photo'}
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="hidden"
            onChange={(e) => {
              void onPickPhoto(e.target.files?.[0] ?? null);
              e.target.value = '';
            }}
          />
        </label>
        {liveUser.photo ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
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
          </Button>
        ) : null}
      </div>

      <form
        id="pwForm"
        className="grid gap-3 pt-4 border-t border-gray-100 dark:border-zinc-800"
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
        <div className="text-xs font-semibold text-gray-900 dark:text-gray-100">Change password</div>
        <label className="grid gap-1 text-xs font-medium text-gray-600 dark:text-zinc-400">
          Current password
          <input required type="password" className={INPUT_CLS} value={cur} onChange={(e) => setCur(e.target.value)} />
        </label>
        <label className="grid gap-1 text-xs font-medium text-gray-600 dark:text-zinc-400">
          New password (min 8 chars)
          <input required type="password" minLength={8} className={INPUT_CLS} value={nxt} onChange={(e) => setNxt(e.target.value)} />
        </label>
        {err ? <p className="text-xs text-red-600 m-0">{err}</p> : null}
        <Button type="submit" variant="primary" className="w-fit">Update password</Button>
      </form>
    </div>
  );
}

function SignOut() {
  const { signOut } = useSession();
  const { showView, toast } = useUI();
  return (
    <Button
      variant="danger"
      id="logoutBtn"
      className="w-full py-2.5!"
      onClick={() => {
        signOut();
        showView('dashboard');
        toast('Signed out.');
      }}
    >
      Sign out
    </Button>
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
    <div className="flex flex-col gap-3 text-xs">
      <label className="flex items-center justify-between gap-3 cursor-pointer">
        <span className="text-gray-700 dark:text-zinc-200 font-medium">Notification sound</span>
        <input
          type="checkbox"
          className="w-4 h-4 accent-[#046a38]"
          checked={sound}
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
      </label>
      <label className="flex items-center justify-between gap-3">
        <span className="text-gray-700 dark:text-zinc-200 font-medium">In-app notifications</span>
        <input type="checkbox" checked disabled className="w-4 h-4 accent-[#046a38]" />
      </label>
      {pushOk ? (
        <label className="flex items-center justify-between gap-3 cursor-pointer">
          <span className="text-gray-700 dark:text-zinc-200 font-medium">Push alerts on this device</span>
          <input
            type="checkbox"
            className="w-4 h-4 accent-[#046a38]"
            checked={pushOn}
            onChange={(e) => {
              if (e.target.checked) void enablePush(user.id, toast).then((s) => setPushOn(!!s));
              else void disablePush(user.id, toast).then(() => setPushOn(false));
            }}
          />
        </label>
      ) : null}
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
  if (standalone) return <p className="text-xs text-gray-500 m-0">App is installed and running standalone.</p>;
  if (canInstall) return <Button variant="primary" className="w-fit" onClick={() => { void promptInstall(); }}>Install app</Button>;
  return <p className="text-xs text-gray-500 m-0">Install this app from your browser menu to use it offline.</p>;
}

function EmailLog() {
  const db = useDb();
  return (
    <div className="grid gap-2">
      {db.emails.slice(0, 6).map((e, i) => (
        <div key={i} className="rounded-xl border border-gray-100 dark:border-zinc-800 bg-gray-50 dark:bg-zinc-900 p-3 text-xs">
          <div className="font-semibold text-gray-900 dark:text-gray-100">{e.subject}</div>
          <div className="text-[11px] text-gray-400 mt-0.5">To {e.to} · {fmt(e.at)}</div>
          <div className="text-gray-600 dark:text-zinc-300 mt-1">{e.body}</div>
        </div>
      ))}
      {!db.emails.length ? <p className="text-xs text-gray-400 m-0">No notifications yet.</p> : null}
    </div>
  );
}

function AuditList() {
  const db = useDb();
  const { user } = useSession();
  const [q, setQ] = useState('');
  const [verifyOut, setVerifyOut] = useState('');
  if (!user) return null;
  if (user.role === 'EMPLOYEE') return <p className="text-xs text-gray-500 m-0">Record is visible to HR and supervisors.</p>;
  const rows = (db.audit || [])
    .filter((a) => !q.trim() || `${a.actor || ''} ${a.action || ''} ${a.at || ''}`.toLowerCase().includes(q.toLowerCase().trim()))
    .slice(0, 40);

  return (
    <div className="flex flex-col gap-3">
      {user.role === 'HR_MANAGER' ? (
        <div className="flex flex-wrap items-center gap-2">
          <input type="search" placeholder="Search audit ledger..." className={INPUT_CLS + ' flex-1 min-w-[180px] py-1.5! text-xs!'} value={q} onChange={(e) => setQ(e.target.value)} />
          <Button variant="ghost" size="sm" onClick={() => csvAudit()}>Export CSV</Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              const r = verifyLedger();
              setVerifyOut(r.ok ? `OK — ${r.count} entries, chain intact.` : 'Broken at entry ' + r.at);
            }}
          >
            Verify integrity
          </Button>
          {verifyOut ? <span className="text-xs text-emerald-700 dark:text-emerald-400 font-medium">{verifyOut}</span> : null}
        </div>
      ) : null}
      <div className="divide-y divide-gray-100 dark:divide-zinc-800 text-xs">
        {rows.map((a) => (
          <div key={String(a.id)} className="py-2 flex items-center justify-between gap-4">
            <span className="text-gray-400 shrink-0 tabular-nums">{fmt(a.at)}</span>
            <span className="text-gray-700 dark:text-zinc-200 flex-1">{a.actor} — {a.action}</span>
          </div>
        ))}
        {!rows.length ? <p className="text-xs text-gray-400 py-4 m-0">No record entries match.</p> : null}
      </div>
    </div>
  );
}
