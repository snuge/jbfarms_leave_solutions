// Login chime. Ported from the base version: two soft sine blips,
// only when the user has unread notifications and sound is on.
export function playChime() {
  try {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    if (ctx.state === 'suspended') void ctx.resume();
    const t = ctx.currentTime + 0.01;
    [[660, 0], [880, 0.18]].forEach(([f, dt]) => {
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

export function playChimeFor(unread: number, soundOn: boolean) {
  try {
    if (!unread) return;
    if (!soundOn) return;
    playChime();
  } catch {
    /* ignore */
  }
}
