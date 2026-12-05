/**
 * Service-worker coordination. The new version waits until the user chooses to reload,
 * so an in-progress edit is never interrupted. All tabs reload together once the new
 * worker takes control (Workbox `controlling` event).
 */
import { useEffect, useState } from 'react';

type State = { offlineReady: boolean; needRefresh: boolean; update: () => void };
let state: State = { offlineReady: false, needRefresh: false, update: () => {} };
const subs = new Set<(s: State) => void>();
const set = (p: Partial<State>) => {
  state = { ...state, ...p };
  subs.forEach((f) => f(state));
};

export async function initServiceWorker(): Promise<void> {
  if (!('serviceWorker' in navigator) || import.meta.env.DEV) return;
  const { registerSW } = await import('virtual:pwa-register');
  const updateSW = registerSW({
    immediate: true,
    onOfflineReady() {
      localStorage.setItem('offlineReady', '1');
      set({ offlineReady: true });
    },
    onNeedRefresh() {
      set({ needRefresh: true });
    },
    onRegisteredSW(_url, reg) {
      if (!reg) return;
      // Check for updates hourly and when the app regains focus.
      setInterval(() => navigator.onLine && reg.update().catch(() => {}), 60 * 60 * 1000);
      document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && navigator.onLine && reg.update().catch(() => {}));
    },
  });
  set({ update: () => updateSW(true), offlineReady: localStorage.getItem('offlineReady') === '1' });
  // If a controller is already present the app was cached on an earlier visit.
  if (navigator.serviceWorker.controller) set({ offlineReady: true });
}

export function useSW(): State {
  const [s, setS] = useState(state);
  useEffect(() => {
    subs.add(setS);
    return () => void subs.delete(setS);
  }, []);
  return s;
}

export function useOnline(): boolean {
  const [on, setOn] = useState(typeof navigator === 'undefined' ? true : navigator.onLine);
  useEffect(() => {
    const a = () => setOn(true);
    const b = () => setOn(false);
    window.addEventListener('online', a);
    window.addEventListener('offline', b);
    return () => {
      window.removeEventListener('online', a);
      window.removeEventListener('offline', b);
    };
  }, []);
  return on;
}
