import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Puzzle } from 'lucide-react';
import { useLoadedAddons } from '../hooks/useAddons';
import { useActiveProfile } from '../store/profiles';
import { browsable, fetchCatalog, type LoadedAddon } from '../lib/addons';
import { useAsync } from '../hooks/useAsync';
import { Hero } from '../components/Hero';
import { CatalogRow } from '../components/CatalogRow';
import { MetaRow } from '../components/Row';
import { EmptyState } from '../components/EmptyState';
import { ReplayBanner } from '../components/ReplayBanner';
import { ContinueWatchingRow } from '../components/ContinueWatching';
import { peopleAddons, browseCatalog } from '../lib/people';
import { PersonCard } from './People';
import { ScrollRow } from '../components/Row';
import type { CatalogDef } from '../lib/types';
import { api, useAccount, type Feed, type Ranked } from '../lib/social';
import { WatchingNowCard, LiveDot } from '../components/Social';

const KIDS_GENRES = ['Family', 'Animation', 'kids'];

/** In kids profiles, only show catalogs that can be filtered to family content. */
function kidsExtra(c: CatalogDef): Record<string, string> | null {
  const g = c.extra?.find((e) => e.name === 'genre');
  const opt = g?.options?.find((o) => KIDS_GENRES.includes(o));
  return opt ? { genre: opt } : null;
}

type Section = { key: string; addon: LoadedAddon; catalog: CatalogDef; extra: Record<string, string | undefined>; title?: string };
/** Free collections (open movies, public-domain classics) go after everything else. */
const isOpen = (s: Section) => s.addon.manifest.id === 'app.moto.opencinema' || /public[- ]domain|open (movies|cinema)/i.test(s.catalog.name);

const AFRICA_HOME: [string, string][] = [
  ['movie', 'african'], ['movie', 'africa_new'], ['movie', 'nollywood'], ['series', 'african'],
  ['movie', 'east_africa'], ['movie', 'south_africa'], ['movie', 'west_africa'], ['movie', 'north_africa'], ['series', 'nollywood'],
];
const africaTitle = (c: CatalogDef) => {
  const kind = c.type === 'movie' ? 'Movies' : 'Series';
  if (c.id === 'african') return `🌍 Made in Africa · ${kind}`;
  if (c.id === 'africa_new') return `🌍 ${c.name}`;
  return `🌍 ${c.name} ${kind.toLowerCase()}`;
};

export default function Home() {
  const { addons, loading } = useLoadedAddons();
  const profile = useActiveProfile();
  const kids = profile?.kids ?? false;
  const [platform, setPlatform] = useState('Netflix');

  const discover = addons.find((a) => a.manifest.id === 'app.moto.discover');
  const discoverReady = useAsync(async () => {
    if (!discover) return false;
    const c = discover.manifest.catalogs.find((x) => x.id === 'trending')!;
    return (await fetchCatalog(discover, c).catch(() => [])).length > 0;
  }, [discover?.base]);
  const useDiscover = Boolean(discover && discoverReady.data);
  const addonsLoadingOrProbe = loading || discoverReady.loading;

  // Hero: Ember Discover trending, else first catalog that has backgrounds (e.g. Cinemeta)
  const heroSource = useMemo(() => {
    if (useDiscover) return { addon: discover!, catalog: discover!.manifest.catalogs.find((c) => c.id === 'trending' && c.type === 'movie')! };
    for (const a of addons) for (const c of a.manifest.catalogs) if ((c.type === 'movie' || c.type === 'series') && browsable(c) && a.manifest.id !== 'app.moto.opencinema') return { addon: a, catalog: c };
    return null;
  }, [addons, useDiscover, discover]);
  const hero = useAsync(() => (heroSource && !kids ? fetchCatalog(heroSource.addon, heroSource.catalog) : Promise.resolve([])), [heroSource?.addon.base, heroSource?.catalog.id, kids]);


  const rows = useMemo(() => {
    const out: { addon: LoadedAddon; catalog: CatalogDef; extra: Record<string, string> }[] = [];
    for (const a of addons) {
      for (const c of a.manifest.catalogs) {
        if (!browsable(c) || c.type === 'tv' || c.type === 'channel') continue;
        if (a.manifest.id === 'app.moto.discover' && (!useDiscover || c.group === 'Africa' || c.id === 'upcoming')) continue;
        if (useDiscover && a.manifest.id === 'com.linvo.cinemeta') continue; // avoid duplicate rows
        if (kids) { const e = kidsExtra(c); if (e) out.push({ addon: a, catalog: c, extra: e }); continue; }
        out.push({ addon: a, catalog: c, extra: {} });
      }
    }
    return out.slice(0, 14);
  }, [addons, kids, useDiscover]);

  const live = addons.find((a) => a.manifest.id === 'app.moto.live');
  const platformCatalog = discover?.manifest.catalogs.find((c) => c.id === 'platform' && c.type === 'series');
  const platformMovies = discover?.manifest.catalogs.find((c) => c.id === 'platform' && c.type === 'movie');
  const platforms = platformCatalog?.extra?.find((e) => e.name === 'provider')?.options ?? [];
  // The Africa section: the general rows first, then regions. The rest (classics, more series) live in Discover.
  const african = AFRICA_HOME.flatMap(([type, id]) => discover?.manifest.catalogs.find((c) => c.type === type && c.id === id) ?? []);

  const sections = useMemo(() => {
    const out: Section[] = [];
    // African rows come from Wikidata, so they work even without a Trakt/TMDB key
    if (discover && !kids) for (const c of african) out.push({ key: `af/${c.type}/${c.id}`, addon: discover!, catalog: c, extra: {}, title: africaTitle(c) });
    if (live) out.push({ key: 'live', addon: live, catalog: live.manifest.catalogs[0], extra: kids ? { genre: 'kids' } : {}, title: '📺 Live now across Africa' });
    for (const r of rows) out.push({ key: `${r.addon.manifest.id}/${r.catalog.type}/${r.catalog.id}`, ...r });
    return out;
  }, [rows, african.map((c) => c.id).join(), discover, live, kids, useDiscover]); // eslint-disable-line react-hooks/exhaustive-deps
  const [counts, setCounts] = useState<Record<string, number>>({});
  const setCount = useCallback((key: string, n: number) => setCounts((c) => (c[key] === n ? c : { ...c, [key]: n })), []);
  // Reorder once, when every row has loaded (or after a few seconds), not as each one arrives
  const [settled, setSettled] = useState(false);
  useEffect(() => { const t = window.setTimeout(() => setSettled(true), 5000); return () => window.clearTimeout(t); }, []);
  const allIn = sections.length > 0 && sections.every((s) => s.key in counts);
  const ranked = useMemo(() => {
    if (!(settled || allIn)) return null;
    return new Map([...sections].map((s, i) => ({ s, i }))
      .sort((a, b) => Number(isOpen(a.s)) - Number(isOpen(b.s)) || (counts[b.s.key] ?? -1) - (counts[a.s.key] ?? -1) || a.i - b.i)
      .map(({ s }, rank) => [s.key, rank]));
  }, [settled, allIn, sections, counts]);
  const orderOf = (s: Section, i: number) => ranked?.get(s.key) ?? (isOpen(s) ? 1000 + i : i);

  if (!loading && !addons.length) {
    return <EmptyState icon={Puzzle} title="No addons yet" action={<Link to="/addons" className="btn-primary">Browse addons</Link>}>Addons bring catalogs, metadata and streams into Ember. Install a few to get started.</EmptyState>;
  }

  return (
    <div className="space-y-10">
      {!kids ? <Hero items={hero.data ?? []} loading={hero.loading || addonsLoadingOrProbe} addonId={heroSource?.addon.manifest.id} /> : <div className="h-4" />}

      <ReplayBanner />

      {!kids && <FriendsRows />}

      <ContinueWatchingRow />
      {profile && profile.watchlist.length > 0 && <MetaRow title="My watchlist" metas={profile.watchlist} href="/library" />}

      {useDiscover && !kids && platformCatalog && (
        <section className="space-y-4">
          <div className="scroll-row px-4 sm:px-6 lg:px-8" role="tablist" aria-label="Streaming platforms">
            {platforms.map((p) => (
              <button key={p} role="tab" aria-selected={platform === p} onClick={() => setPlatform(p)} className={`chip ${platform === p ? 'chip-active' : ''}`}>{p}</button>
            ))}
          </div>
          <CatalogRow addon={discover!} catalog={platformCatalog} extra={{ provider: platform, region: profile?.prefs.region }} title={`Series on ${platform}`} />
          {platformMovies && <CatalogRow addon={discover!} catalog={platformMovies} extra={{ provider: platform, region: profile?.prefs.region }} title={`Movies on ${platform}`} />}
        </section>
      )}

      {!kids && <PopularPeople />}

      {/* Catalog rows, fullest first; free/public-domain collections last */}
      <div className="flex flex-col gap-10">
        {sections.map((s, i) => (
          <div key={s.key} style={{ order: orderOf(s, i) }}>
            <CatalogRow addon={s.addon} catalog={s.catalog} extra={s.extra} title={s.title} onCount={(n) => setCount(s.key, n)} />
          </div>
        ))}
      </div>
    </div>
  );
}

/** "Popular people" row: tap a face to see their movies and shows. */
function PopularPeople() {
  const { addons } = useLoadedAddons();
  const provider = peopleAddons(addons)[0];
  const c = provider && browseCatalog(provider);
  const { data } = useAsync(() => (provider && c ? fetchCatalog(provider, c).catch(() => []) : Promise.resolve([])), [provider?.base]);
  if (!data?.length) return null;
  return (
    <ScrollRow title="Popular people" subtitle="Actors and actresses everyone’s watching" href="/people">
      {data.map((p) => <div key={p.id} className="w-28 shrink-0 sm:w-32"><PersonCard p={p} /></div>)}
    </ScrollRow>
  );
}

/** "Friends watching now" + "Trending on Ember" — only when this profile is signed in to Ember Social. */
function FriendsRows() {
  const account = useAccount();
  const [feed, setFeed] = useState<Feed | null>(null);
  const [top, setTop] = useState<Ranked[]>([]);
  useEffect(() => {
    if (!account) return;
    let alive = true;
    const load = () => {
      api.feed().then((f) => alive && setFeed(f)).catch(() => {});
      api.trending('global', 'week').then((r) => alive && setTop(r)).catch(() => {});
    };
    load();
    const t = setInterval(load, 60000);
    return () => { alive = false; clearInterval(t); };
  }, [account]);
  if (!account) return null;
  return (<>
    {feed && feed.watchingNow.length > 0 && (
      <ScrollRow title={<span className="inline-flex items-center gap-2"><LiveDot />Friends watching now</span>} href="/friends">
        {feed.watchingNow.map((w) => <WatchingNowCard key={w.user.username} user={w.user} item={w.item} />)}
      </ScrollRow>
    )}
    {top.length > 0 && (
      <MetaRow title="🔥 Most watched on Ember this week" href="/friends?tab=rankings"
        metas={top.slice(0, 20).map((r) => ({ id: r.id, type: r.type, name: r.name, poster: r.poster ?? undefined, releaseInfo: `#${r.rank} · ${r.viewers} watching` }))} />
    )}
  </>);
}
