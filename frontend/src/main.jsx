import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import './index.css';

// Capture install prompt early before React mounts
window.__fflInstallPrompt = null;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  window.__fflInstallPrompt = e;
  try {
    // Browser only fires beforeinstallprompt when the app is NOT currently installed
    localStorage.removeItem('ffl_pwa_installed');
  } catch {
    // ignore storage errors
  }
  window.dispatchEvent(new Event('ffl-install-prompt-ready'));
});

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  });
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>
);
