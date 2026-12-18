import { useSyncExternalStore } from 'react';
import { registerSW } from 'virtual:pwa-register';

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

interface PwaState {
  needRefresh: boolean;
  offlineReady: boolean;
  installEvent: BeforeInstallPromptEvent | null;
  installed: boolean;
}

let state: PwaState = {
  needRefresh: false,
  offlineReady: false,
  installEvent: null,
  installed: typeof window !== 'undefined' && window.matchMedia?.('(display-mode: standalone)').matches,
};
const listeners = new Set<() => void>();
const set = (patch: Partial<PwaState>) => {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
};

let updateSW: ((reload?: boolean) => Promise<void>) | null = null;

export function initPwa() {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    set({ installEvent: e as BeforeInstallPromptEvent });
  });
  window.addEventListener('appinstalled', () => set({ installEvent: null, installed: true }));
  if (import.meta.env.PROD && 'serviceWorker' in navigator) {
    updateSW = registerSW({
      immediate: true,
      onNeedRefresh: () => set({ needRefresh: true }),
      onOfflineReady: () => set({ offlineReady: true }),
    });
  }
}

export function usePwa() {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => state,
  );
}

export async function applyUpdate() {
  await updateSW?.(true);
}

export function dismissUpdate() {
  set({ needRefresh: false });
}

export async function promptInstall() {
  const ev = state.installEvent;
  if (!ev) return;
  await ev.prompt();
  await ev.userChoice;
  set({ installEvent: null });
}
