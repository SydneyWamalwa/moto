import { AddonBuilder, type Meta, type MetaPreview, type Manifest, type Video } from '@moto/addon-sdk';
import { config } from '../config.js';
import { TTLCache, fetchJson } from '../util/cache.js';

/**
 * Moto Discover — metadata and "where to watch" catalogs from TMDB.
 * Covers global platforms and African ones (Showmax and friends), plus African cinema.
 */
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

export const AFRICAN_COUNTRIES = ['NG', 'ZA', 'KE', 'GH', 'EG', 'TZ', 'UG', 'MA', 'SN', 'CM', 'ET', 'RW', 'CI', 'ZW', 'DZ', 'TN'];
const REGIONS = ['KE', 'NG', 'ZA', 'GH', 'EG', 'TZ', 'UG', 'MA', 'RW', 'US', 'GB', 'CA', 'FR', 'DE', 'IN'];

const GENRES = ['Action', 'Adventure', 'Animation', 'Comedy', 'Crime', 'Documentary', 'Drama', 'Family', 'Fantasy', 'History', 'Horror', 'Music', 'Mystery', 'Romance', 'Science Fiction', 'Thriller', 'War', 'Western'];

const types = ['movie', 'series'] as const;
const catalogs: Manifest['catalogs'] = types.flatMap((type) => [
  { type, id: 'trending', name: 'Trending this week' },
  { type, id: 'popular', name: 'Popular', extra: [{ name: 'genre', options: GENRES }, { name: 'skip' }] },
  { type, id: 'top_rated', name: 'Top rated', extra: [{ name: 'genre', options: GENRES }, { name: 'skip' }] },
  { type, id: 'african', name: 'Made in Africa', group: 'Africa', extra: [{ name: 'country', options: AFRICAN_COUNTRIES }, { name: 'genre', options: GENRES }, { name: 'skip' }] },
  {
    type, id: 'platform', name: 'On streaming platforms', group: 'Platforms',
    extra: [{ name: 'provider', isRequired: true, options: Object.keys(PLATFORMS) }, { name: 'region', options: REGIONS }, { name: 'genre', options: GENRES }, { name: 'skip' }],
  },
  { type, id: 'upcoming', name: type === 'movie' ? 'Coming soon' : 'Airing this week' },
  { type, id: 'search', name: 'Search', extra: [{ name: 'search', isRequired: true }] },
]);

export const discoverManifest: Manifest = {
  id: 'app.moto.discover',
  version: '1.0.0',
  name: 'Moto Discover',
  description: 'Trending titles, African cinema and catalogs for Netflix, Showmax, Prime Video, Disney+ and more — by region. Metadata by TMDB.',
  types: ['movie', 'series'],
  resources: ['catalog', { name: 'meta', types: ['movie', 'series'], idPrefixes: ['tmdb:', 'tt'] }],
  idPrefixes: ['tmdb:', 'tt'],
  catalogs,
  official: true,
};

type Raw = Record<string, any>;

async function tmdb<T = Raw>(path: string, params: Record<string, string | number | undefined> = {}): Promise<T> {
  if (!config.tmdbKey) throw new Error('TMDB_API_KEY is not set on the Moto server');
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
  const logo = d.images?.logos?.[0]?.file_path;

  const base: Meta = {
    ...preview(d, type),
    id,
    logo: logo ? `${IMG}/w500${logo}` : undefined,
    genres: d.genres?.map((g: Raw) => g.name),
    released: d.release_date ?? d.first_air_date,
    runtime: d.runtime ? `${d.runtime} min` : d.episode_run_time?.[0] ? `${d.episode_run_time[0]} min` : undefined,
    cast: d.credits?.cast?.slice(0, 12).map((c: Raw) => c.name),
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

export const discoverAddon = new AddonBuilder(discoverManifest)
  .catalog(async ({ type, id, extra }) => {
    if (!config.tmdbKey) return { metas: [] };
    return catalog(type as 'movie' | 'series', id, extra);
  })
  .meta(async ({ type, id }) => ({ meta: config.tmdbKey ? await meta(type as 'movie' | 'series', id) : null, cacheMaxAge: 3600 }))
  .build();
