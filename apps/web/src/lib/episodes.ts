import type { Meta, Video } from './types';
import type { LoadedAddon } from './addons';
import { fetchMeta } from './addons';
import type { Profile, Progress } from '../store/profiles';
import { useEpisodes, type SeriesStatus } from '../store/episodes';

const key = (v: Pick<Video, 'season' | 'episode'>) => (v.season ?? 0) * 10000 + (v.episode ?? 0);
/** Episode ids look like `<seriesId>:<season>:<episode>` across Ember, Cinemeta and stream addons. */
export function parseEpisode(videoId?: string) {
  const m = videoId?.match(/:(\d+):(\d+)$/);
  return m ? { season: Number(m[1]), episode: Number(m[2]) } : null;
}
export const isFinished = (p: Pick<Progress, 'position' | 'duration'>) => p.duration > 0 && p.position / p.duration >= 0.92;
export const epLabel = (v: { season?: number; episode?: number; title?: string }) => `S${v.season} E${v.episode}${v.title ? ` · ${v.title}` : ''}`;

/** Work out where someone is in a series: what's next, how many are left, how many are new. */
export function seriesStatus(meta: Meta, progress: Progress | undefined, addedAt: number | undefined, addonId?: string, prev?: SeriesStatus): SeriesStatus {
  const now = Date.now();
  const released = (meta.videos ?? [])
    .filter((v) => (v.season ?? 0) > 0 && v.released && new Date(v.released).getTime() <= now)
    .sort((a, b) => key(a) - key(b));
  const last = parseEpisode(progress?.videoId);
  // Anything after the last episode they *finished* is unwatched; an unfinished one is still "next".
  const lastDone = last ? key(last) - (progress && !isFinished(progress) ? 1 : 0) : 0;
  const remaining = released.filter((v) => key(v) > lastDone);
  // "New" = came out after they last watched (or after they saved it, for watchlist-only shows).
  const since = progress?.updatedAt ?? addedAt ?? now;
  const fresh = remaining.filter((v) => new Date(v.released!).getTime() > since);
  const next = remaining[0];
  const newest = released[released.length - 1]?.released;
  return {
    id: meta.id, name: meta.name, poster: meta.poster, background: meta.background, addonId,
    unwatched: remaining.length,
    newCount: fresh.length,
    next: next ? { id: next.id, season: next.season ?? 0, episode: next.episode ?? 0, title: next.title, released: next.released, thumbnail: next.thumbnail } : undefined,
    latestReleased: newest ?? prev?.latestReleased,
    checkedAt: now,
  };
}

/** Episode ids that are new to this person: released since they last watched (or saved) and not watched yet. */
export function newEpisodeIds(meta: Meta, progress: Progress | undefined, addedAt: number | undefined): Set<string> {
  const now = Date.now();
  const last = parseEpisode(progress?.videoId);
  const lastDone = last ? key(last) - (progress && !isFinished(progress) ? 1 : 0) : 0;
  const since = progress?.updatedAt ?? addedAt ?? now;
  return new Set((meta.videos ?? []).filter((v) => {
    const t = v.released ? new Date(v.released).getTime() : NaN;
    return (v.season ?? 0) > 0 && t <= now && t > since && key(v) > lastDone;
  }).map((v) => v.id));
}

/** Series worth tracking for this profile: in progress, or on the watchlist. */
export function trackedSeries(p: Profile) {
  const out = new Map<string, { id: string; addonId?: string; addedAt?: number }>();
  for (const pr of Object.values(p.progress)) if (pr.type === 'series') out.set(pr.id, { id: pr.id, addonId: pr.addonId, addedAt: pr.addedAt });
  for (const w of p.watchlist) if (w.type === 'series' && !out.has(w.id)) out.set(w.id, { id: w.id, addonId: w.addonId, addedAt: w.addedAt });
  return [...out.values()];
}

const CHECK_EVERY = 60 * 60_000; // per series

/**
 * Refresh episode status for every tracked series and raise a notification when a new episode
 * comes out. Returns the notifications created this run.
 */
export async function checkEpisodes(addons: LoadedAddon[], profile: Profile, force = false) {
  const store = useEpisodes.getState();
  const known = store.series[profile.id] ?? {};
  const created: { title: string; body: string; seriesId: string; videoId?: string; icon?: string }[] = [];
  const due = trackedSeries(profile).filter((t) => {
    const k = known[t.id];
    // Re-check right away after they watch more of it, so counts and "next up" stay correct.
    return force || !k || Date.now() - k.checkedAt > CHECK_EVERY || (profile.progress[t.id]?.updatedAt ?? 0) > k.checkedAt;
  });

  // A few at a time, to stay gentle on addons and phones.
  for (let i = 0; i < due.length; i += 4) {
    await Promise.all(due.slice(i, i + 4).map(async (t) => {
      const res = await fetchMeta(addons, 'series', t.id, t.addonId).catch(() => null);
      if (!res?.meta.videos?.length) return;
      const prev = known[t.id];
      // Keep the id the profile uses (an addon may answer a tt… id with its own id, or vice versa).
      const st = { ...seriesStatus(res.meta, profile.progress[t.id], t.addedAt, res.addon.manifest.id, prev), id: t.id };
      useEpisodes.getState().setStatus(profile.id, st);
      // Notify only for episodes released since the last check (first check just records the baseline).
      const isNewer = prev?.latestReleased && st.latestReleased && new Date(st.latestReleased) > new Date(prev.latestReleased);
      if (prev && isNewer && st.newCount > 0 && st.next) {
        const cont = st.unwatched > st.newCount ? `continue with ${epLabel(st.next)}` : `watch ${epLabel(st.next)}`;
        const body = st.newCount > 1 ? `${st.newCount} new episodes · ${cont}` : `New episode out · ${cont}`;
        useEpisodes.getState().notify(profile.id, {
          id: `${t.id}|${st.latestReleased}`, seriesId: t.id, name: st.name, poster: st.poster, background: st.background,
          body, count: st.newCount, videoId: st.next.id, at: Date.now(), read: false,
        });
        created.push({ title: st.name, body, seriesId: t.id, videoId: st.next.id, icon: st.poster });
      }
    }));
  }
  return created;
}

/** Link that opens the title and starts playing a specific episode (or resumes it). */
export const playLink = (type: string, id: string, videoId?: string) =>
  `/title/${type}/${encodeURIComponent(id)}?autoplay=1${videoId ? `&video=${encodeURIComponent(videoId)}` : ''}`;
