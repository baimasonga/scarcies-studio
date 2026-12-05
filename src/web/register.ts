// Keeps the web version on the device so it opens with no signal (see sw-template.js).
// Never runs in the Windows app, in development, or on plain http (browsers refuse).
import { isDesktop } from '../platform';

export function registerOffline() {
  if (isDesktop() || !import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  if (location.protocol !== 'https:' && location.hostname !== 'localhost' && location.hostname !== '127.0.0.1') return;
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch((e) => console.warn('offline copy not set up', e));
  });
}
