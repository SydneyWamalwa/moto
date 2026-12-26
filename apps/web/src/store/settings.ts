import { create } from 'zustand';
import { persist } from 'zustand/middleware';

interface SettingsState {
  /** Empty = same origin as the app (when the server serves the web UI) */
  serverUrl: string;
  setServerUrl: (u: string) => void;
  /** Optional separate Ember Social server, so many people's apps share one community. Empty = streaming server. */
  socialUrl: string;
  setSocialUrl: (u: string) => void;
  /** An Ember app on this computer that plays torrents over this device's own connection. Empty = off. */
  streamUrl: string;
  setStreamUrl: (u: string) => void;
}

export const useSettings = create<SettingsState>()(persist((set) => ({
  serverUrl: '',
  setServerUrl: (serverUrl) => set({ serverUrl }),
  socialUrl: import.meta.env.VITE_SOCIAL_URL ?? '',
  setSocialUrl: (socialUrl) => set({ socialUrl }),
  streamUrl: '',
  setStreamUrl: (streamUrl) => set({ streamUrl }),
}), { name: 'moto.settings' }));
