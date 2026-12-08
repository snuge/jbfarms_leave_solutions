import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './v13css/tokens.css';
import './v13css/base.css';
import './v13css/layout.css';
import './v13css/components/nav.css';
import './v13css/components/cards.css';
import './v13css/components/calendar.css';
import './v13css/components/tables.css';
import './v13css/components/buttons.css';
import './v13css/components/dialogs.css';
import './v13css/components/forms.css';
import './v13css/components/tracker.css';
import './v13css/pages/login.css';
import './v13css/animations.css';
import './v13css/components/search.css';
import './v13css/responsive.css';
import './v13css/glass.css';
import './v13css/pages/letters.css';
import App from './App.tsx';

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root element');
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

if ('serviceWorker' in navigator && (location.protocol === 'http:' || location.protocol === 'https:')) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').catch(() => {
      /* offline shell unavailable — app still runs */
    });
  });
}
