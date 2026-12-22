import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { MetaPreview, Quality } from '../lib/types';

export interface LibraryItem extends Pick<MetaPreview, 'id' | 'type' | 'name' | 'poster' | 'background' | 'releaseInfo' | 'posterShape'> {
  addedAt: number;
  /** Addon that provided the metadata, used to refresh it (e.g. for the calendar). */
  addonId?: string;
}

export interface Progress extends LibraryItem {
  /** Episode / video id for series */
  videoId?: string;
  episodeLabel?: string;
  position: number;
  duration: number;
  updatedAt: number;
  /** Series: the episode after `videoId`, so "Continue watching" can move on once an episode is finished */
  nextVideoId?: string;
  nextEpisodeLabel?: string;
}

/** One title watched on one day. Powers Replay (monthly + yearly recaps). */
export interface WatchEntry {
  date: string; // YYYY-MM-DD (local)
  id: string;
  type: string;
  name: string;
  poster?: string;
  background?: string;
  seconds: number;
  genres?: string[];
  cast?: { id?: string; name: string; photo?: string }[];
  /** Episode ids watched (series) */
  videos?: string[];
  /** Hour of day → seconds, for "when you watch" */
  hours?: Record<number, number>;
}

export interface Profile {
  id: string;
  name: string;
  avatar: string;
  color: string;
  kids: boolean;
  createdAt: number;
  watchlist: LibraryItem[];
  favorites: LibraryItem[];
  /** Keyed by meta id */
  progress: Record<string, Progress>;
  /** Favourite live channels */
  channels: LibraryItem[];
  /** Keyed by `${date}|${id}` */
  watchLog: Record<string, WatchEntry>;
  prefs: {
    quality: Quality;
    autoplayNext: boolean;
    subtitles: string;
    /** Turn subtitles on automatically when a track in the preferred language exists */
    subtitlesOn?: boolean;
    subtitleSize?: 'sm' | 'md' | 'lg' | 'xl';
    subtitleStyle?: 'shadow' | 'box' | 'yellow';
    /** Audio language to pick when a file has several (dubbed releases). 'original' = the file's default. Unset = English. */
    audioLang?: string;
    region: string;
    reduceData: boolean;
    /** Keep the chosen quality on a slow connection (wait to load) instead of a lighter file. */
    keepQuality?: boolean;
  };
}

export const AVATARS = ['🦁', '🐆', '🦓', '🦒', '🐘', '🦏', '🦅', '🐊', '🌍', '🎬', '🍿', '⚡'];
export const COLORS = ['#e5091f', '#f97316', '#eab308', '#22c55e', '#06b6d4', '#3b82f6', '#8b5cf6', '#ec4899'];

const uid = () => Math.random().toString(36).slice(2, 10);

export function newProfile(name: string, avatar = AVATARS[0], color = COLORS[0], kids = false): Profile {
  return {
    id: uid(), name, avatar, color, kids, createdAt: Date.now(),
    watchlist: [], favorites: [], progress: {}, channels: [], watchLog: {},
    prefs: { quality: '1080p', autoplayNext: true, subtitles: 'en', region: 'KE', reduceData: false },
  };
}

type ListName = 'watchlist' | 'favorites' | 'channels';

interface ProfilesState {
  profiles: Profile[];
  activeId: string | null;
  create: (p: Profile) => void;
  update: (id: string, patch: Partial<Omit<Profile, 'id'>>) => void;
  remove: (id: string) => void;
  select: (id: string | null) => void;
  toggleIn: (list: ListName, item: Omit<LibraryItem, 'addedAt'>) => void;
  saveProgress: (p: Omit<Progress, 'updatedAt' | 'addedAt'>) => void;
  clearProgress: (id: string) => void;
  setPrefs: (patch: Partial<Profile['prefs']>) => void;
  addWatchTime: (e: Omit<WatchEntry, 'date' | 'seconds' | 'videos' | 'hours'> & { videoId?: string }, seconds: number) => void;
}

const localDate = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export const useProfiles = create<ProfilesState>()(persist((set) => {
  const patchActive = (fn: (p: Profile) => Partial<Profile>) => set((s) => ({
    profiles: s.profiles.map((p) => (p.id === s.activeId ? { ...p, ...fn(p) } : p)),
  }));
  return {
    profiles: [],
    activeId: null,
    create: (p) => set((s) => ({ profiles: [...s.profiles, p] })),
    update: (id, patch) => set((s) => ({ profiles: s.profiles.map((p) => (p.id === id ? { ...p, ...patch } : p)) })),
    remove: (id) => set((s) => ({ profiles: s.profiles.filter((p) => p.id !== id), activeId: s.activeId === id ? null : s.activeId })),
    select: (activeId) => set({ activeId }),
    toggleIn: (list, item) => patchActive((p) => {
      const has = p[list].some((i) => i.id === item.id);
      return { [list]: has ? p[list].filter((i) => i.id !== item.id) : [{ ...item, addedAt: Date.now() }, ...p[list]] };
    }),
    saveProgress: (prog) => patchActive((p) => ({
      progress: { ...p.progress, [prog.id]: { ...prog, addedAt: p.progress[prog.id]?.addedAt ?? Date.now(), updatedAt: Date.now() } },
    })),
    clearProgress: (id) => patchActive((p) => {
      const { [id]: _drop, ...rest } = p.progress;
      return { progress: rest };
    }),
    setPrefs: (patch) => patchActive((p) => ({ prefs: { ...p.prefs, ...patch } })),
    addWatchTime: ({ videoId, ...e }, seconds) => patchActive((p) => {
      if (seconds <= 0) return {};
      const date = localDate();
      const key = `${date}|${e.id}`;
      const prev = p.watchLog?.[key];
      const hour = new Date().getHours();
      const videos = videoId ? [...new Set([...(prev?.videos ?? []), videoId])] : prev?.videos;
      const hours = { ...(prev?.hours ?? {}), [hour]: (prev?.hours?.[hour] ?? 0) + seconds };
      return { watchLog: { ...p.watchLog, [key]: { ...prev, ...e, date, seconds: (prev?.seconds ?? 0) + seconds, videos, hours } } };
    }),
  };
}, {
  name: 'moto.profiles',
  version: 2,
  migrate: (state, version) => {
    const s = state as { profiles: Profile[] };
    if (version < 2) s.profiles = s.profiles.map((p) => ({ ...p, watchLog: p.watchLog ?? {} }));
    return s as unknown as ProfilesState;
  },
}));

export function useActiveProfile(): Profile | null {
  return useProfiles((s) => s.profiles.find((p) => p.id === s.activeId) ?? null);
}

export function useInList(list: ListName, id: string) {
  return useProfiles((s) => s.profiles.find((p) => p.id === s.activeId)?.[list].some((i) => i.id === id) ?? false);
}
