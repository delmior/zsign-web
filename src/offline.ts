import { useEffect, useState } from 'react';

/** Starts saving the site for offline use. The dev server has no service worker. */
export function enableOffline(): void {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  // Without it the site works as before, only not offline.
  navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(console.warn);
}

/** True once everything needed for signing is saved. */
export function useOfflineReady(): boolean {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    navigator.serviceWorker?.ready.then(() => setReady(true));
  }, []);
  return ready;
}
