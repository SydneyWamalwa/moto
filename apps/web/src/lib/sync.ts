import { useProfiles } from '../store/profiles';
import { useEpisodes } from '../store/episodes';
import { useAddons } from '../store/addons';
import { useSocial } from '../store/social';
import { useSettings } from '../store/settings';
import { useAuth } from '../store/auth';
import { social, socialBase } from './social';

/**
 * Keeps your profiles, watchlists, favourites, progress, addons and preferences in your Ember account,
 * so they survive a cleared browser and follow you to every device.
 */
type Persisted = { persist: { getOptions: () => { name?: string }; rehydrate: () => Promise<void> | void } ; subscribe: (fn: () => void) => () => void };
const STORES = [useProfiles, useEpisodes, useAddons, useSocial, useSettings] as unknown as Persisted[];
/** Settings that belong to this device, not the account. */
const DEVICE_ONLY = ['serverUrl', 'socialUrl', 'streamUrl'];

const keyOf = (s: Persisted) => s.persist.getOptions().name!;

function snapshot(): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const s of STORES) {
    const raw = localStorage.getItem(keyOf(s));
    if (!raw) continue;
    const parsed = JSON.parse(raw) as { state: Record<string, unknown>; version?: number };
    if (keyOf(s) === 'moto.settings') for (const k of DEVICE_ONLY) delete parsed.state[k];
    out[keyOf(s)] = parsed;
  }
  return out;
}

async function apply(data: Record<string, unknown>) {
  applying = true;
  try {
    for (const s of STORES) {
      const key = keyOf(s);
      const incoming = data[key] as { state: Record<string, unknown>; version?: number } | undefined;
      if (!incoming) continue;
      if (key === 'moto.settings') {
        // keep this device's server addresses
        const local = JSON.parse(localStorage.getItem(key) ?? '{"state":{}}') as { state: Record<string, unknown> };
        for (const k of DEVICE_ONLY) if (local.state[k] !== undefined) incoming.state[k] = local.state[k];
      }
      localStorage.setItem(key, JSON.stringify(incoming));
      await s.persist.rehydrate();
    }
  } finally { applying = false; }
}

let applying = false;
let timer: ReturnType<typeof setTimeout> | undefined;
let unsubs: (() => void)[] = [];
export type SyncStatus = 'idle' | 'saving' | 'saved' | 'offline';
let status: SyncStatus = 'idle';
const listeners = new Set<(s: SyncStatus) => void>();
const setStatus = (s: SyncStatus) => { status = s; listeners.forEach((l) => l(s)); };
export const onSyncStatus = (l: (s: SyncStatus) => void) => { listeners.add(l); l(status); return () => listeners.delete(l); };

let tok: string | null = null;

export async function pushNow(keepalive = false) {
  const token = tok ?? useAuth.getState().token;
  if (!token) return;
  clearTimeout(timer); timer = undefined;
  setStatus('saving');
  try {
    if (keepalive) {
      await fetch(`${socialBase()}/data`, { method: 'PUT', keepalive: true, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ data: snapshot() }) });
    } else {
      await social('/data', { method: 'PUT', json: { data: snapshot() }, token });
    }
    setStatus('saved');
  } catch { setStatus('offline'); timer = setTimeout(() => void pushNow(), 30_000); }
}

const schedule = () => { if (applying) return; clearTimeout(timer); timer = setTimeout(() => void pushNow(), 2500); };
const onHide = () => { if (document.visibilityState === 'hidden' && timer) void pushNow(true); };

/** Called after signing in: account data wins if there is any, otherwise this device's data is uploaded. */
export async function startSync(token = useAuth.getState().token): Promise<void> {
  stopSync();
  tok = token;
  if (!token) return;
  const remote = await social<{ data: Record<string, unknown> | null }>('/data', { token });
  if (remote.data && Object.keys(remote.data).length) await apply(remote.data);
  else await pushNow();
  unsubs = STORES.map((s) => s.subscribe(schedule));
  document.addEventListener('visibilitychange', onHide);
}

export function stopSync() {
  tok = null;
  unsubs.forEach((u) => u()); unsubs = [];
  document.removeEventListener('visibilitychange', onHide);
  clearTimeout(timer); timer = undefined;
}

/** Sign out: save first, then wipe this device's copy of the account. */
export async function signOut() {
  const token = useAuth.getState().token;
  if (timer) await pushNow().catch(() => {});
  stopSync();
  setStatus('idle');
  if (token) await social('/logout', { method: 'POST', token }).catch(() => {});
  for (const s of STORES) if (keyOf(s) !== 'moto.settings') localStorage.removeItem(keyOf(s));
  useAuth.getState().clear();
  sessionStorage.clear();
  window.location.hash = '#/';
  window.location.reload();
}
