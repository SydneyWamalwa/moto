import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import type { Meta, Video } from '../lib/types';
import type { SourcedStream } from '../lib/addons';

export interface PlaybackSession {
  meta: Meta;
  addonId?: string;
  video?: Video;
  stream: SourcedStream;
  /** Other streams for the same item, for quick switching inside the player */
  alternatives: SourcedStream[];
  startAt?: number;
}

interface PlaybackState { session: PlaybackSession | null; start: (s: PlaybackSession) => void }

export const usePlayback = create<PlaybackState>()(persist((set) => ({
  session: null,
  start: (session) => set({ session }),
}), { name: 'moto.playback', storage: createJSONStorage(() => sessionStorage) }));
