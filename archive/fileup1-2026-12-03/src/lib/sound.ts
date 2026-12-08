// Port of js/sound.js — login chime. Skipped when muted or nothing is unread.
import type { DB, User } from './types';

export function playChime(): void {
  try {
    const Ctx =
      (window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext })
        .AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    if (ctx.state === 'suspended') void ctx.resume();
    const t = ctx.currentTime + 0.01;
    (
      [
        [660, 0],
        [880, 0.18],
      ] as Array<[number, number]>
    ).forEach(([f, dt]) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = 'sine';
      o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t + dt);
      g.gain.exponentialRampToValueAtTime(0.12, t + dt + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dt + 0.17);
      o.connect(g);
      g.connect(ctx.destination);
      o.start(t + dt);
      o.stop(t + dt + 0.2);
    });
  } catch {
    /* audio unavailable */
  }
}

export function playChimeFor(db: DB, u: User | null | undefined): void {
  try {
    if (!u) return;
    const unread = db.notifications.filter((n) => n.userId === u.id && !n.read).length;
    if (!unread) return;
    if ((u.prefs || {}).sound === false) return;
    playChime();
  } catch {
    /* ignore */
  }
}
