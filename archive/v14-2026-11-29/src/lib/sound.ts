/** Login chime: soft two-tone, only with unread notifications and sound on. */

export function playChime(): void {
  try {
    const Ctor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    const ctx = new Ctor();
    if (ctx.state === 'suspended') void ctx.resume();
    const t = ctx.currentTime + 0.01;
    const notes: Array<[number, number]> = [
      [660, 0],
      [880, 0.18],
    ];
    notes.forEach(([freq, dt]) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, t + dt);
      gain.gain.exponentialRampToValueAtTime(0.12, t + dt + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + dt + 0.17);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t + dt);
      osc.stop(t + dt + 0.2);
    });
  } catch {
    /* audio unavailable — stay silent */
  }
}

export function playChimeFor(user: { id: number; prefs?: { sound?: boolean } }, unread: number): void {
  if (!user) return;
  if (!unread) return;
  if (user.prefs?.sound === false) return;
  playChime();
}
