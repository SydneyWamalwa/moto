import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Bookmark, Heart, History, Trash2 } from 'lucide-react';
import { useActiveProfile, useProfiles } from '../store/profiles';
import { PosterGrid } from '../components/Row';
import { PosterCard } from '../components/PosterCard';
import { EmptyState } from '../components/EmptyState';

const TABS = [
  { id: 'watchlist', label: 'Watchlist', icon: Bookmark },
  { id: 'favorites', label: 'Favourites', icon: Heart },
  { id: 'history', label: 'History', icon: History },
] as const;
type Tab = (typeof TABS)[number]['id'];
type Sort = 'added' | 'name' | 'year';

export default function Library() {
  const profile = useActiveProfile();
  const clear = useProfiles((s) => s.clearProgress);
  const [tab, setTab] = useState<Tab>('watchlist');
  const [type, setType] = useState<'all' | 'movie' | 'series'>('all');
  const [sort, setSort] = useState<Sort>('added');
  if (!profile) return null;

  const history = Object.values(profile.progress).sort((a, b) => b.updatedAt - a.updatedAt);
  const list = (tab === 'history' ? history : profile[tab])
    .filter((m) => type === 'all' || m.type === type)
    .sort((a, b) => sort === 'name' ? a.name.localeCompare(b.name) : sort === 'year' ? (b.releaseInfo ?? '').localeCompare(a.releaseInfo ?? '') : b.addedAt - a.addedAt);

  return (
    <div className="px-4 pt-2 sm:px-6 lg:px-8">
      <h1 className="mb-6 font-display text-3xl font-extrabold tracking-tight">Library</h1>
      <div className="mb-6 flex flex-wrap items-center gap-3">
        <div className="inline-flex rounded-full bg-white/5 p-1">
          {TABS.map(({ id, label, icon: Icon }) => (
            <button key={id} onClick={() => setTab(id)} className={`inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-sm font-semibold transition ${tab === id ? 'bg-moto-600 text-white' : 'text-ink-300 hover:text-white'}`}>
              <Icon className="h-4 w-4" /><span className="hidden min-[420px]:inline">{label}</span>
            </button>
          ))}
        </div>
        <select value={type} onChange={(e) => setType(e.target.value as typeof type)} className="input w-auto rounded-full py-2">
          <option value="all">All types</option><option value="movie">Movies</option><option value="series">Series</option>
        </select>
        {tab !== 'history' && (
          <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} className="input w-auto rounded-full py-2">
            <option value="added">Recently added</option><option value="name">A–Z</option><option value="year">Release year</option>
          </select>
        )}
      </div>

      {!list.length ? (
        <EmptyState icon={TABS.find((t) => t.id === tab)!.icon} title={tab === 'history' ? 'Nothing watched yet' : `Your ${tab === 'favorites' ? 'favourites' : 'watchlist'} is empty`}
          action={<Link to="/discover" className="btn-primary">Discover something</Link>}>
          {tab === 'watchlist' ? 'Add titles with the + button. Upcoming episodes and releases show up in your Calendar.' : 'Tap the heart on any title to keep it here.'}
        </EmptyState>
      ) : tab === 'history' ? (
        <div className="grid grid-cols-2 gap-x-3 gap-y-5 min-[480px]:grid-cols-3 sm:grid-cols-4 md:grid-cols-5 xl:grid-cols-6 2xl:grid-cols-8">
          {history.filter((m) => type === 'all' || m.type === type).map((p) => (
            <div key={p.id} className="group relative">
              <PosterCard meta={{ ...p, releaseInfo: p.episodeLabel ?? p.releaseInfo }} addonId={p.addonId} progress={p.duration ? p.position / p.duration : 0} />
              <button onClick={() => clear(p.id)} aria-label="Remove from history" className="absolute right-2 top-2 rounded-full bg-black/70 p-1.5 opacity-100 transition sm:opacity-0 sm:group-hover:opacity-100"><Trash2 className="h-3.5 w-3.5" /></button>
            </div>
          ))}
        </div>
      ) : <PosterGrid metas={list} />}
    </div>
  );
}
