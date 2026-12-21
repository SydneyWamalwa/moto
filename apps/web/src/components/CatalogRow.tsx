import type { ReactNode } from 'react';
import { fetchCatalog, type LoadedAddon } from '../lib/addons';
import type { CatalogDef } from '../lib/types';
import { useAsync } from '../hooks/useAsync';
import { MetaRow } from './Row';

const TYPE_LABEL: Record<string, string> = { movie: 'Movies', series: 'Series', tv: 'Channels', channel: 'Channels' };

export function catalogHref(addon: LoadedAddon, c: CatalogDef, extra: Record<string, string | undefined> = {}) {
  const q = new URLSearchParams({ addon: addon.manifest.id, type: c.type, catalog: c.id });
  for (const [k, v] of Object.entries(extra)) if (v) q.set(k, v);
  return `/discover?${q}`;
}

export function CatalogRow({ addon, catalog, extra = {}, title, action }: { addon: LoadedAddon; catalog: CatalogDef; extra?: Record<string, string | undefined>; title?: ReactNode; action?: ReactNode }) {
  const key = JSON.stringify(extra);
  const { data, loading } = useAsync(() => fetchCatalog(addon, catalog, extra), [addon.base, catalog.id, catalog.type, key]);
  return (
    <MetaRow
      title={title ?? `${catalog.name} · ${TYPE_LABEL[catalog.type] ?? catalog.type}`}
      subtitle={addon.manifest.name}
      metas={data ?? []}
      loading={loading}
      href={catalogHref(addon, catalog, extra)}
      addonId={addon.manifest.id}
      action={action}
    />
  );
}
