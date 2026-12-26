import { Link } from 'react-router-dom';
import { Play, X, Sparkle } from 'lucide-react';
import { useActiveProfile, useProfiles, type Progress } from '../store/profiles';
import { useEpisodes, type SeriesStatus } from '../store/episodes';
import { epLabel, isFinished, playLink } from '../lib/episodes';
import { ScrollRow } from './Row';

interface Item {
  id: string; type: string; name: string; image?: string; poster?: string;
  videoId?: string; label?: string; sub?: string; pct?: number; newCount: number; sortAt: number; removable: boolean;
}

const minsLeft = (p: Progress) => Math.max(1, Math.round((p.duration - p.position) / 60));

/** Build the row: resume unfinished titles, move series on to the next episode, and surface new episodes. */
export function continueItems(progress: Record<string, Progress>, status: Record<string, SeriesStatus>, watchlist: { id: string; type: string; name: string; poster?: string; background?: string }[]): Item[] {
  const items: Item[] = [];
  for (const p of Object.values(progress)) {
    const st = p.type === 'series' ? status[p.id] : undefined;
    const fresh = st && st.checkedAt >= p.updatedAt ? st.newCount : 0;
    const base = { id: p.id, type: p.type, name: p.name, image: p.background ?? p.poster, poster: p.poster, removable: true };
    if (p.duration > 0 && !isFinished(p)) {
      items.push({ ...base, videoId: p.videoId, label: p.episodeLabel ?? 'Resume', sub: `${minsLeft(p)} min left`, pct: p.position / p.duration, newCount: fresh, sortAt: p.updatedAt });
    } else if (p.type === 'series') {
      // Finished this episode: offer the next one (from the player, or from the episode tracker).
      const upToDate = st && st.checkedAt >= p.updatedAt;
      const nextId = upToDate ? st.next?.id : p.nextVideoId ?? st?.next?.id;
      if (!nextId) continue; // all caught up
      const label = upToDate && st.next ? epLabel(st.next) : p.nextEpisodeLabel ?? 'Next episode';
      const left = upToDate ? st.unwatched : 0;
      items.push({ ...base, image: (upToDate && st.next?.thumbnail) || base.image, videoId: nextId, label: `Next: ${label}`, sub: left > 1 ? `${left} episodes to go` : undefined, newCount: fresh, sortAt: Math.max(p.updatedAt, fresh ? Date.parse(st?.latestReleased ?? '') || 0 : 0) });
    }
  }
  // Watchlist shows that dropped new episodes, even if you haven't started them on Ember.
  for (const w of watchlist) {
    const st = status[w.id];
    if (w.type !== 'series' || progress[w.id] || !st?.newCount || !st.next) continue;
    items.push({ id: w.id, type: 'series', name: w.name, image: w.background ?? w.poster, poster: w.poster, videoId: st.next.id, label: epLabel(st.next), newCount: st.newCount, sortAt: Date.parse(st.latestReleased ?? '') || st.checkedAt, removable: false });
  }
  return items.sort((a, b) => b.sortAt - a.sortAt);
}

export function ContinueWatchingRow() {
  const profile = useActiveProfile();
  const clear = useProfiles((s) => s.clearProgress);
  const status = useEpisodes((s) => (profile ? s.series[profile.id] : undefined)) ?? {};
  if (!profile) return null;
  const items = continueItems(profile.progress, status, profile.watchlist).slice(0, 20);
  if (!items.length) return null;
  return (
    <ScrollRow title="Continue watching" subtitle="Pick up where you left off">
      {items.map((it) => (
        <div key={it.id} className="group relative w-72 shrink-0 sm:w-80">
          <Link to={playLink(it.type, it.id, it.videoId)} className="block overflow-hidden rounded-2xl bg-ink-850 ring-1 ring-white/5 transition hover:ring-moto-500/60">
            <div className="relative aspect-video bg-ink-800">
              {it.image && <img src={it.image} alt="" loading="lazy" className="h-full w-full object-cover transition duration-300 group-hover:scale-105" />}
              <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/30 to-transparent" />
              {it.newCount > 0 && (
                <span className="absolute left-2.5 top-2.5 inline-flex items-center gap-1 rounded-full bg-moto-600 px-2.5 py-1 text-[11px] font-bold shadow-lg">
                  <Sparkle className="h-3 w-3 fill-white" />{it.newCount === 1 ? 'New episode' : `${it.newCount} new episodes`}
                </span>
              )}
              <span className="absolute inset-0 grid place-items-center opacity-0 transition group-hover:opacity-100">
                <span className="grid h-14 w-14 place-items-center rounded-full bg-white/95 text-black shadow-xl"><Play className="h-6 w-6 translate-x-0.5 fill-black" /></span>
              </span>
              <div className="absolute inset-x-3 bottom-2.5">
                <p className="truncate font-display text-[15px] font-bold">{it.name}</p>
                <p className="truncate text-xs text-ink-300">{it.label}{it.sub && <span className="text-ink-400"> · {it.sub}</span>}</p>
              </div>
            </div>
            {it.pct !== undefined && <div className="h-1 bg-white/10"><div className="h-full bg-moto-500" style={{ width: `${Math.max(3, it.pct * 100)}%` }} /></div>}
          </Link>
          {it.removable && (
            <button onClick={() => clear(it.id)} aria-label={`Remove ${it.name} from Continue watching`} title="Remove"
              className="absolute right-2 top-2 grid h-8 w-8 place-items-center rounded-full bg-black/60 opacity-0 backdrop-blur transition hover:bg-black/80 focus:opacity-100 group-hover:opacity-100 max-lg:opacity-100">
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      ))}
    </ScrollRow>
  );
}
