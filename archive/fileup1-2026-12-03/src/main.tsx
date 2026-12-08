import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/tokens.css';
import './styles/base.css';
import './styles/layout.css';
import './styles/components/nav.css';
import './styles/components/cards.css';
import './styles/components/calendar.css';
import './styles/components/tables.css';
import './styles/components/buttons.css';
import './styles/components/dialogs.css';
import './styles/components/forms.css';
import './styles/components/tracker.css';
import './styles/pages/login.css';
import './styles/animations.css';
import './styles/components/search.css';
import './styles/responsive.css';
import './styles/glass.css';
import './styles/pages/letters.css';
import App from './app/App.tsx';
import { AppProvider } from './app/store.tsx';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppProvider>
      <App />
    </AppProvider>
  </StrictMode>,
);
