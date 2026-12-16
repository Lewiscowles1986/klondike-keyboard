/**
 * Registers the offline worker, when the browser can run one.
 *
 * Deliberately quiet: offline support is an enhancement, so a browser without
 * service workers, a private window that refuses registration, or a dev server
 * that has no built worker should all leave a playable page rather than an
 * error. Nothing here depends on the worker existing.
 */
export function registerServiceWorker(): void {
  if (typeof window === 'undefined') return;
  if (!('serviceWorker' in navigator)) return;

  // The worker is emitted by the build only. Registering during development
  // would cache the dev server's module graph and serve stale code.
  if (!import.meta.env.PROD) return;

  window.addEventListener('load', () => {
    // `BASE_URL` already ends with a slash, so this resolves under the Pages
    // subpath without hard-coding it here.
    const workerUrl = `${import.meta.env.BASE_URL}sw.js`;

    navigator.serviceWorker.register(workerUrl, { scope: import.meta.env.BASE_URL }).catch(() => {
      // A failed registration costs offline play and nothing else.
    });
  });
}
