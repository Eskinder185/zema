import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/inter';
import '@fontsource-variable/source-serif-4';
import '@fontsource-variable/noto-sans-ethiopic';
import '@fontsource-variable/noto-serif-ethiopic';
import './index.css';
import './app/i18n';
import App from './App';
import { watchSession } from './features/auth/supabase';
import { registerServiceWorker } from './pwa/pwa';

registerServiceWorker();
watchSession();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
