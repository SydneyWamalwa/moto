import { create } from 'zustand';
import { persist } from 'zustand/middleware';

/** What the episode tracker knows about one series, for one profile. */
export interface SeriesStatus {
  id: string;
  name: string;
  poster?: string;
  background?: string;
  addonId?: string;
  /** Released episodes the person hasn't watched yet (after the last one they watched) */
  unwatched: number;
  /** Of those, how many came out since they last watched (or since they added it to the watchlist) */
  newCount: number;
  /** The episode to play next */
  next?: { id: string; season: number; episode: number; title?: string; released?: string; thumbnail?: string };
  /** Release time of the newest episode seen so far, used so each episode notifies only once */
  latestReleased?: string;
  checkedAt: number;
}

export interface EpisodeNotification {
  id: string;
  seriesId: string;
  name: string;
  poster?: string;
  background?: string;
  /** e.g. "S3 E5 · The Reckoning" or "3 new episodes" */
  body: string;
  count: number;
  videoId?: string;
  at: number;
  read: boolean;
}

interface EpisodesState {
  /** profileId → seriesId → status */
  series: Record<string, Record<string, SeriesStatus>>;
  /** profileId → notifications (newest first) */
  notifications: Record<string, EpisodeNotification[]>;
  setStatus: (profileId: string, st: SeriesStatus) => void;
  notify: (profileId: string, n: EpisodeNotification) => void;
  markRead: (profileId: string, id?: string) => void;
  clear: (profileId: string) => void;
}

export const useEpisodes = create<EpisodesState>()(persist((set) => ({
  series: {},
  notifications: {},
  setStatus: (pid, st) => set((s) => ({ series: { ...s.series, [pid]: { ...s.series[pid], [st.id]: st } } })),
  notify: (pid, n) => set((s) => {
    // One notification per series: newer news replaces the older, unread one.
    const rest = (s.notifications[pid] ?? []).filter((x) => !(x.seriesId === n.seriesId && !x.read));
    return { notifications: { ...s.notifications, [pid]: [n, ...rest].slice(0, 50) } };
  }),
  markRead: (pid, id) => set((s) => ({
    notifications: { ...s.notifications, [pid]: (s.notifications[pid] ?? []).map((n) => (!id || n.id === id ? { ...n, read: true } : n)) },
  })),
  clear: (pid) => set((s) => ({ notifications: { ...s.notifications, [pid]: [] } })),
}), { name: 'moto.episodes' }));
