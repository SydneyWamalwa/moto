import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export interface SocialUser { username: string; displayName: string; avatar: string; color: string; bio?: string; visibility?: 'everyone' | 'followers' | 'private'; shareNow?: boolean }

interface SocialState {
  /** Ember Social account linked to each local profile (profileId → session). */
  accounts: Record<string, { token: string; user: SocialUser }>;
  link: (profileId: string, token: string, user: SocialUser) => void;
  unlink: (profileId: string) => void;
  updateUser: (profileId: string, patch: Partial<SocialUser>) => void;
}

export const useSocial = create<SocialState>()(persist((set) => ({
  accounts: {},
  link: (profileId, token, user) => set((s) => ({ accounts: { ...s.accounts, [profileId]: { token, user } } })),
  unlink: (profileId) => set((s) => { const { [profileId]: _drop, ...rest } = s.accounts; return { accounts: rest }; }),
  updateUser: (profileId, patch) => set((s) => s.accounts[profileId]
    ? { accounts: { ...s.accounts, [profileId]: { ...s.accounts[profileId], user: { ...s.accounts[profileId].user, ...patch } } } }
    : s),
}), { name: 'moto.social' }));
