import { registerSW } from 'virtual:pwa-register';
import { el } from './dom.ts';

/**
 * Registers the service worker with an explicit "update available" prompt
 * (Workbox `prompt` mode — never silent auto-update), shows an offline
 * indicator, and a one-off "ready to work offline" toast.
 */
export function initPwa(): void {
  const indicator = el('div', { class: 'offline-indicator', role: 'status', hidden: 'hidden' }, [
    'Offline — running from the cached app',
  ]);
  document.body.append(indicator);
  const syncOnline = (): void => {
    indicator.hidden = navigator.onLine;
  };
  window.addEventListener('online', syncOnline);
  window.addEventListener('offline', syncOnline);
  syncOnline();

  const updateSW = registerSW({
    onNeedRefresh() {
      showUpdatePrompt(updateSW);
    },
    onOfflineReady() {
      showToast('Ready to work offline.');
    },
  });
}

function showUpdatePrompt(updateSW: (reload?: boolean) => Promise<void>): void {
  if (document.querySelector('.update-banner')) return;
  const reload = el('button', { type: 'button', class: 'btn btn-primary' }, ['Reload']);
  reload.addEventListener('click', () => void updateSW(true));
  const later = el('button', { type: 'button', class: 'btn' }, ['Later']);
  const banner = el('div', { class: 'update-banner', role: 'alert' }, [
    el('span', {}, ['A new version is available.']),
    reload,
    later,
  ]);
  later.addEventListener('click', () => banner.remove());
  document.body.append(banner);
}

function showToast(message: string): void {
  const toast = el('div', { class: 'toast', role: 'status' }, [message]);
  document.body.append(toast);
  window.setTimeout(() => toast.remove(), 4000);
}
