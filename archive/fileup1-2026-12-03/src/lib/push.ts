// Port of js/push.js — Web Push wrapper. In-app bell is the working channel;
// Web Push activates only when a VAPID key and server sender exist.
import { VAPID_PUBLIC_KEY } from './config';
import type { DB } from './types';
import { todayISO } from './dates';

export function pushSupported(): boolean {
  return 'serviceWorker' in navigator && 'PushManager' in window;
}

export function pushKey(): string | null {
  return VAPID_PUBLIC_KEY || null;
}

async function reg(): Promise<ServiceWorkerRegistration | null> {
  if (!pushSupported()) return null;
  return navigator.serviceWorker.ready;
}

export async function pushCurrent(): Promise<PushSubscription | null> {
  try {
    const r = await reg();
    if (!r) return null;
    return r.pushManager.getSubscription();
  } catch {
    return null;
  }
}

export async function pushEnable(
  db: DB,
  userId: number | null,
  toast: (m: string) => void,
  persist: () => void,
): Promise<PushSubscription | null> {
  if (!pushSupported()) {
    toast('Push is not supported in this browser.');
    return null;
  }
  if (Notification.permission === 'denied') {
    toast('Notifications are blocked. Allow them in browser settings.');
    return null;
  }
  if (!pushKey()) {
    toast('Push is not configured yet (no server key). In-app alerts stay on.');
    return null;
  }
  try {
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') {
      toast('Notification permission not granted.');
      return null;
    }
    const r = await reg();
    if (!r) return null;
    const sub = await r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: pushKey()! });
    db.pushSubs = db.pushSubs || [];
    db.pushSubs.push({ userId, endpoint: sub.endpoint, at: todayISO() });
    persist();
    toast('Push alerts on for this device.');
    return sub;
  } catch {
    toast('Could not turn on push.');
    return null;
  }
}

export async function pushDisable(
  db: DB,
  userId: number | null,
  toast: (m: string) => void,
  persist: () => void,
): Promise<boolean> {
  try {
    const s = await pushCurrent();
    if (s) await s.unsubscribe();
  } catch {
    /* ignore */
  }
  if (db.pushSubs && userId != null) {
    db.pushSubs = db.pushSubs.filter((p) => p.userId !== userId);
    try {
      persist();
    } catch {
      /* ignore */
    }
  }
  toast('Push alerts off for this device.');
  return true;
}
