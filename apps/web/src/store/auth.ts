import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { SocialUser } from './social';

/** The signed-in Ember account. One account holds all your profiles, library and settings. */
interface AuthState {
  token: string | null;
  user: SocialUser | null;
  /** Where the account lives, so signing in to a different server doesn't mix data. */
  server: string | null;
  signIn: (token: string, user: SocialUser, server: string) => void;
  setUser: (user: SocialUser) => void;
  clear: () => void;
}

export const useAuth = create<AuthState>()(persist((set) => ({
  token: null,
  user: null,
  server: null,
  signIn: (token, user, server) => set({ token, user, server }),
  setUser: (user) => set({ user }),
  clear: () => set({ token: null, user: null, server: null }),
}), { name: 'moto.auth' }));
