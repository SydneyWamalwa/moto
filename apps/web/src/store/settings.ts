import { create } from 'zustand';
import { persist } from 'zustand/middleware';

interface SettingsState {
  /** Empty = same origin as the app (when the server serves the web UI) */
  serverUrl: string;
  setServerUrl: (u: string) => void;
  /** Optional separate Moto Social server, so many people's apps share one community. Empty = streaming server. */
  socialUrl: string;
  setSocialUrl: (u: string) => void;
}

export const useSettings = create<SettingsState>()(persist((set) => ({
  serverUrl: '',
  setServerUrl: (serverUrl) => set({ serverUrl }),
  socialUrl: import.meta.env.VITE_SOCIAL_URL ?? '',
  setSocialUrl: (socialUrl) => set({ socialUrl }),
}), { name: 'moto.settings' }));
