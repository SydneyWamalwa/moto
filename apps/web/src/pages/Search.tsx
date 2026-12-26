import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Search as SearchIcon, SearchX } from 'lucide-react';
import { useLoadedAddons } from '../hooks/useAddons';
import { useAsync } from '../hooks/useAsync';
import { searchAll } from '../lib/addons';
import { MetaRow } from '../components/Row';
import { EmptyState } from '../components/EmptyState';
import { Skeleton } from '../components/Skeleton';
import { ScrollRow } from '../components/Row';
import { PersonCard } from './People';

const LABEL: Record<string, string> = { movie: 'Movies', series: 'Series', tv: 'Channels', person: 'People' };

export default function Search() {
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const [draft, setDraft] = useState(q);
  useEffect(() => setDraft(q), [q]);
  const { addons } = useLoadedAddons();
  const { data, loading } = useAsync(() => (q && addons.length ? searchAll(addons, q) : Promise.resolve([])), [q, addons]);

  return (
    <div className="space-y-8 pt-2">
      {/* Phones: the header has only a search button, so the box lives here */}
      <form onSubmit={(e) => { e.preventDefault(); if (draft.trim()) setParams({ q: draft.trim() }, { replace: true }); }} className="relative px-4 sm:hidden">
        <SearchIcon className="pointer-events-none absolute left-7 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
        <input value={draft} onChange={(e) => setDraft(e.target.value)} autoFocus={!q} type="search" enterKeyHint="search"
          placeholder="Movies, shows, channels, people…" aria-label="Search" className="input rounded-full py-3 pl-10" />
      </form>
      {!q ? <EmptyState icon={SearchIcon} title="Search Ember">Find movies, series, live channels, actors and actresses.</EmptyState> : <>
      <h1 className="px-4 font-display text-2xl font-extrabold tracking-tight sm:px-6 sm:text-3xl lg:px-8">Results for “{q}”</h1>
      {loading && !data?.length && <div className="space-y-3 px-4 sm:px-6 lg:px-8">{[1, 2].map((i) => <Skeleton key={i} className="h-64" />)}</div>}
      {!loading && !data?.length && <EmptyState icon={SearchX} title="No matches">Try a different spelling, or install more addons for wider coverage.</EmptyState>}
      {data?.filter((r) => r.catalog.type === 'person').map(({ addon, metas }) => (
        <ScrollRow key={`${addon.manifest.id}/people`} title="People" subtitle="Actors, actresses and directors" href={`/people?q=${encodeURIComponent(q)}`}>
          {metas.map((p) => <div key={p.id} className="w-28 shrink-0 sm:w-32"><PersonCard p={p} /></div>)}
        </ScrollRow>
      ))}
      {data?.filter((r) => r.catalog.type !== 'person').map(({ addon, catalog, metas }) => (
        <MetaRow key={`${addon.manifest.id}/${catalog.type}/${catalog.id}`} title={LABEL[catalog.type] ?? catalog.type} subtitle={addon.manifest.name} metas={metas} addonId={addon.manifest.id} />
      ))}
      </>}
    </div>
  );
}
