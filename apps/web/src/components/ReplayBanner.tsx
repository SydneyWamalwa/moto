import { Link } from 'react-router-dom';
import { useState } from 'react';
import { ChevronRight, X } from 'lucide-react';
import { ReplayIcon } from './BrandIcons';
import { useActiveProfile } from '../store/profiles';
import { dismissReplay, featuredReplay, periodLabel } from '../lib/replay';

/** Promotes a Replay only around month end and year end, after real watching (see featuredReplay). */
export function ReplayBanner() {
  const profile = useActiveProfile();
  const [hidden, setHidden] = useState(false);
  const period = profile ? featuredReplay(profile.watchLog ?? {}) : null;
  if (!period || hidden) return null;
  const year = !period.includes('-');
  return (
    <div className="px-4 sm:px-6 lg:px-8">
      <Link to={`/replay/${period}`} className="group relative flex items-center gap-4 overflow-hidden rounded-3xl bg-gradient-to-r from-moto-500 via-moto-700 to-fuchsia-800 p-5 shadow-glow transition hover:-translate-y-0.5 sm:p-6">
        <div className="absolute -right-10 -top-10 h-40 w-40 rounded-full bg-white/10" />
        <span className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-white/20"><ReplayIcon className="h-8 w-8" /></span>
        <div className="relative min-w-0 flex-1">
          <p className="text-xs font-bold uppercase tracking-widest text-white/80">{year ? 'Your year in review' : 'Monthly recap'}</p>
          <p className="font-display text-xl font-extrabold sm:text-2xl">Your {periodLabel(period)} Replay is here</p>
          <p className="text-sm text-white/80">Top shows, movies and stars, ready to share.</p>
        </div>
        <ChevronRight className="relative h-6 w-6 transition group-hover:translate-x-1" />
        <button onClick={(e) => { e.preventDefault(); e.stopPropagation(); dismissReplay(period); setHidden(true); }}
          className="absolute right-3 top-3 grid h-7 w-7 place-items-center rounded-full bg-black/20 text-white/80 hover:bg-black/40 hover:text-white" aria-label="Hide this Replay"><X className="h-4 w-4" /></button>
      </Link>
    </div>
  );
}
