import { Link } from 'react-router-dom';
import { Star, Bookmark } from 'lucide-react';
import { useState } from 'react';
import type { MetaPreview } from '../lib/types';
import { useInList } from '../store/profiles';

export function titleHref(m: Pick<MetaPreview, 'id' | 'type'>, addonId?: string) {
  if (m.type === 'person') return `/person/${encodeURIComponent(m.id)}`;
  return `/title/${m.type}/${encodeURIComponent(m.id)}${addonId ? `?addon=${encodeURIComponent(addonId)}` : ''}`;
}

/** Title page that starts the best stream right away. */
export const playHref = (m: Pick<MetaPreview, 'id' | 'type'>, addonId?: string) => {
  const h = titleHref(m, addonId);
  return `${h}${h.includes('?') ? '&' : '?'}autoplay=1`;
};

export function PosterCard({ meta, addonId, progress, className = '' }: { meta: MetaPreview; addonId?: string; progress?: number; className?: string }) {
  const [broken, setBroken] = useState(false);
  const saved = useInList('watchlist', meta.id);
  const square = meta.posterShape === 'square';
  const landscape = meta.posterShape === 'landscape';
  return (
    <Link to={titleHref(meta, addonId)} className={`group relative block shrink-0 ${className}`} title={meta.name}>
      <div className={`relative overflow-hidden rounded-xl bg-ink-800 ring-1 ring-white/5 transition duration-300 group-hover:-translate-y-1 group-hover:ring-moto-500/60 group-hover:shadow-glow ${square ? 'aspect-square' : landscape ? 'aspect-video' : 'aspect-[2/3]'}`}>
        {meta.poster && !broken ? (
          <img src={meta.poster} alt="" loading="lazy" decoding="async" onError={() => setBroken(true)}
            className={`h-full w-full transition duration-500 group-hover:scale-105 ${square ? 'object-contain p-4' : 'object-cover'}`} />
        ) : (
          <div className="flex h-full w-full items-end bg-gradient-to-br from-moto-900/60 to-ink-800 p-3">
            <span className="font-display text-sm font-bold leading-tight">{meta.name}</span>
          </div>
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent opacity-0 transition group-hover:opacity-100" />
        {meta.imdbRating && (
          <span className="absolute left-2 top-2 inline-flex items-center gap-1 rounded-md bg-black/70 px-1.5 py-0.5 text-[11px] font-semibold backdrop-blur">
            <Star className="h-3 w-3 fill-yellow-400 text-yellow-400" />{meta.imdbRating}
          </span>
        )}
        {saved && <span className="absolute right-2 top-2 rounded-md bg-moto-600 p-1"><Bookmark className="h-3 w-3 fill-white" /></span>}
        {progress !== undefined && (
          <div className="absolute inset-x-2 bottom-2 h-1 overflow-hidden rounded-full bg-white/20">
            <div className="h-full rounded-full bg-moto-500" style={{ width: `${Math.min(100, progress * 100)}%` }} />
          </div>
        )}
      </div>
      <div className="mt-2 px-0.5">
        <p className="truncate text-[13px] font-medium text-ink-300 group-hover:text-white sm:text-sm">{meta.name}</p>
        {meta.releaseInfo && <p className="truncate text-xs text-ink-400">{meta.releaseInfo}</p>}
      </div>
    </Link>
  );
}
