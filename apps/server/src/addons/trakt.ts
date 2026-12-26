import type { Meta, MetaPreview, Video, Credit, CastMember } from '@moto/addon-sdk';
import { config } from '../config.js';
import { TTLCache, fetchJson } from '../util/cache.js';

/**
 * Trakt provider for Ember Discover. Needs only a Trakt "Client ID", which is free and instant:
 * create an app at https://trakt.tv/oauth/applications/new (redirect URI: urn:ietf:wg:oauth:2.0:oob).
 * Public endpoints only, so no user login or OAuth is involved.
 */
const cache = new TTLCache<unknown>(3 * 60 * 60_000, 3000);
const PAGE = 20;

/** Trakt network names for "Series on …" rows. Several names mean "any of". */
export const TRAKT_NETWORKS: Record<string, string> = {
  Netflix: 'Netflix',
  'Prime Video': 'Prime Video,Amazon,Amazon Prime Video',
  'Disney+': 'Disney+',
  Showmax: 'Showmax',
  'Apple TV+': 'Apple TV+,Apple TV',
  Max: 'Max,HBO Max,HBO',
  'Paramount+': 'Paramount+',
  Hulu: 'Hulu',
  Crunchyroll: 'Crunchyroll',
};

type Raw = Record<string, any>;
type Kind = 'movie' | 'show';
const kindOf = (type: string): Kind => (type === 'movie' ? 'movie' : 'show');
const typeOf = (k: Kind) => (k === 'movie' ? 'movie' : 'series') as 'movie' | 'series';

export async function trakt<T = Raw>(path: string, params: Record<string, string | number | undefined> = {}): Promise<T> {
  if (!config.traktClientId) throw new Error('TRAKT_CLIENT_ID is not set on the Ember server');
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== '') qs.set(k, String(v));
  const url = `${config.traktApiUrl}${path}${qs.size ? `?${qs}` : ''}`;
  return cache.get(url, () => fetchJson(url, {
    headers: {
      'Content-Type': 'application/json',
      'trakt-api-version': '2',
      'trakt-api-key': config.traktClientId,
      'User-Agent': 'Ember/0.1 (+https://github.com/SydneyWamalwa/moto)',
    },
  })) as Promise<T>;
}

/** Trakt returns image URLs without a scheme, e.g. "media.trakt.tv/images/…". */
const img = (list?: string[]) => (list?.[0] ? (/^https?:/.test(list[0]) ? list[0] : `https://${list[0]}`) : undefined);
/** Artwork fallback by IMDb id (the open Metahub image service also used by Cinemeta). */
const metahub = (kind: 'poster' | 'background' | 'logo', imdb?: string) => (imdb ? `https://images.metahub.space/${kind}/${kind === 'poster' ? 'small' : 'medium'}/${imdb}/img` : undefined);

const titleId = (k: Kind, r: Raw) => r.ids?.imdb || `trakt:${k}:${r.ids?.trakt}`;
const genreSlug = (g?: string) => g?.toLowerCase().replace(/ /g, '-');
const youtubeId = (url?: string) => url?.match(/(?:v=|youtu\.be\/|embed\/)([\w-]{11})/)?.[1];
const cap = (g: string) => g.split('-').map((w) => w[0].toUpperCase() + w.slice(1)).join(' ');

export function traktPreview(r: Raw, k: Kind): MetaPreview {
  const imdb = r.ids?.imdb as string | undefined;
  return {
    id: titleId(k, r),
    type: typeOf(k),
    name: r.title,
    poster: img(r.images?.poster) ?? metahub('poster', imdb),
    background: img(r.images?.fanart) ?? metahub('background', imdb),
    // Metahub's logos are the English ones; Trakt returns whichever language it has first
    logo: metahub('logo', imdb) ?? img(r.images?.logo),
    description: r.overview ?? undefined,
    releaseInfo: r.year ? String(r.year) : undefined,
    imdbRating: r.rating ? Number(r.rating).toFixed(1) : undefined,
    ratingSource: 'Trakt',
  };
}

const unwrap = (rows: Raw[], k: Kind) => rows.map((x) => (x[k] ? x[k] : x)).filter((x) => x?.ids);
const dedupe = (rows: Raw[]) => { const seen = new Set(); return rows.filter((r) => !seen.has(r.ids.trakt) && seen.add(r.ids.trakt)); };
const today = () => new Date().toISOString().slice(0, 10);

export async function traktCatalog(type: 'movie' | 'series', id: string, extra: Record<string, string>, africanCountries: string[]) {
  const k = kindOf(type);
  const page = Math.floor(Number(extra.skip ?? 0) / PAGE) + 1;
  const common = { extended: 'full,images', page, limit: PAGE, genres: genreSlug(extra.genre) };
  let rows: Raw[];
  switch (id) {
    case 'trending': rows = unwrap(await trakt(`/${k}s/trending`, common), k); break;
    case 'popular': rows = await trakt(`/${k}s/popular`, common); break;
    case 'top_rated':
      // Highly rated *and* widely seen, so the list isn't full of obscure 10/10s.
      rows = await trakt(`/${k}s/popular`, { ...common, ratings: '75-100', votes: '5000-100000000' });
      break;
    case 'african':
      rows = await trakt(`/${k}s/popular`, { ...common, countries: (extra.country ?? africanCountries.join(',')).toLowerCase() });
      break;
    case 'platform': {
      if (k !== 'show') return { metas: [] };
      const networks = TRAKT_NETWORKS[extra.provider ?? 'Netflix'] ?? 'Netflix';
      rows = await trakt('/shows/popular', { ...common, networks });
      break;
    }
    case 'upcoming': {
      if (page > 1) return { metas: [] };
      // Public "all users" calendars: movies released in the next month, episodes airing this week.
      const cal = await trakt<Raw[]>(`/calendars/all/${k === 'movie' ? 'movies' : 'shows'}/${today()}/${k === 'movie' ? 31 : 7}`, { extended: 'full,images' });
      rows = dedupe(unwrap(cal, k)).sort((a, b) => (b.votes ?? 0) - (a.votes ?? 0)).slice(0, 40);
      break;
    }
    case 'search':
      rows = unwrap(await trakt(`/search/${k}`, { query: extra.search, extended: 'full,images', page, limit: PAGE }), k);
      break;
    default: return { metas: [] };
  }
  return { metas: dedupe(rows).map((r) => traktPreview(r, k)), cacheMaxAge: 3600 };
}

/**
 * African titles Trakt knows about. Its "popular" list alone returns only a handful once a
 * country filter is on, so several lists are merged: trending, popular, most watched, most played,
 * most favourited and anticipated. Each list may fail on its own without losing the others.
 */
export async function traktAfrican(type: 'movie' | 'series', countries: string[], genre?: string): Promise<MetaPreview[]> {
  const k = kindOf(type);
  const params = { extended: 'full,images', limit: 100, countries: countries.join(',').toLowerCase(), genres: genreSlug(genre) };
  const paths = ['trending', 'popular', 'watched/all', 'played/all', 'favorited/all', 'watched/yearly', 'anticipated'];
  const lists = await Promise.all(paths.map((p) => trakt<Raw[]>(`/${k}s/${p}`, params).then((rows) => unwrap(rows, k)).catch(() => [] as Raw[])));
  return dedupe(lists.flat()).map((r) => traktPreview(r, k));
}

/** Accepts tt…, trakt:movie:123, trakt:show:123 (and episode ids like tt…:1:2). */
async function resolve(type: 'movie' | 'series', rawId: string): Promise<{ k: Kind; tid: string } | null> {
  const k = kindOf(type);
  if (rawId.startsWith('trakt:')) {
    const [, kind, tid] = rawId.split(':');
    return { k: kind === 'movie' ? 'movie' : 'show', tid };
  }
  const imdb = rawId.split(':')[0];
  if (!/^tt\d+$/.test(imdb)) return null;
  const found = await trakt<Raw[]>(`/search/imdb/${imdb}`, { type: k });
  const hit = found.find((f) => f[k]) ?? found[0];
  const obj = hit?.movie ?? hit?.show;
  return obj ? { k: hit.movie ? 'movie' : 'show', tid: String(obj.ids.trakt) } : null;
}

function castFrom(people: Raw | null): { castFull: CastMember[]; director: string[] } {
  const castFull = (people?.cast ?? []).slice(0, 20).map((c: Raw) => ({
    id: `traktperson:${c.person.ids.slug ?? c.person.ids.trakt}`,
    name: c.person.name,
    character: c.characters?.[0] ?? c.character ?? undefined,
    photo: img(c.person.images?.headshot),
  }));
  const directing = [...(people?.crew?.directing ?? []), ...(people?.crew?.['created by'] ?? [])];
  const director = [...new Set(directing.filter((c: Raw) => (c.jobs ?? [c.job]).some((j: string) => /director|creator/i.test(j))).map((c: Raw) => c.person.name as string))].slice(0, 4);
  return { castFull, director };
}

export async function traktMeta(type: 'movie' | 'series', rawId: string): Promise<Meta | null> {
  const r = await resolve(type, rawId);
  if (!r) return null;
  const { k, tid } = r;
  const [d, people] = await Promise.all([
    trakt(`/${k}s/${tid}`, { extended: 'full,images' }),
    trakt(`/${k}s/${tid}/people`, { extended: 'images' }).catch(() => null),
  ]);
  const { castFull, director } = castFrom(people);
  const trailer = youtubeId(d.trailer);
  const base: Meta = {
    ...traktPreview(d, k),
    genres: (d.genres as string[] | undefined)?.map(cap),
    released: d.released ?? d.first_air_date ?? d.first_aired ?? undefined,
    runtime: d.runtime ? `${d.runtime} min` : undefined,
    cast: castFull.slice(0, 12).map((c) => c.name),
    castFull,
    director,
    trailers: trailer ? [{ source: trailer, type: 'Trailer' }] : undefined,
    providers: d.network ? [{ name: d.network }] : undefined,
  };
  if (k === 'show') {
    const [seasons, next] = await Promise.all([
      trakt<Raw[]>(`/shows/${tid}/seasons`, { extended: 'full,episodes' }).catch(() => []),
      trakt<Raw>(`/shows/${tid}/next_episode`, { extended: 'full' }).catch(() => null),
    ]);
    base.nextAirDate = next?.first_aired ?? undefined;
    base.videos = seasons.filter((s) => s.number > 0).flatMap((s) => (s.episodes ?? []).map((e: Raw): Video => ({
      id: `${base.id}:${e.season}:${e.number}`,
      title: e.title ?? `Episode ${e.number}`,
      season: e.season,
      episode: e.number,
      released: e.first_aired ?? undefined,
      overview: e.overview ?? undefined,
      thumbnail: img(e.images?.screenshot),
    })));
  }
  return base;
}

// ---------- People ----------

function personPreview(p: Raw, knownFor?: string): MetaPreview {
  return {
    id: `traktperson:${p.ids.slug ?? p.ids.trakt}`,
    type: 'person',
    name: p.name,
    poster: img(p.images?.headshot),
    releaseInfo: p.known_for_department ? cap(p.known_for_department) : undefined,
    description: knownFor ? `Known for ${knownFor}` : undefined,
  };
}

/** Trakt has no "popular people" list, so use the leading cast of what's trending right now. */
async function trendingPeople(): Promise<MetaPreview[]> {
  const [movies, shows] = await Promise.all([
    trakt<Raw[]>('/movies/trending', { limit: 12 }), trakt<Raw[]>('/shows/trending', { limit: 12 }),
  ]);
  const titles = [...unwrap(movies, 'movie').map((t) => ['movie', t] as const), ...unwrap(shows, 'show').map((t) => ['show', t] as const)];
  const casts = await Promise.all(titles.map(([k, t]) => trakt<Raw>(`/${k}s/${t.ids.trakt}/people`, { extended: 'images' }).then((p) => ({ t, p })).catch(() => null)));
  const people = new Map<string, MetaPreview & { score: number; known: string[] }>();
  casts.forEach((c, i) => {
    for (const [j, m] of (c?.p.cast ?? []).slice(0, 5).entries()) {
      const key = String(m.person.ids.trakt);
      const cur = people.get(key) ?? { ...personPreview(m.person), score: 0, known: [] };
      cur.score += 100 - i * 3 - j * 10;
      if (cur.known.length < 3) cur.known.push(c!.t.title);
      people.set(key, cur);
    }
  });
  return [...people.values()].sort((a, b) => b.score - a.score)
    .map(({ score: _s, known, ...p }) => ({ ...p, releaseInfo: p.releaseInfo ?? 'Acting', description: `Known for ${known.join(', ')}` }));
}

export async function traktPeopleCatalog(id: string, extra: Record<string, string>) {
  const skip = Number(extra.skip ?? 0);
  if (id === 'search_people') {
    const page = Math.floor(skip / PAGE) + 1;
    const rows = await trakt<Raw[]>('/search/person', { query: extra.search, extended: 'full,images', page, limit: PAGE });
    return { metas: rows.map((r) => personPreview(r.person)), cacheMaxAge: 86400 };
  }
  const all = await trendingPeople();
  return { metas: all.slice(skip, skip + PAGE * 2), cacheMaxAge: 6 * 3600 };
}

export async function traktPersonMeta(id: string): Promise<Meta | null> {
  const pid = id.replace(/^traktperson:/, '');
  if (!pid) return null;
  const [d, movies, shows] = await Promise.all([
    trakt(`/people/${pid}`, { extended: 'full,images' }),
    trakt<Raw>(`/people/${pid}/movies`, { extended: 'full,images' }).catch((): Raw => ({})),
    trakt<Raw>(`/people/${pid}/shows`, { extended: 'full,images' }).catch((): Raw => ({})),
  ]);
  const credits = new Map<string, Credit>();
  const add = (k: Kind, c: Raw, role: { character?: string; job?: string }) => {
    const t = c[k];
    if (!t?.ids) return;
    if (/^(self|himself|herself)$/i.test(role.character ?? '')) return;
    if ((t.genres as string[] | undefined)?.some((g) => ['reality', 'talk-show', 'news', 'game-show'].includes(g))) return;
    const key = `${k}:${t.ids.trakt}`;
    const prev = credits.get(key);
    if (prev) { if (role.job && !prev.job) prev.job = role.job; return; }
    // Trakt has no per-title popularity, so rank by votes (a good proxy for how widely seen it is).
    credits.set(key, { ...traktPreview(t, k), ...role, popularity: t.votes ?? 0 });
  };
  for (const [k, list] of [['movie', movies], ['show', shows]] as const) {
    for (const c of list.cast ?? []) add(k, c, { character: c.characters?.[0] ?? c.character ?? undefined });
    for (const dept of ['directing', 'writing', 'created by'] as const) {
      for (const c of list.crew?.[dept] ?? []) add(k, c, { job: cap(String((c.jobs ?? [c.job])[0] ?? dept)) });
    }
  }
  const list = [...credits.values()].sort((a, b) => (b.popularity ?? 0) - (a.popularity ?? 0));
  return {
    id: `traktperson:${pid}`,
    type: 'person',
    name: d.name,
    poster: img(d.images?.headshot),
    background: list.find((c) => c.background)?.background,
    description: d.biography || undefined,
    knownFor: d.known_for_department ? cap(d.known_for_department) : undefined,
    birthday: d.birthday ?? undefined,
    deathday: d.death ?? undefined,
    placeOfBirth: d.birthplace ?? undefined,
    credits: list,
  };
}
