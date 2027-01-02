import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { reportError } from '@/lib/messages';
import { App } from './App';
import '@fontsource-variable/inter';
import './style.css';

window.addEventListener('error', (event) => {
  if (event.error !== null && event.error !== undefined) reportError(event.error, 'dashboard', false);
});
window.addEventListener('unhandledrejection', (event) => reportError(event.reason, 'dashboard', false));

createRoot(document.getElementById('root') ?? document.body, {
  onUncaughtError: (error) => reportError(error, 'dashboard', false),
  onCaughtError: (error) => reportError(error, 'dashboard', true),
}).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
