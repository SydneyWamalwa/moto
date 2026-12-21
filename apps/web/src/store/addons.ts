import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export interface InstalledAddon {
  /** Manifest URL for community addons. */
  url: string;
  /** Slug of a first-party addon served by the Moto server (url is then derived). */
  official?: 'discover' | 'live' | 'opencinema';
  enabled: boolean;
  addedAt: number;
}

interface AddonsState {
  installed: InstalledAddon[];
  install: (url: string) => void;
  uninstall: (url: string) => void;
  toggle: (url: string) => void;
  move: (url: string, dir: -1 | 1) => void;
}

const key = (a: InstalledAddon) => a.official ? `moto:${a.official}` : a.url;

export const OPENSUBTITLES = 'https://opensubtitles-v3.strem.io/manifest.json';

export const DEFAULT_ADDONS: InstalledAddon[] = [
  { url: 'moto:discover', official: 'discover', enabled: true, addedAt: 0 },
  { url: 'moto:live', official: 'live', enabled: true, addedAt: 0 },
  { url: 'moto:opencinema', official: 'opencinema', enabled: true, addedAt: 0 },
  { url: 'https://v3-cinemeta.strem.io/manifest.json', enabled: true, addedAt: 0 },
  { url: OPENSUBTITLES, enabled: true, addedAt: 0 },
];

export const useAddons = create<AddonsState>()(persist((set) => ({
  installed: DEFAULT_ADDONS,
  install: (url) => set((s) => s.installed.some((a) => key(a) === url) ? s : { installed: [...s.installed, { url, enabled: true, addedAt: Date.now() }] }),
  uninstall: (url) => set((s) => ({ installed: s.installed.filter((a) => key(a) !== url) })),
  toggle: (url) => set((s) => ({ installed: s.installed.map((a) => key(a) === url ? { ...a, enabled: !a.enabled } : a) })),
  move: (url, dir) => set((s) => {
    const list = [...s.installed];
    const i = list.findIndex((a) => key(a) === url);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= list.length) return s;
    [list[i], list[j]] = [list[j], list[i]];
    return { installed: list };
  }),
}), {
  name: 'moto.addons',
  version: 1,
  // v1: subtitles in many languages out of the box — add OpenSubtitles for existing installs.
  migrate: (state, version) => {
    const s = state as AddonsState;
    if (version < 1 && !s.installed.some((a) => a.url === OPENSUBTITLES)) s.installed = [...s.installed, { url: OPENSUBTITLES, enabled: true, addedAt: Date.now() }];
    return s;
  },
}));

export const addonKey = key;
