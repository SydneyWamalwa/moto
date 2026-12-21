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
  prefs: {
    quality: Quality;
    autoplayNext: boolean;
    subtitles: string;
    region: string;
    reduceData: boolean;
  };
}

export const AVATARS = ['🦁', '🐆', '🦓', '🦒', '🐘', '🦏', '🦅', '🐊', '🌍', '🎬', '🍿', '⚡'];
export const COLORS = ['#e5091f', '#f97316', '#eab308', '#22c55e', '#06b6d4', '#3b82f6', '#8b5cf6', '#ec4899'];

const uid = () => Math.random().toString(36).slice(2, 10);

export function newProfile(name: string, avatar = AVATARS[0], color = COLORS[0], kids = false): Profile {
  return {
    id: uid(), name, avatar, color, kids, createdAt: Date.now(),
    watchlist: [], favorites: [], progress: {}, channels: [],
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
}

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
  };
}, { name: 'moto.profiles', version: 1 }));

export function useActiveProfile(): Profile | null {
  return useProfiles((s) => s.profiles.find((p) => p.id === s.activeId) ?? null);
}

export function useInList(list: ListName, id: string) {
  return useProfiles((s) => s.profiles.find((p) => p.id === s.activeId)?.[list].some((i) => i.id === id) ?? false);
}
