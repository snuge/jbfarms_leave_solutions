import { useEffect, useState } from 'react';
import type { User } from '../types';
import { fmt } from '../lib/core';
import {
  csvAudit, markNotificationRead, removeMyAvatar, updateMySoundPref,
  uploadMyAvatar, useDb, userById, verifyLedgerAsync,
} from '../lib/db';
import { consumeInstallEvent, promptInstall } from '../lib/install';
import { currentPush, disablePush, enablePush, pushSupported } from '../lib/push';
import { roleLabel, useSession, type ViewKey } from '../state/session';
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

function resizePhoto(file: File): Promise<{ blob: Blob; dataUrl: string }> {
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
          reject(new Error('Canvas unavailable'));
          return;
        }
        const side = Math.min(img.width, img.height);
        ctx.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, size, size);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
        canvas.toBlob(
          (blob) => {
            if (!blob) reject(new Error('Could not encode image'));
            else resolve({ blob, dataUrl });
          },
          'image/jpeg',
          0.82,
        );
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
            <h3 className="text-sm font-semibold text-gray-900 dark:text-gray-100 m-0">Your notifications</h3>
            <p className="text-xs text-gray-500 mt-0.5 mb-3">Recent leave alerts sent to your account.</p>
            <MyNotificationLog user={user} />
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
  const { changePassword } = useSession();
  const { toast } = useUI();
  const [cur, setCur] = useState('');
  const [nxt, setNxt] = useState('');
  const [err, setErr] = useState('');
  const [savingPw, setSavingPw] = useState(false);
  const [savingPhoto, setSavingPhoto] = useState(false);
  const liveUser = db.users.find((x) => x.id === user.id) ?? user;

  async function onPickPhoto(file: File | null) {
    if (!file) return;
    if (!/^image\/(jpeg|png|webp)$/i.test(file.type)) {
      toast('Use a JPG, PNG, or WebP image.');
      return;
    }
    setSavingPhoto(true);
    try {
      const { blob, dataUrl } = await resizePhoto(file);
      const res = await uploadMyAvatar(user.id, blob, dataUrl);
      toast(res.message);
    } catch {
      toast('Could not load that image.');
    } finally {
      setSavingPhoto(false);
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
            <Badge tone="green">{roleLabel(liveUser.role, liveUser.isGM)}</Badge>
            <span className="text-[11px] text-gray-400">Supervisor: {userById(liveUser.supervisorId)?.name || 'HR'}</span>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <label className="inline-flex items-center justify-center rounded-xl border border-gray-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 py-1.5 text-xs font-semibold text-gray-700 dark:text-zinc-200 hover:bg-gray-50 dark:hover:bg-zinc-800 cursor-pointer">
          {savingPhoto ? 'Uploading...' : liveUser.photo ? 'Change photo' : 'Upload photo'}
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="hidden"
            disabled={savingPhoto}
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
            disabled={savingPhoto}
            onClick={async () => {
              setSavingPhoto(true);
              const res = await removeMyAvatar(user.id);
              setSavingPhoto(false);
              toast(res.message);
            }}
          >
            Remove photo
          </Button>
        ) : null}
      </div>

      <form
        id="pwForm"
        className="grid gap-3 pt-4 border-t border-gray-100 dark:border-zinc-800"
        onSubmit={async (e) => {
          e.preventDefault();
          setErr('');
          setSavingPw(true);
          const res = await changePassword(cur, nxt);
          setSavingPw(false);
          if (!res.ok) {
            setErr(res.message);
            return;
          }
          setCur('');
          setNxt('');
          toast(res.message);
        }}
      >
        <div className="text-xs font-semibold text-gray-900 dark:text-gray-100">Change password</div>
        <label className="grid gap-1 text-xs font-medium text-gray-600 dark:text-zinc-400">
          Current password
          <input required type="password" disabled={savingPw} className={INPUT_CLS} value={cur} onChange={(e) => setCur(e.target.value)} />
        </label>
        <label className="grid gap-1 text-xs font-medium text-gray-600 dark:text-zinc-400">
          New password (min 8 chars)
          <input required type="password" minLength={8} disabled={savingPw} className={INPUT_CLS} value={nxt} onChange={(e) => setNxt(e.target.value)} />
        </label>
        {err ? <p className="text-xs text-red-600 m-0">{err}</p> : null}
        <Button type="submit" variant="primary" disabled={savingPw} className="w-fit">
          {savingPw ? 'Updating...' : 'Update password'}
        </Button>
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
      onClick={async () => {
        await signOut();
        showView('dashboard');
        toast('Signed out.');
      }}
    >
      Sign out
    </Button>
  );
}

function Toggles({ user }: { user: User }) {
  const db = useDb();
  const { toast } = useUI();
  const liveUser = db.users.find((x) => x.id === user.id) ?? user;
  const sound = (liveUser.prefs || {}).sound !== false;
  const [pushOn, setPushOn] = useState(false);
  const pushOk = pushSupported();

  useEffect(() => {
    if (!pushOk) return;
    let active = true;
    void currentPush().then((s) => {
      if (active) setPushOn(!!s);
    });
    return () => {
      active = false;
    };
  }, [pushOk]);

  return (
    <div className="flex flex-col gap-3 text-xs">
      <label className="flex items-center justify-between gap-3 cursor-pointer">
        <span className="text-gray-700 dark:text-zinc-200 font-medium">Notification sound</span>
        <input
          type="checkbox"
          className="w-4 h-4 accent-[#046a38]"
          checked={sound}
          onChange={(e) => {
            const on = e.target.checked;
            void updateMySoundPref(user.id, on);
            toast('Notification sound ' + (on ? 'on' : 'off'));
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

function MyNotificationLog({ user }: { user: User }) {
  const db = useDb();
  const { mustChangePassword } = useSession();
  const { showView } = useUI();
  const mine = db.notifications
    .filter((n) => n.userId === user.id)
    .slice(-6)
    .reverse();

  return (
    <div className="grid gap-2">
      {mine.map((n) => (
        <button
          key={n.id}
          type="button"
          onClick={() => {
            void markNotificationRead(n.id);
            if (!mustChangePassword && n.link?.view) {
              showView(n.link.view as ViewKey, n.link.leaveId);
            }
          }}
          className={`text-left rounded-xl border border-gray-100 dark:border-zinc-800 p-3 text-xs transition-colors ${
            n.read ? 'bg-gray-50 dark:bg-zinc-900 hover:bg-gray-100/70' : 'bg-emerald-50/70 dark:bg-emerald-500/10 hover:bg-emerald-50'
          }`}
        >
          <div className="font-semibold text-gray-900 dark:text-gray-100">{n.title}</div>
          <div className="text-[11px] text-gray-400 mt-0.5">{fmt(n.at)}</div>
          <div className="text-gray-600 dark:text-zinc-300 mt-1">{n.body}</div>
        </button>
      ))}
      {!mine.length ? <p className="text-xs text-gray-400 m-0">No notifications yet.</p> : null}
    </div>
  );
}

function AuditList() {
  const db = useDb();
  const { user } = useSession();
  const [q, setQ] = useState('');
  const [verifyOut, setVerifyOut] = useState('');
  const [verifying, setVerifying] = useState(false);
  if (!user) return null;
  if (user.role === 'EMPLOYEE') return <p className="text-xs text-gray-500 m-0">Activity ledger is visible to HR and supervisors.</p>;

  const isHrOrGm = user.role === 'HR_MANAGER' || Boolean(user.isGM);
  const isOrgAdmin = isHrOrGm || user.role === 'HR_OFFICER';
  const scopedAudit = (db.audit || []).filter((a) => {
    if (isOrgAdmin) return true;
    return a.dept === user.dept || a.actorId === user.id || a.actor === user.name;
  });

  const rows = scopedAudit
    .filter((a) => !q.trim() || `${a.actor || ''} ${a.action || ''} ${a.at || ''}`.toLowerCase().includes(q.toLowerCase().trim()))
    .slice(0, 40);

  return (
    <div className="flex flex-col gap-3">
      {isHrOrGm ? (
        <div className="flex flex-wrap items-center gap-2">
          <input type="search" placeholder="Search audit ledger..." className={INPUT_CLS + ' flex-1 min-w-[180px] py-1.5! text-xs!'} value={q} onChange={(e) => setQ(e.target.value)} />
          <Button variant="ghost" size="sm" onClick={() => csvAudit()}>Export CSV</Button>
          <Button
            variant="ghost"
            size="sm"
            disabled={verifying}
            onClick={async () => {
              setVerifying(true);
              const r = await verifyLedgerAsync();
              setVerifying(false);
              setVerifyOut(
                r.ok
                  ? `OK — ${r.count ?? 0} entries, SHA-256 chain intact.`
                  : r.message || `Broken at entry ${r.at ?? '?'}`,
              );
            }}
          >
            {verifying ? 'Verifying...' : 'Verify integrity'}
          </Button>
          {verifyOut ? <span className="text-xs text-emerald-700 dark:text-emerald-400 font-medium">{verifyOut}</span> : null}
        </div>
      ) : (
        <p className="text-xs text-gray-500 m-0">
          Showing {isOrgAdmin ? 'organisation-wide' : `${user.dept} department`} activity entries.
        </p>
      )}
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
