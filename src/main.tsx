import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './styles.css';
import { migrateTimingImages } from './components/TimingScene';

migrateTimingImages();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  // A new deploy installs a new service worker (its cache name is a hash of every built file), which activates at once.
  // The open page keeps running the old code, so tell the user instead of reloading by itself (a reload would stop a countdown).
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || document.getElementById('sw-update')) return;
    const bar = document.createElement('div');
    bar.id = 'sw-update';
    bar.setAttribute('role', 'status');
    bar.innerHTML = '<span>🔄 새 버전이 준비되었습니다.</span><button type="button">다시 열기</button>';
    bar.querySelector('button')!.addEventListener('click', () => location.reload());
    document.body.appendChild(bar);
  });
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('/sw.js')
      .then((reg) => {
        // Home-screen apps on iPhone can stay open for days: check for a new version whenever the app comes back.
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') reg.update().catch(() => {});
        });
      })
      .catch(() => {});
  });
}
