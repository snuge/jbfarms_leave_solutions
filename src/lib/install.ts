// Captures the PWA install prompt so Settings can offer an Install button.
let pending: Event | null = null;

export function captureInstallEvent() {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    pending = e;
    window.dispatchEvent(new Event('jb-install-ready'));
  });
  window.addEventListener('appinstalled', () => {
    pending = null;
  });
}

export function consumeInstallEvent(): boolean {
  return pending != null;
}

export async function promptInstall(): Promise<boolean> {
  const ev = pending as (Event & { prompt?: () => void }) | null;
  if (ev && ev.prompt) {
    ev.prompt();
    pending = null;
    return true;
  }
  return false;
}
