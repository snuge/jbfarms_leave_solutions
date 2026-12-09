import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App.tsx';
import { captureInstallEvent } from './lib/install';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// Splash hide, install-prompt capture and service-worker registration.
function hideSplash() {
  const s = document.getElementById('splash');
  if (!s) return;
  const done = () => s.remove();
  s.classList.add('hide');
  setTimeout(done, 450);
}
if (document.readyState === 'complete') setTimeout(hideSplash, 150);
else window.addEventListener('load', () => setTimeout(hideSplash, 150));
setTimeout(hideSplash, 4000);

captureInstallEvent();

if (location.protocol === 'http:' || location.protocol === 'https:') {
  window.addEventListener('load', () => {
    if (!('serviceWorker' in navigator)) return;
    navigator.serviceWorker.register('/sw.js').then((reg) => {
      reg.addEventListener('updatefound', () => {
        const w = reg.installing;
        if (!w) return;
        w.addEventListener('statechange', () => {
          if (w.state === 'installed' && navigator.serviceWorker.controller) {
            // New version available; it activates on next load.
          }
        });
      });
    }).catch(() => {});
  });
}
