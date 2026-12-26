import { AddonBuilder, type Meta, type MetaPreview, type Manifest, type Video, type Credit } from '@moto/addon-sdk';
import { config } from '../config.js';
import { TTLCache, fetchJson } from '../util/cache.js';
import { TRAKT_NETWORKS, traktAfrican, traktCatalog, traktMeta, traktPeopleCatalog, traktPersonMeta } from './trakt.js';
import { AFRICA_QID, AFRICA_ROWS, africanTitles, mergeById, postersFirst } from './africa.js';

/**
 * Ember Discover — trending, African cinema, "Series on Netflix/Showmax/…", people and full metadata.
 * Data source: TMDB when TMDB_API_KEY is set, otherwise Trakt (TRAKT_CLIENT_ID — free and instant).
 */
export const discoverSource: 'tmdb' | 'trakt' | null = config.tmdbKey ? 'tmdb' : config.traktClientId ? 'trakt' : null;
const API = 'https://api.themoviedb.org/3';
const IMG = 'https://image.tmdb.org/t/p';
const cache = new TTLCache<unknown>(6 * 60 * 60_000, 2000);

/** TMDB watch-provider ids. Pipes mean "any of" (some services have regional ids). */
export const PLATFORMS: Record<string, string> = {
  Netflix: '8',
  'Prime Video': '9|119',
  'Disney+': '337',
  Showmax: '55',
  'Apple TV+': '350',
  Max: '1899|384',
  'Paramount+': '531',
  Hulu: '15',
  Crunchyroll: '283',
  'YouTube Premium': '188',
};

export const AFRICAN_COUNTRIES = Object.keys(AFRICA_QID);
const REGIONS = ['KE', 'NG', 'ZA', 'GH', 'EG', 'TZ', 'UG', 'MA', 'RW', 'US', 'GB', 'CA', 'FR', 'DE', 'IN'];

const GENRES = ['Action', 'Adventure', 'Animation', 'Comedy', 'Crime', 'Documentary', 'Drama', 'Family', 'Fantasy', 'History', 'Horror', 'Music', 'Mystery', 'Romance', 'Science Fiction', 'Thriller', 'War', 'Western'];

const types = ['movie', 'series'] as const;
const catalogs: Manifest['catalogs'] = types.flatMap((type): Manifest['catalogs'] => [
  { type, id: 'trending', name: 'Trending this week' },
  { type, id: 'popular', name: 'Popular', extra: [{ name: 'genre', options: GENRES }, { name: 'skip' }] },
  { type, id: 'top_rated', name: 'Top rated', extra: [{ name: 'genre', options: GENRES }, { name: 'skip' }] },
  { type, id: 'african', name: 'Made in Africa', group: 'Africa', extra: [{ name: 'country', options: AFRICAN_COUNTRIES }, { name: 'genre', options: GENRES }, { name: 'skip' }] },
  ...Object.entries(AFRICA_ROWS).filter(([, r]) => r.types.includes(type))
    .map(([id, r]) => ({ type, id, name: r.name, group: 'Africa', extra: [{ name: 'skip' }] })),
  {
    type, id: 'platform', name: 'On streaming platforms', group: 'Platforms',
    extra: [{ name: 'provider', isRequired: true, options: Object.keys(discoverSource === 'trakt' ? TRAKT_NETWORKS : PLATFORMS) }, { name: 'region', options: REGIONS }, { name: 'genre', options: GENRES }, { name: 'skip' }],
  },
  { type, id: 'upcoming', name: type === 'movie' ? 'Coming soon' : 'Airing this week' },
  { type, id: 'search', name: 'Search', extra: [{ name: 'search', isRequired: true }] },
]).concat([
  { type: 'person', id: 'popular_people', name: 'Popular people', extra: [{ name: 'skip' }] },
  { type: 'person', id: 'search_people', name: 'People', extra: [{ name: 'search', isRequired: true }, { name: 'skip' }] },
])
  // Trakt knows a show's network but not which service streams a movie, so "Movies on …" is TMDB-only.
  .filter((c) => !(discoverSource === 'trakt' && c.id === 'platform' && c.type === 'movie'));

export const discoverManifest: Manifest = {
  id: 'app.moto.discover',
  version: '1.0.0',
  name: 'Ember Discover',
  description: `Trending titles, African cinema and catalogs for Netflix, Showmax, Prime Video, Disney+ and more. Metadata by ${discoverSource === 'trakt' ? 'Trakt' : 'TMDB'}.`,
  types: ['movie', 'series', 'person'],
  resources: ['catalog', { name: 'meta', types: ['movie', 'series', 'person'], idPrefixes: ['tmdb:', 'tt', 'tmdbperson:', 'trakt:', 'traktperson:'] }],
  idPrefixes: ['tmdb:', 'tt', 'tmdbperson:', 'trakt:', 'traktperson:'],
  catalogs,
  official: true,
};

type Raw = Record<string, any>;

async function tmdb<T = Raw>(path: string, params: Record<string, string | number | undefined> = {}): Promise<T> {
  if (!config.tmdbKey) throw new Error('TMDB_API_KEY is not set on the Ember server');
  const qs = new URLSearchParams({ language: 'en-US' });
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== '') qs.set(k, String(v));
  const isBearer = config.tmdbKey.length > 40;
  if (!isBearer) qs.set('api_key', config.tmdbKey);
  const url = `${API}${path}?${qs}`;
  return cache.get(url, () => fetchJson(url, isBearer ? { headers: { Authorization: `Bearer ${config.tmdbKey}` } } : undefined)) as Promise<T>;
}

let genreIds: Promise<Record<string, Record<string, number>>> | null = null;
async function genreId(type: 'movie' | 'tv', name?: string) {
  if (!name) return undefined;
  genreIds ??= Promise.all([tmdb('/genre/movie/list'), tmdb('/genre/tv/list')]).then(([m, t]) => ({
    movie: Object.fromEntries(m.genres.map((g: Raw) => [g.name, g.id])),
    tv: Object.fromEntries(t.genres.map((g: Raw) => [g.name, g.id])),
  }));
  const ids = await genreIds;
  // TV uses combined names like "Action & Adventure", "Sci-Fi & Fantasy"
  const match = Object.entries(ids[type]).find(([n]) => n === name || n.includes(name.split(' ')[0]));
  return match?.[1];
}

function preview(r: Raw, type: 'movie' | 'series'): MetaPreview {
  const date: string | undefined = r.release_date ?? r.first_air_date;
  return {
    id: `tmdb:${r.id}`,
    type,
    name: r.title ?? r.name,
    poster: r.poster_path ? `${IMG}/w342${r.poster_path}` : undefined,
    background: r.backdrop_path ? `${IMG}/w1280${r.backdrop_path}` : undefined,
    description: r.overview,
    releaseInfo: date?.slice(0, 4),
    imdbRating: r.vote_average ? r.vote_average.toFixed(1) : undefined,
    ratingSource: 'TMDB',
  };
}

const today = () => new Date().toISOString().slice(0, 10);
const plusDays = (d: number) => new Date(Date.now() + d * 864e5).toISOString().slice(0, 10);

async function catalog(type: 'movie' | 'series', id: string, extra: Record<string, string>) {
  const t = type === 'movie' ? 'movie' : 'tv';
  const page = Math.floor(Number(extra.skip ?? 0) / 20) + 1;
  const with_genres = await genreId(t, extra.genre);
  let data: Raw;
  switch (id) {
    case 'trending': data = await tmdb(`/trending/${t}/week`, { page }); break;
    case 'popular': data = await tmdb(`/discover/${t}`, { sort_by: 'popularity.desc', with_genres, page }); break;
    case 'top_rated': data = await tmdb(`/discover/${t}`, { sort_by: 'vote_average.desc', 'vote_count.gte': 300, with_genres, page }); break;
    case 'african':
      data = await tmdb(`/discover/${t}`, {
        with_origin_country: extra.country ?? AFRICAN_COUNTRIES.join('|'), sort_by: 'popularity.desc', with_genres, page,
      });
      break;
    case 'platform': {
      const provider = PLATFORMS[extra.provider ?? 'Netflix'] ?? PLATFORMS.Netflix;
      data = await tmdb(`/discover/${t}`, {
        with_watch_providers: provider, watch_region: (extra.region ?? config.tmdbRegion).toUpperCase(),
        with_watch_monetization_types: 'flatrate|free|ads', sort_by: 'popularity.desc', with_genres, page,
      });
      break;
    }
    case 'upcoming':
      data = t === 'movie'
        ? await tmdb('/discover/movie', { 'primary_release_date.gte': today(), 'primary_release_date.lte': plusDays(90), sort_by: 'popularity.desc', page })
        : await tmdb('/tv/on_the_air', { page });
      break;
    case 'search': data = await tmdb(`/search/${t}`, { query: extra.search, page }); break;
    default: return { metas: [] };
  }
  return { metas: (data.results as Raw[]).map((r) => preview(r, type)), cacheMaxAge: 3600 };
}

async function resolveTmdbId(type: 'movie' | 'tv', id: string): Promise<number | null> {
  if (id.startsWith('tmdb:')) return Number(id.slice(5));
  if (id.startsWith('tt')) {
    const found = await tmdb(`/find/${id}`, { external_source: 'imdb_id' });
    const list = type === 'movie' ? found.movie_results : found.tv_results;
    return list?.[0]?.id ?? null;
  }
  return null;
}

async function meta(type: 'movie' | 'series', rawId: string): Promise<Meta | null> {
  const t = type === 'movie' ? 'movie' : 'tv';
  const tmdbId = await resolveTmdbId(t, rawId.split(':').slice(0, rawId.startsWith('tmdb:') ? 2 : 1).join(':'));
  if (!tmdbId) return null;
  const d = await tmdb(`/${t}/${tmdbId}`, {
    append_to_response: 'external_ids,videos,credits,watch/providers,images',
    include_image_language: 'en,null',
  });
  const imdb: string | undefined = d.external_ids?.imdb_id || undefined;
  const id = imdb ?? `tmdb:${tmdbId}`;
  const region = d['watch/providers']?.results?.[config.tmdbRegion] ?? d['watch/providers']?.results?.US;
  const providers = [...(region?.flatrate ?? []), ...(region?.free ?? []), ...(region?.ads ?? [])]
    .map((p: Raw) => ({ name: p.provider_name, logo: p.logo_path ? `${IMG}/w92${p.logo_path}` : undefined }));
  const logos = (d.images?.logos ?? []) as { iso_639_1?: string | null; file_path: string }[];
  const logo = (logos.find((l) => l.iso_639_1 === 'en') ?? logos.find((l) => !l.iso_639_1) ?? logos[0])?.file_path;

  const base: Meta = {
    ...preview(d, type),
    id,
    logo: logo ? `${IMG}/w500${logo}` : undefined,
    genres: d.genres?.map((g: Raw) => g.name),
    released: d.release_date ?? d.first_air_date,
    runtime: d.runtime ? `${d.runtime} min` : d.episode_run_time?.[0] ? `${d.episode_run_time[0]} min` : undefined,
    cast: d.credits?.cast?.slice(0, 12).map((c: Raw) => c.name),
    castFull: d.credits?.cast?.slice(0, 20).map((c: Raw) => ({
      id: `tmdbperson:${c.id}`, name: c.name, character: c.character || undefined,
      photo: c.profile_path ? `${IMG}/w185${c.profile_path}` : undefined,
    })),
    director: d.credits?.crew?.filter((c: Raw) => c.job === 'Director').map((c: Raw) => c.name),
    trailers: d.videos?.results?.filter((v: Raw) => v.site === 'YouTube' && v.type === 'Trailer').slice(0, 3).map((v: Raw) => ({ source: v.key, type: 'Trailer' as const })),
    providers,
  };

  if (type === 'series') {
    base.nextAirDate = d.next_episode_to_air?.air_date;
    const seasons = (d.seasons as Raw[]).filter((s) => s.season_number > 0).map((s) => s.season_number);
    const details = await Promise.all(seasons.map((n) => tmdb(`/tv/${tmdbId}/season/${n}`).catch(() => null)));
    base.videos = details.flatMap((s) => (s?.episodes ?? []).map((e: Raw): Video => ({
      id: `${id}:${e.season_number}:${e.episode_number}`,
      title: e.name,
      season: e.season_number,
      episode: e.episode_number,
      released: e.air_date ? new Date(e.air_date).toISOString() : undefined,
      thumbnail: e.still_path ? `${IMG}/w300${e.still_path}` : undefined,
      overview: e.overview,
    })));
  }
  return base;
}

// ---------- People (actors, actresses, directors) ----------

function personPreview(p: Raw): MetaPreview {
  const known = (p.known_for as Raw[] | undefined)?.map((k) => k.title ?? k.name).filter(Boolean).slice(0, 3).join(', ');
  return {
    id: `tmdbperson:${p.id}`,
    type: 'person',
    name: p.name,
    poster: p.profile_path ? `${IMG}/w342${p.profile_path}` : undefined,
    releaseInfo: p.known_for_department,
    description: known ? `Known for ${known}` : undefined,
  };
}

async function peopleCatalog(id: string, extra: Record<string, string>) {
  const page = Math.floor(Number(extra.skip ?? 0) / 20) + 1;
  const data = id === 'search_people'
    ? await tmdb('/search/person', { query: extra.search, page })
    : await tmdb('/person/popular', { page });
  return { metas: (data.results as Raw[]).filter((p) => !p.adult).map(personPreview), cacheMaxAge: 86400 };
}

/** Genres that are not really "their work": talk shows, news, award shows. */
const NOT_WORK = new Set([10767, 10763]);

async function personMeta(id: string): Promise<Meta | null> {
  const pid = Number(id.replace(/^tmdbperson:/, ''));
  if (!pid) return null;
  const d = await tmdb(`/person/${pid}`, { append_to_response: 'combined_credits' });
  const credits = new Map<string, Credit>();
  const add = (c: Raw, role: { character?: string; job?: string }) => {
    if (c.media_type !== 'movie' && c.media_type !== 'tv') return;
    if ((c.genre_ids as number[] | undefined)?.some((g) => NOT_WORK.has(g))) return;
    if (/^(self|himself|herself|narrator \(voice\))$/i.test(role.character ?? '')) return;
    const type = c.media_type === 'movie' ? 'movie' : 'series';
    const key = `${type}:${c.id}`;
    const prev = credits.get(key);
    if (prev) { if (role.job && !prev.job) prev.job = role.job; return; }
    credits.set(key, { ...preview(c, type), ...role, popularity: c.popularity });
  };
  for (const c of d.combined_credits?.cast ?? []) add(c, { character: c.character || undefined });
  for (const c of d.combined_credits?.crew ?? []) if (['Director', 'Creator', 'Writer'].includes(c.job)) add(c, { job: c.job });
  const list = [...credits.values()].sort((a, b) => (b.popularity ?? 0) - (a.popularity ?? 0));
  return {
    id: `tmdbperson:${pid}`,
    type: 'person',
    name: d.name,
    poster: d.profile_path ? `${IMG}/h632${d.profile_path}` : undefined,
    background: list.find((c) => c.background)?.background,
    description: d.biography || undefined,
    knownFor: d.known_for_department,
    birthday: d.birthday ?? undefined,
    deathday: d.deathday ?? undefined,
    placeOfBirth: d.place_of_birth ?? undefined,
    credits: list,
  };
}

const AFRICA_PAGE = 40;

/**
 * African rows: Trakt/TMDB titles first (they come with descriptions and artwork), then the
 * much deeper Wikidata list, so rows keep going instead of stopping after a dozen titles.
 */
async function africanCatalog(type: 'movie' | 'series', id: string, extra: Record<string, string>) {
  const skip = Math.max(0, Number(extra.skip ?? 0) || 0);
  const row = AFRICA_ROWS[id];
  const countries = row ? row.countries : extra.country ? [extra.country.toUpperCase()] : [];
  const genre = row ? undefined : extra.genre;
  // A genre filter needs genre data, which only Trakt/TMDB have
  const fromWikidata = genre ? Promise.resolve([]) : africanTitles(type, countries, row?.era).catch((e) => {
    console.error('[discover] Wikidata African titles failed:', (e as Error).message);
    return [] as MetaPreview[];
  });
  const fromPrimary = row?.era ? Promise.resolve([]) : primaryAfrican(type, countries.length ? countries : AFRICAN_COUNTRIES, genre).catch(() => [] as MetaPreview[]);
  const all = mergeById(await fromPrimary, await fromWikidata);
  return { metas: await postersFirst(all.slice(skip, skip + AFRICA_PAGE)), cacheMaxAge: 6 * 3600 };
}

async function primaryAfrican(type: 'movie' | 'series', countries: string[], genre?: string): Promise<MetaPreview[]> {
  if (discoverSource === 'trakt') return traktAfrican(type, countries, genre);
  if (!config.tmdbKey) return [];
  const t = type === 'movie' ? 'movie' : 'tv';
  const with_genres = await genreId(t, genre);
  const pages = await Promise.all([1, 2, 3, 4, 5].map((page) => tmdb(`/discover/${t}`, {
    with_origin_country: countries.join('|'), sort_by: 'popularity.desc', with_genres, page,
  }).catch(() => ({ results: [] }))));
  return pages.flatMap((d) => (d.results as Raw[]).map((r) => preview(r, type)));
}

export const discoverAddon = new AddonBuilder(discoverManifest)
  .catalog(async ({ type, id, extra }) => {
    if ((type === 'movie' || type === 'series') && (id === 'african' || AFRICA_ROWS[id])) return africanCatalog(type, id, extra);
    if (discoverSource === 'trakt') {
      if (type === 'person') return traktPeopleCatalog(id, extra);
      return traktCatalog(type as 'movie' | 'series', id, extra, AFRICAN_COUNTRIES);
    }
    if (!config.tmdbKey) return { metas: [] };
    if (type === 'person') return peopleCatalog(id, extra);
    return catalog(type as 'movie' | 'series', id, extra);
  })
  .meta(async ({ type, id }) => {
    if (discoverSource === 'trakt') {
      if (type === 'person') return { meta: await traktPersonMeta(id), cacheMaxAge: 86400 };
      return { meta: await traktMeta(type as 'movie' | 'series', id), cacheMaxAge: 3600 };
    }
    if (!config.tmdbKey) return { meta: null };
    if (type === 'person') return { meta: await personMeta(id), cacheMaxAge: 86400 };
    return { meta: await meta(type as 'movie' | 'series', id), cacheMaxAge: 3600 };
  })
  .build();
