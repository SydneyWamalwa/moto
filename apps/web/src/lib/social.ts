import { useSocial, type SocialUser } from '../store/social';
import { useProfiles } from '../store/profiles';
import { useSettings } from '../store/settings';
import { serverUrl } from './server';

/** Ember Social lives on the streaming server unless a separate community server is configured. */
export const socialBase = () => (useSettings.getState().socialUrl?.trim().replace(/\/+$/, '') || serverUrl()) + '/api/social';

export function currentAccount() {
  const pid = useProfiles.getState().activeId;
  return pid ? useSocial.getState().accounts[pid] : undefined;
}

export class SocialError extends Error { constructor(msg: string, public status: number) { super(msg); } }

export async function social<T>(path: string, init: RequestInit & { json?: unknown; token?: string } = {}): Promise<T> {
  const acc = init.token !== undefined ? (init.token ? { token: init.token } : undefined) : currentAccount();
  const headers: Record<string, string> = { ...(init.headers as Record<string, string>) };
  if (acc) headers.Authorization = `Bearer ${acc.token}`;
  if (init.json !== undefined) headers['Content-Type'] = 'application/json';
  const r = await fetch(`${socialBase()}${path}`, { ...init, headers, body: init.json !== undefined ? JSON.stringify(init.json) : init.body, signal: init.signal ?? AbortSignal.timeout(12000) });
  const data = await r.json().catch(() => ({}));
  if (r.status === 401 && acc) { /* token revoked or server reset */ }
  if (!r.ok) throw new SocialError(data.error ?? `HTTP ${r.status}`, r.status);
  return data as T;
}

export interface SocialItem { id: string; type: string; name: string; poster?: string | null; background?: string | null; episodeLabel?: string | null; position?: number; duration?: number; startedAt?: number; seconds?: number; at?: number }
export interface Feed { following: number; watchingNow: { user: SocialUser; item: SocialItem }[]; recent: { user: SocialUser; item: SocialItem }[] }
export interface Ranked extends SocialItem { rank: number; viewers: number; minutes: number; watchingNow?: number; watchers?: SocialUser[] }
export interface UserProfile extends SocialUser {
  followers: number; following: number; isMe: boolean; isFollowing: boolean; followsYou: boolean; visible: boolean;
  watchingNow: SocialItem | null; recent: (SocialItem & { lastWatched: number })[]; topThisMonth: SocialItem[];
}
export type FollowListUser = SocialUser & { isFollowing: boolean };

export const api = {
  register: (b: { username: string; password: string; displayName: string; avatar: string; color: string }) => social<{ token: string; user: SocialUser }>('/register', { method: 'POST', json: b }),
  login: (b: { username: string; password: string }) => social<{ token: string; user: SocialUser }>('/login', { method: 'POST', json: b }),
  logout: () => social('/logout', { method: 'POST' }),
  me: () => social<SocialUser & { followers: number; following: number }>('/me'),
  updateMe: (b: Partial<SocialUser>) => social('/me', { method: 'PATCH', json: b }),
  users: (q = '') => social<FollowListUser[]>(`/users?q=${encodeURIComponent(q)}`),
  user: (u: string) => social<UserProfile>(`/users/${encodeURIComponent(u)}`),
  followers: (u: string) => social<FollowListUser[]>(`/users/${encodeURIComponent(u)}/followers`),
  following: (u: string) => social<FollowListUser[]>(`/users/${encodeURIComponent(u)}/following`),
  follow: (u: string) => social(`/follow/${encodeURIComponent(u)}`, { method: 'POST' }),
  unfollow: (u: string) => social(`/follow/${encodeURIComponent(u)}`, { method: 'DELETE' }),
  feed: () => social<Feed>('/feed'),
  trending: (scope: 'friends' | 'global', period: string, type?: string) => social<Ranked[]>(`/trending?scope=${scope}&period=${period}${type ? `&type=${type}` : ''}`),
};

/** Fire-and-forget playback reporting from the player. */
/** Files from your device and pasted magnets stay private: they aren't shown to friends. */
const shareable = (item: SocialItem) => !/^(local|magnet):/.test(item.id);

export const report = {
  now(item: SocialItem) { if (currentAccount() && shareable(item)) social('/now', { method: 'POST', json: item }).catch(() => {}); },
  stop() { if (currentAccount()) social('/now', { method: 'DELETE', keepalive: true }).catch(() => {}); },
  activity(item: SocialItem, seconds: number) { if (currentAccount() && seconds > 0 && shareable(item)) social('/activity', { method: 'POST', json: { ...item, seconds }, keepalive: true }).catch(() => {}); },
};

export const timeAgo = (ms: number) => {
  const s = (Date.now() - ms) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  if (s < 7 * 86400) return `${Math.floor(s / 86400)}d ago`;
  return new Date(ms).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
};

export function useAccount() {
  const pid = useProfiles((s) => s.activeId);
  return useSocial((s) => (pid ? s.accounts[pid] : undefined));
}
