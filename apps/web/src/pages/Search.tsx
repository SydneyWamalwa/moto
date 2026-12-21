import { useSearchParams } from 'react-router-dom';
import { SearchX } from 'lucide-react';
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
  const [params] = useSearchParams();
  const q = params.get('q') ?? '';
  const { addons } = useLoadedAddons();
  const { data, loading } = useAsync(() => (q && addons.length ? searchAll(addons, q) : Promise.resolve([])), [q, addons]);

  return (
    <div className="space-y-8 pt-2">
      <h1 className="px-4 font-display text-3xl font-extrabold tracking-tight sm:px-6 lg:px-8">Results for “{q}”</h1>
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
    </div>
  );
}
