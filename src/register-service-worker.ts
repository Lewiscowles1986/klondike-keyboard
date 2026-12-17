/** Registers the offline worker where the browser allows it; every failure leaves a playable page (D25). */
export function registerServiceWorker(): void {
  if (typeof window === 'undefined') return;
  if (!('serviceWorker' in navigator)) return;

  // The worker exists only in a build; registering in development would cache stale modules.
  if (!import.meta.env.PROD) return;

  window.addEventListener('load', () => {
    // `BASE_URL` ends with a slash, so this resolves under the Pages subpath.
    const workerUrl = `${import.meta.env.BASE_URL}sw.js`;

    navigator.serviceWorker.register(workerUrl, { scope: import.meta.env.BASE_URL }).catch(() => {
      // A failed registration costs offline play and nothing else.
    });
  });
}
