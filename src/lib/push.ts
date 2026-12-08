import { VAPID_PUBLIC_KEY } from './config';
import { getDb, saveDb } from './db';

// Web Push wrapper. In-app bell is the working channel; push activates
// only when a VAPID key and server sender exist. Same contract as base.
export function pushSupported(): boolean {
  return 'serviceWorker' in navigator && 'PushManager' in window;
}

function vapidKey(): string | null {
  return VAPID_PUBLIC_KEY;
}

async function swReg(): Promise<ServiceWorkerRegistration | null> {
  if (!pushSupported()) return null;
  try {
    return await navigator.serviceWorker.ready;
  } catch {
    return null;
  }
}

export async function currentPush(): Promise<PushSubscription | null> {
  try {
    const r = await swReg();
    if (!r) return null;
    return await r.pushManager.getSubscription();
  } catch {
    return null;
  }
}

export async function enablePush(userId: number | null, toast: (m: string) => void): Promise<PushSubscription | null> {
  if (!pushSupported()) {
    toast('Push is not supported in this browser.');
    return null;
  }
  if (Notification.permission === 'denied') {
    toast('Notifications are blocked. Allow them in browser settings.');
    return null;
  }
  if (!vapidKey()) {
    toast('Push is not configured yet (no server key). In-app alerts stay on.');
    return null;
  }
  try {
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') {
      toast('Notification permission not granted.');
      return null;
    }
    const r = await swReg();
    if (!r) return null;
    const sub = await r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: vapidKey() as string });
    const db = getDb();
    db.pushSubs = db.pushSubs || [];
    db.pushSubs.push({ userId, endpoint: sub.endpoint, at: new Date().toISOString().slice(0, 10) });
    saveDb();
    toast('Push alerts on for this device.');
    return sub;
  } catch {
    toast('Could not turn on push.');
    return null;
  }
}

export async function disablePush(userId: number | null, toast: (m: string) => void): Promise<boolean> {
  try {
    const s = await currentPush();
    if (s) await s.unsubscribe();
  } catch {
    /* ignore */
  }
  try {
    const db = getDb();
    if (db.pushSubs && userId != null) {
      db.pushSubs = db.pushSubs.filter((p) => p.userId !== userId);
      saveDb();
    }
  } catch {
    /* ignore */
  }
  toast('Push alerts off for this device.');
  return true;
}
