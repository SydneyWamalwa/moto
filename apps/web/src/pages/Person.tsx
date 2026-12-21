import { useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Cake, MapPin, Play, UserRound, Shuffle } from 'lucide-react';
import { useLoadedAddons } from '../hooks/useAddons';
import { useAsync } from '../hooks/useAsync';
import { fetchMeta } from '../lib/addons';
import type { Credit } from '../lib/types';
import { PosterCard, playHref } from '../components/PosterCard';
import { Skeleton } from '../components/Skeleton';
import { BackButton } from '../components/BackButton';
import { EmptyState } from '../components/EmptyState';

type Filter = 'all' | 'movie' | 'series';
type Sort = 'popular' | 'newest' | 'oldest' | 'rating';

const age = (birthday?: string, deathday?: string) => {
  if (!birthday) return null;
  const end = deathday ? new Date(deathday) : new Date();
  const b = new Date(birthday);
  return end.getFullYear() - b.getFullYear() - (end < new Date(end.getFullYear(), b.getMonth(), b.getDate()) ? 1 : 0);
};

export default function Person() {
  const { id: raw = '' } = useParams();
  const id = decodeURIComponent(raw);
  const nav = useNavigate();
  const { addons, loading: addonsLoading } = useLoadedAddons();
  const { data, loading } = useAsync(async () => (addons.length ? fetchMeta(addons, 'person', id) : null), [addons, id]);
  const [filter, setFilter] = useState<Filter>('all');
  const [sort, setSort] = useState<Sort>('popular');
  const [bioOpen, setBioOpen] = useState(false);
  const person = data?.meta;
  const addonId = data?.addon.manifest.id;

  const credits = useMemo(() => {
    const list = (person?.credits ?? []).filter((c) => filter === 'all' || c.type === filter);
    const year = (c: Credit) => Number(c.releaseInfo ?? 0);
    return [...list].sort((a, b) => sort === 'newest' ? year(b) - year(a) : sort === 'oldest' ? (year(a) || 9999) - (year(b) || 9999) : sort === 'rating' ? Number(b.imdbRating ?? 0) - Number(a.imdbRating ?? 0) : (b.popularity ?? 0) - (a.popularity ?? 0));
  }, [person, filter, sort]);

  if (loading || addonsLoading) {
    return <div className="flex gap-6 px-4 pt-6 sm:px-6 lg:px-8"><Skeleton className="h-56 w-56 shrink-0 !rounded-full" /><div className="flex-1 space-y-3"><Skeleton className="h-10 w-2/3" /><Skeleton className="h-24" /></div></div>;
  }
  if (!person) return <EmptyState icon={UserRound} title="Person not found">We couldn’t load this profile.</EmptyState>;

  const movies = person.credits?.filter((c) => c.type === 'movie').length ?? 0;
  const shows = person.credits?.filter((c) => c.type === 'series').length ?? 0;
  const years = age(person.birthday, person.deathday);
  const released = (person.credits ?? []).filter((c) => c.releaseInfo && Number(c.releaseInfo) <= new Date().getFullYear());
  const surprise = () => { const c = released[Math.floor(Math.random() * Math.min(released.length, 20))]; if (c) nav(playHref(c, addonId)); };
  const topPick = released[0];

  return (
    <div className="relative">
      <div className="absolute inset-x-0 -top-16 h-[55vh] overflow-hidden">
        {person.background && <img src={person.background} alt="" className="h-full w-full scale-110 object-cover opacity-30 blur-2xl" />}
        <div className="absolute inset-0 bg-gradient-to-b from-moto-900/30 via-ink-950/70 to-ink-950" />
      </div>
      <div className="relative px-4 pt-4 sm:px-6 lg:px-8 lg:pt-6">
        <BackButton fallback="/people" className="mb-4 lg:mb-6" />
        <div className="flex flex-col items-center gap-6 text-center sm:flex-row sm:items-end sm:text-left">
          <div className="h-44 w-44 shrink-0 overflow-hidden rounded-full bg-ink-800 shadow-2xl ring-4 ring-moto-600/60 sm:h-56 sm:w-56">
            {person.poster ? <img src={person.poster} alt={person.name} className="h-full w-full object-cover" /> : <UserRound className="m-auto h-full w-1/2 text-ink-400" />}
          </div>
          <div className="min-w-0 animate-fadeUp">
            {person.knownFor && <p className="text-xs font-bold uppercase tracking-widest text-moto-400">{person.knownFor === 'Acting' ? 'Actor · Actress' : person.knownFor}</p>}
            <h1 className="mt-1 font-display text-4xl font-extrabold tracking-tight sm:text-5xl">{person.name}</h1>
            <div className="mt-3 flex flex-wrap justify-center gap-x-4 gap-y-1 text-sm text-ink-300 sm:justify-start">
              {person.birthday && <span className="inline-flex items-center gap-1.5"><Cake className="h-4 w-4" />{new Date(person.birthday).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })}{years !== null && ` (${person.deathday ? `died at ${years}` : `age ${years}`})`}</span>}
              {person.placeOfBirth && <span className="inline-flex items-center gap-1.5"><MapPin className="h-4 w-4" />{person.placeOfBirth}</span>}
            </div>
            <p className="mt-2 text-sm text-ink-400">{movies} movies · {shows} shows</p>
            <div className="mt-5 flex flex-wrap justify-center gap-3 sm:justify-start">
              {topPick && <button onClick={() => nav(playHref(topPick, addonId))} className="btn-primary"><Play className="h-4 w-4 fill-white" />Play {topPick.name}</button>}
              {released.length > 1 && <button onClick={surprise} className="btn-ghost"><Shuffle className="h-4 w-4" />Surprise me</button>}
            </div>
          </div>
        </div>

        {person.description && (
          <div className="mt-8 max-w-4xl">
            <p className={`whitespace-pre-line text-[15px] leading-relaxed text-ink-300 ${bioOpen ? '' : 'line-clamp-4'}`}>{person.description}</p>
            {person.description.length > 220 && <button onClick={() => setBioOpen((o) => !o)} className="mt-2 text-sm font-semibold text-moto-400 hover:text-moto-300">{bioOpen ? 'Show less' : 'Read more'}</button>}
          </div>
        )}

        <div className="mb-5 mt-10 flex flex-wrap items-center gap-3">
          <h2 className="h-section mr-auto">Filmography</h2>
          <div className="inline-flex rounded-full bg-white/5 p-1">
            {([['all', `All ${movies + shows}`], ['movie', `Movies ${movies}`], ['series', `Shows ${shows}`]] as const).map(([k, l]) => (
              <button key={k} onClick={() => setFilter(k)} className={`rounded-full px-3.5 py-1.5 text-sm font-semibold transition ${filter === k ? 'bg-moto-600' : 'text-ink-300 hover:text-white'}`}>{l}</button>
            ))}
          </div>
          <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} className="input w-auto rounded-full py-2" aria-label="Sort">
            <option value="popular">Most popular</option><option value="newest">Newest</option><option value="oldest">Oldest</option><option value="rating">Highest rated</option>
          </select>
        </div>
        <div className="grid grid-cols-2 gap-x-3 gap-y-5 min-[480px]:grid-cols-3 sm:grid-cols-4 md:grid-cols-5 xl:grid-cols-6 2xl:grid-cols-8">
          {credits.map((c) => (
            <div key={`${c.type}:${c.id}`}>
              <PosterCard meta={c} addonId={addonId} />
              {(c.character || c.job) && <p className="-mt-0.5 truncate px-0.5 text-xs text-moto-300/80">{c.character ? `as ${c.character}` : c.job}</p>}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
