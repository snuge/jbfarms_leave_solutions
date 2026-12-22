import { useEffect, useState, type FormEvent } from 'react';
import type { User } from '../types';
import { fmt, todayISO } from '../lib/core';
import {
  csvAudit, flushEmailOutbox, markNotificationRead, removeMyAvatar,
  revokeDelegation, rolloverEntitlements, saveAppSettings, updateMySoundPref,
  uploadMyAvatar, upsertDelegation, useDb, userById, verifyLedgerAsync,
} from '../lib/db';
import { consumeInstallEvent, promptInstall } from '../lib/install';
import { currentPush, disablePush, enablePush, pushSupported } from '../lib/push';
import { roleLabel, useSession, type ViewKey } from '../state/session';
import { useUI } from '../state/ui';
import { Avatar } from '../components/Avatar';
import { Badge, Button, Card, INPUT_CLS, PageHeader, SELECT_CLS } from '../components/ui';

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
  const isHrOrGm = user.role === 'HR_MANAGER' || Boolean(user.isGM);
  const canDelegate = isHrOrGm || user.role === 'SUPERVISOR' || user.role === 'MANAGER';

  return (
    <section id="view-settings" className="flex flex-col gap-5">
      <PageHeader title="Account & Preferences" subtitle="Profile photo, password security, delegations, organisation policy, and activity ledger" />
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

      {canDelegate ? (
        <div className={`grid grid-cols-1 ${isHrOrGm ? 'lg:grid-cols-2' : ''} gap-5 items-start`}>
          <DelegationCard user={user} isHrOrGm={isHrOrGm} />
          {isHrOrGm ? <OrgSettingsCard user={user} /> : null}
        </div>
      ) : null}

      {isHrOrGm ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
          <RolloverCard user={user} />
          <EmailQueueCard />
        </div>
      ) : null}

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

function DelegationCard({ user, isHrOrGm }: { user: User; isHrOrGm: boolean }) {
  const db = useDb();
  const { toast } = useUI();
  const [delegatorId, setDelegatorId] = useState<number>(user.id);
  const [delegateId, setDelegateId] = useState<string>('');
  const [startDate, setStartDate] = useState<string>(todayISO());
  const [endDate, setEndDate] = useState<string>(todayISO());
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);

  const approvers = db.users
    .filter((u) => u.active && (u.isGM || u.role === 'HR_MANAGER' || u.role === 'MANAGER' || u.role === 'SUPERVISOR'))
    .sort((a, b) => a.name.localeCompare(b.name));

  const effectiveDelegatorId = isHrOrGm ? delegatorId : user.id;
  const delegateChoices = db.users
    .filter(
      (u) =>
        u.active &&
        (u.isGM || u.role === 'HR_MANAGER' || u.role === 'MANAGER' || u.role === 'SUPERVISOR') &&
        u.id !== effectiveDelegatorId,
    )
    .sort((a, b) => a.name.localeCompare(b.name));

  const activeList = (db.delegations || []).filter(
    (d) => d.active && (isHrOrGm || d.delegatorId === user.id || d.delegateId === user.id),
  );

  async function onSave(e: FormEvent) {
    e.preventDefault();
    if (!delegateId) {
      toast('Select an acting approver.');
      return;
    }
    setSaving(true);
    const res = await upsertDelegation(user, {
      delegatorId: effectiveDelegatorId,
      delegateId: Number(delegateId),
      startDate,
      endDate,
      note: note.trim(),
    });
    setSaving(false);
    toast(res.message);
    if (res.ok) {
      setDelegateId('');
      setNote('');
    }
  }

  return (
    <Card className="flex flex-col gap-4">
      <div>
        <h2 className="text-sm font-semibold text-gray-900 dark:text-gray-100 m-0">Acting Approver Delegation</h2>
        <p className="text-xs text-gray-500 mt-0.5 m-0">
          Temporarily route approval decisions to an acting colleague while an approver is away.
        </p>
      </div>

      <form className="grid gap-3" onSubmit={(e) => void onSave(e)}>
        {isHrOrGm ? (
          <label className="grid gap-1 text-xs font-medium text-gray-600 dark:text-zinc-400">
            Approver being covered
            <select
              className={SELECT_CLS + ' w-full py-2!'}
              value={delegatorId}
              disabled={saving}
              onChange={(e) => {
                setDelegatorId(Number(e.target.value));
                setDelegateId('');
              }}
            >
              {approvers.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} ({roleLabel(a.role, a.isGM)} · {a.dept})
                </option>
              ))}
            </select>
          </label>
        ) : null}

        <label className="grid gap-1 text-xs font-medium text-gray-600 dark:text-zinc-400">
          Acting delegate
          <select
            required
            className={SELECT_CLS + ' w-full py-2!'}
            value={delegateId}
            disabled={saving}
            onChange={(e) => setDelegateId(e.target.value)}
          >
            <option value="">Select acting approver...</option>
            {delegateChoices.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} ({c.title || roleLabel(c.role, c.isGM)} · {c.dept})
              </option>
            ))}
          </select>
        </label>

        <div className="grid grid-cols-2 gap-3">
          <label className="grid gap-1 text-xs font-medium text-gray-600 dark:text-zinc-400">
            Start date
            <input type="date" required className={INPUT_CLS} value={startDate} disabled={saving} onChange={(e) => setStartDate(e.target.value)} />
          </label>
          <label className="grid gap-1 text-xs font-medium text-gray-600 dark:text-zinc-400">
            End date
            <input type="date" required min={startDate} className={INPUT_CLS} value={endDate} disabled={saving} onChange={(e) => setEndDate(e.target.value)} />
          </label>
        </div>

        <label className="grid gap-1 text-xs font-medium text-gray-600 dark:text-zinc-400">
          Note (optional)
          <input
            type="text"
            className={INPUT_CLS}
            placeholder="e.g. Covering during annual leave"
            value={note}
            disabled={saving}
            onChange={(e) => setNote(e.target.value)}
          />
        </label>

        <Button type="submit" variant="primary" disabled={saving} className="w-fit">
          {saving ? 'Saving...' : 'Assign acting approver'}
        </Button>
      </form>

      <div className="pt-3 border-t border-gray-100 dark:border-zinc-800 flex flex-col gap-2">
        <div className="text-xs font-semibold text-gray-900 dark:text-gray-100">Active delegations</div>
        {!activeList.length ? (
          <p className="text-xs text-gray-400 m-0">No active delegations.</p>
        ) : (
          activeList.map((d) => {
            const fromUser = userById(d.delegatorId);
            const toUser = userById(d.delegateId);
            const canRevoke = isHrOrGm || d.delegatorId === user.id;
            return (
              <div
                key={d.id}
                className="flex items-center justify-between gap-3 rounded-xl border border-gray-100 dark:border-zinc-800 bg-gray-50/70 dark:bg-zinc-900 px-3 py-2 text-xs"
              >
                <div className="min-w-0">
                  <div className="font-semibold text-gray-900 dark:text-gray-100 truncate">
                    {fromUser?.name || `#${d.delegatorId}`} → {toUser?.name || `#${d.delegateId}`}
                  </div>
                  <div className="text-[11px] text-gray-500">
                    {fmt(d.startDate)} to {fmt(d.endDate)}{d.note ? ` · ${d.note}` : ''}
                  </div>
                </div>
                {canRevoke ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={async () => {
                      const res = await revokeDelegation(user, d.id);
                      toast(res.message);
                    }}
                  >
                    Revoke
                  </Button>
                ) : null}
              </div>
            );
          })
        )}
      </div>
    </Card>
  );
}

function OrgSettingsCard({ user }: { user: User }) {
  const db = useDb();
  const { toast } = useUI();
  const s = db.settings;
  const [officeAddr, setOfficeAddr] = useState(s?.letter.officeAddr || '');
  const [signName, setSignName] = useState(s?.letter.signName || '');
  const [signTitle, setSignTitle] = useState(s?.letter.signTitle || '');
  const [noticeDays, setNoticeDays] = useState(String(s?.policy.annualNoticeDays ?? 14));
  const [forcePw, setForcePw] = useState(s?.policy.forcePasswordChangeOnFirstLogin !== false);
  const [enforceElig, setEnforceElig] = useState(s?.policy.enforceEligibility !== false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!s) return;
    setOfficeAddr(s.letter.officeAddr);
    setSignName(s.letter.signName);
    setSignTitle(s.letter.signTitle);
    setNoticeDays(String(s.policy.annualNoticeDays));
    setForcePw(s.policy.forcePasswordChangeOnFirstLogin);
    setEnforceElig(s.policy.enforceEligibility);
  }, [s]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    const res = await saveAppSettings(user, {
      officeAddr,
      signName,
      signTitle,
      annualNoticeDays: Math.max(0, Math.min(90, Number(noticeDays) || 0)),
      forcePasswordChangeOnFirstLogin: forcePw,
      enforceEligibility: enforceElig,
    });
    setSaving(false);
    toast(res.message);
  }

  return (
    <Card className="flex flex-col gap-4">
      <div>
        <h2 className="text-sm font-semibold text-gray-900 dark:text-gray-100 m-0">Organisation Policy &amp; Leave Letter</h2>
        <p className="text-xs text-gray-500 mt-0.5 m-0">
          Controls printed leave letter details and company-wide notice rules.
        </p>
      </div>
      <form className="grid gap-3" onSubmit={(e) => void onSubmit(e)}>
        <label className="grid gap-1 text-xs font-medium text-gray-600 dark:text-zinc-400">
          Office address (printed on leave letters)
          <input required className={INPUT_CLS} value={officeAddr} disabled={saving} onChange={(e) => setOfficeAddr(e.target.value)} />
        </label>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="grid gap-1 text-xs font-medium text-gray-600 dark:text-zinc-400">
            HR Signatory name
            <input required className={INPUT_CLS} value={signName} disabled={saving} onChange={(e) => setSignName(e.target.value)} />
          </label>
          <label className="grid gap-1 text-xs font-medium text-gray-600 dark:text-zinc-400">
            HR Signatory title
            <input required className={INPUT_CLS} value={signTitle} disabled={saving} onChange={(e) => setSignTitle(e.target.value)} />
          </label>
        </div>
        <label className="grid gap-1 text-xs font-medium text-gray-600 dark:text-zinc-400">
          Annual leave minimum advance notice (days)
          <input
            type="number"
            min={0}
            max={90}
            required
            className={INPUT_CLS + ' max-w-[160px]'}
            value={noticeDays}
            disabled={saving}
            onChange={(e) => setNoticeDays(e.target.value)}
          />
        </label>
        <label className="flex items-center justify-between gap-3 text-xs cursor-pointer">
          <span className="text-gray-700 dark:text-zinc-200 font-medium">Require password change on first login</span>
          <input
            type="checkbox"
            className="w-4 h-4 accent-[#046a38]"
            checked={forcePw}
            disabled={saving}
            onChange={(e) => setForcePw(e.target.checked)}
          />
        </label>
        <label className="flex items-center justify-between gap-3 text-xs cursor-pointer">
          <span className="text-gray-700 dark:text-zinc-200 font-medium">Enforce probation &amp; gender eligibility rules</span>
          <input
            type="checkbox"
            className="w-4 h-4 accent-[#046a38]"
            checked={enforceElig}
            disabled={saving}
            onChange={(e) => setEnforceElig(e.target.checked)}
          />
        </label>
        <Button type="submit" variant="primary" disabled={saving} className="w-fit">
          {saving ? 'Saving...' : 'Save settings'}
        </Button>
      </form>
    </Card>
  );
}

function RolloverCard({ user }: { user: User }) {
  const { toast } = useUI();
  const nextYear = new Date().getFullYear() + 1;
  const [targetYear, setTargetYear] = useState(String(nextYear));
  const [carryoverCap, setCarryoverCap] = useState('5');
  const [running, setRunning] = useState(false);
  const [lastResult, setLastResult] = useState('');

  async function onRollover(e: FormEvent) {
    e.preventDefault();
    const yr = Number(targetYear);
    const cap = Math.max(0, Math.min(20, Number(carryoverCap) || 0));
    setRunning(true);
    const res = await rolloverEntitlements(user, yr, cap);
    setRunning(false);
    toast(res.message);
    if (res.ok) setLastResult(res.message);
  }

  return (
    <Card className="flex flex-col gap-4">
      <div>
        <h2 className="text-sm font-semibold text-gray-900 dark:text-gray-100 m-0">Year-End Entitlement Rollover</h2>
        <p className="text-xs text-gray-500 mt-0.5 m-0">
          Generate or refresh leave entitlements for all active staff for a target year, with optional Annual Leave carry-over.
        </p>
      </div>
      <form className="grid gap-3" onSubmit={(e) => void onRollover(e)}>
        <div className="grid grid-cols-2 gap-3">
          <label className="grid gap-1 text-xs font-medium text-gray-600 dark:text-zinc-400">
            Target year
            <input
              type="number"
              min={2025}
              max={2035}
              required
              className={INPUT_CLS}
              value={targetYear}
              disabled={running}
              onChange={(e) => setTargetYear(e.target.value)}
            />
          </label>
          <label className="grid gap-1 text-xs font-medium text-gray-600 dark:text-zinc-400">
            Annual carry-over cap (0-20 days)
            <input
              type="number"
              min={0}
              max={20}
              required
              className={INPUT_CLS}
              value={carryoverCap}
              disabled={running}
              onChange={(e) => setCarryoverCap(e.target.value)}
            />
          </label>
        </div>
        {lastResult ? <p className="text-xs text-emerald-700 dark:text-emerald-400 font-medium m-0">{lastResult}</p> : null}
        <Button type="submit" variant="primary" disabled={running} className="w-fit">
          {running ? 'Generating...' : `Generate ${targetYear} entitlements`}
        </Button>
      </form>
    </Card>
  );
}

function EmailQueueCard() {
  const db = useDb();
  const { toast } = useUI();
  const [flushing, setFlushing] = useState(false);
  const rows = (db.emailOutbox || []).slice(0, 12);
  const queuedCount = (db.emailOutbox || []).filter((x) => x.status === 'queued').length;

  function toneFor(status: string): 'green' | 'amber' | 'red' | 'blue' | 'neutral' {
    if (status === 'sent') return 'green';
    if (status === 'dry_run' || status === 'processing') return 'blue';
    if (status === 'queued') return 'amber';
    if (status === 'failed') return 'red';
    return 'neutral';
  }

  return (
    <Card className="flex flex-col gap-3">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-gray-900 dark:text-gray-100 m-0">Email Delivery Queue</h2>
          <p className="text-xs text-gray-500 mt-0.5 m-0">
            Leave notifications queued for email delivery ({queuedCount} pending).
          </p>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={flushing}
          onClick={async () => {
            setFlushing(true);
            const res = await flushEmailOutbox();
            setFlushing(false);
            toast(res.message);
          }}
        >
          {flushing ? 'Processing...' : 'Process queue'}
        </Button>
      </div>

      <p className="text-[11px] text-gray-500 m-0">
        Runs in dry-run mode until <code className="font-mono">RESEND_API_KEY</code> and <code className="font-mono">MAIL_FROM</code> are set in Supabase Edge Function secrets.
      </p>

      <div className="divide-y divide-gray-100 dark:divide-zinc-800 text-xs max-h-60 overflow-y-auto">
        {rows.map((item) => (
          <div key={item.id} className="py-2 flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="font-semibold text-gray-900 dark:text-gray-100 truncate">{item.subject}</div>
              <div className="text-[11px] text-gray-500 truncate">
                {item.toEmail || '(no work email)'} · {fmt(item.createdAt)}
              </div>
              {item.error ? <div className="text-[11px] text-red-600 mt-0.5">{item.error}</div> : null}
            </div>
            <Badge tone={toneFor(item.status)}>{item.status}</Badge>
          </div>
        ))}
        {!rows.length ? <p className="text-xs text-gray-400 py-3 m-0">No emails queued yet.</p> : null}
      </div>
    </Card>
  );
}
