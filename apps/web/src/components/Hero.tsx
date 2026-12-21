import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Play, Plus, Check, Info } from 'lucide-react';
import type { MetaPreview } from '../lib/types';
import { titleHref } from './PosterCard';
import { useInList, useProfiles } from '../store/profiles';
import { Skeleton } from './Skeleton';

export function Hero({ items, addonId, loading }: { items: MetaPreview[]; addonId?: string; loading?: boolean }) {
  const [i, setI] = useState(0);
  const list = items.filter((m) => m.background).slice(0, 6);
  useEffect(() => {
    if (list.length < 2) return;
    const t = setInterval(() => setI((x) => (x + 1) % list.length), 8000);
    return () => clearInterval(t);
  }, [list.length]);
  const m = list[i % Math.max(1, list.length)];
  const saved = useInList('watchlist', m?.id ?? '');
  const toggle = useProfiles((s) => s.toggleIn);

  if (!m) return loading ? <Skeleton className="mx-4 mb-8 h-[40vh] rounded-3xl sm:mx-6 sm:h-[52vh] lg:mx-8" /> : <div className="h-4" />;

  return (
    <section className="relative -mt-16 mb-8 h-[68vh] min-h-[420px] w-full overflow-hidden sm:h-[72vh] lg:max-h-[760px]">
      {list.map((x, idx) => (
        <img key={x.id} src={x.background} alt="" className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-1000 ${idx === i ? 'opacity-100' : 'opacity-0'}`} />
      ))}
      <div className="absolute inset-0 bg-gradient-to-t from-ink-950 via-ink-950/40 to-ink-950/30" />
      <div className="absolute inset-0 bg-gradient-to-r from-ink-950/90 via-ink-950/30 to-transparent" />
      <div key={m.id} className="absolute inset-x-0 bottom-0 animate-fadeUp px-4 pb-10 sm:px-6 lg:px-8 lg:pb-16">
        <div className="max-w-2xl">
          <span className="mb-3 inline-flex items-center gap-2 rounded-full bg-moto-600/90 px-3 py-1 text-xs font-bold uppercase tracking-wider">Trending</span>
          <h1 className="font-display text-4xl font-extrabold leading-[1.05] tracking-tight drop-shadow sm:text-5xl lg:text-6xl">{m.name}</h1>
          <div className="mt-3 flex items-center gap-3 text-sm text-ink-300">
            {m.releaseInfo && <span>{m.releaseInfo}</span>}
            {m.imdbRating && <span className="font-semibold text-yellow-400">★ {m.imdbRating}</span>}
            <span className="capitalize">{m.type}</span>
          </div>
          {m.description && <p className="mt-3 line-clamp-3 max-w-xl text-sm text-ink-300 sm:text-base">{m.description}</p>}
          <div className="mt-6 flex flex-wrap gap-3">
            <Link to={`${titleHref(m, addonId)}${addonId ? '&' : '?'}autoplay=1`} className="btn-primary px-6 py-3 text-base"><Play className="h-5 w-5 fill-white" /> Play</Link>
            <Link to={titleHref(m, addonId)} className="btn-ghost px-5 py-3 text-base"><Info className="h-5 w-5" /> Details</Link>
            <button onClick={() => toggle('watchlist', { id: m.id, type: m.type, name: m.name, poster: m.poster, background: m.background, releaseInfo: m.releaseInfo, addonId })}
              className="btn-icon h-12 w-12" aria-label={saved ? 'Remove from watchlist' : 'Add to watchlist'}>
              {saved ? <Check /> : <Plus />}
            </button>
          </div>
        </div>
        {list.length > 1 && (
          <div className="mt-8 flex gap-1.5">
            {list.map((x, idx) => (
              <button key={x.id} onClick={() => setI(idx)} aria-label={`Show ${x.name}`}
                className={`h-1.5 rounded-full transition-all ${idx === i ? 'w-8 bg-moto-500' : 'w-3 bg-white/30 hover:bg-white/60'}`} />
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
