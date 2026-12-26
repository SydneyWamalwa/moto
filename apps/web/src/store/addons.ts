import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export interface InstalledAddon {
  /** Manifest URL for community addons. */
  url: string;
  /** Slug of a first-party addon served by the Ember server (url is then derived). */
  official?: 'discover' | 'live' | 'opencinema' | 'mystreams';
  enabled: boolean;
  addedAt: number;
}

interface AddonsState {
  installed: InstalledAddon[];
  install: (url: string, enabled?: boolean) => void;
  uninstall: (url: string) => void;
  toggle: (url: string) => void;
  move: (url: string, dir: -1 | 1) => void;
}

const key = (a: InstalledAddon) => a.official ? `moto:${a.official}` : a.url;

export const OPENSUBTITLES = 'https://opensubtitles-v3.strem.io/manifest.json';

export const PUBLIC_DOMAIN_MOVIES = 'https://caching.stremio.net/publicdomainmovies.now.sh/manifest.json';
export const ANIME_KITSU = 'https://anime-kitsu.strem.fun/manifest.json';
/** Installed but switched off: each person decides whether to turn them on. */
const OPTIONAL: InstalledAddon[] = [
  { url: PUBLIC_DOMAIN_MOVIES, enabled: false, addedAt: 0 },
  { url: ANIME_KITSU, enabled: false, addedAt: 0 },
];

export const DEFAULT_ADDONS: InstalledAddon[] = [
  { url: 'moto:discover', official: 'discover', enabled: true, addedAt: 0 },
  { url: 'moto:live', official: 'live', enabled: true, addedAt: 0 },
  { url: 'moto:opencinema', official: 'opencinema', enabled: true, addedAt: 0 },
  { url: 'moto:mystreams', official: 'mystreams', enabled: true, addedAt: 0 },
  { url: 'https://v3-cinemeta.strem.io/manifest.json', enabled: true, addedAt: 0 },
  { url: OPENSUBTITLES, enabled: true, addedAt: 0 },
  ...OPTIONAL,
];

export const useAddons = create<AddonsState>()(persist((set) => ({
  installed: DEFAULT_ADDONS,
  install: (url, enabled = true) => set((s) => s.installed.some((a) => key(a) === url) ? s : { installed: [...s.installed, { url, enabled, addedAt: Date.now() }] }),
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
  version: 3,
  // Ember's own addons can be switched off but never go missing, even when an older saved or
  // synced list (from another device or an earlier version) doesn't have them.
  merge: (persisted, current) => {
    const state = { ...current, ...(persisted as Partial<AddonsState>) };
    const list = Array.isArray(state.installed) ? [...state.installed] : [...DEFAULT_ADDONS];
    for (const d of DEFAULT_ADDONS) {
      if (d.official && !list.some((a) => a.official === d.official)) list.push({ ...d, addedAt: Date.now() });
    }
    return { ...state, installed: list };
  },
  // v1: subtitles in many languages out of the box — add OpenSubtitles for existing installs.
  migrate: (state, version) => {
    const s = state as AddonsState;
    if (version < 1 && !s.installed.some((a) => a.url === OPENSUBTITLES)) s.installed = [...s.installed, { url: OPENSUBTITLES, enabled: true, addedAt: Date.now() }];
    // v2: optional addons, installed switched off
    if (version < 2) for (const o of OPTIONAL) if (!s.installed.some((a) => a.url === o.url)) s.installed = [...s.installed, { ...o, addedAt: Date.now() }];
    // v3: My Streams addon
    if (version < 3 && !s.installed.some((a) => a.official === 'mystreams')) s.installed = [...s.installed, { url: 'moto:mystreams', official: 'mystreams', enabled: true, addedAt: Date.now() }];
    return s;
  },
}));

export const addonKey = key;
