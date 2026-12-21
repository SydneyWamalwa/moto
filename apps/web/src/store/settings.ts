import { create } from 'zustand';
import { persist } from 'zustand/middleware';

interface SettingsState {
  /** Empty = same origin as the app (when the server serves the web UI) */
  serverUrl: string;
  setServerUrl: (u: string) => void;
}

export const useSettings = create<SettingsState>()(persist((set) => ({
  serverUrl: '',
  setServerUrl: (serverUrl) => set({ serverUrl }),
}), { name: 'moto.settings' }));
