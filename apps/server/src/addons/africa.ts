import type { MetaPreview } from '@moto/addon-sdk';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { config } from '../config.js';
import { fetchJson } from '../util/cache.js';

/**
 * African films and series from Wikidata: country of origin + IMDb id, ranked by how many
 * Wikipedias cover the title. Trakt and TMDB only know a few hundred popular African titles;
 * Wikidata knows thousands (Nollywood, South African, Egyptian, East African cinema…), and the
 * IMDb id lets Cinemeta/Trakt fill in the details and Torrentio find streams.
 */

/** ISO country → Wikidata item. */
export const AFRICA_QID: Record<string, string> = {
  NG: 'Q1033', ZA: 'Q258', KE: 'Q114', GH: 'Q117', EG: 'Q79', TZ: 'Q924', UG: 'Q1036', MA: 'Q1028',
  SN: 'Q1041', CM: 'Q1009', ET: 'Q115', RW: 'Q1037', CI: 'Q1008', ZW: 'Q954', DZ: 'Q262', TN: 'Q948',
  ZM: 'Q953', BF: 'Q965', ML: 'Q912', CD: 'Q974', AO: 'Q916', MZ: 'Q1029', BW: 'Q963', NA: 'Q1030',
  SD: 'Q1049', LY: 'Q1016', BJ: 'Q962', TG: 'Q945', NE: 'Q1032', GN: 'Q1006', MG: 'Q1019', MW: 'Q1020',
  SO: 'Q1045', CG: 'Q971',
};
const ALL = Object.keys(AFRICA_QID);

export interface AfricaRow {
  name: string;
  /** ISO codes; empty = the whole continent. */
  countries: string[];
  types: ('movie' | 'series')[];
  /** recent = released in the last 3 years, newest first; classic = before 2000. */
  era?: 'recent' | 'classic';
}

/** Extra African rows, beyond the general "Made in Africa" one. */
export const AFRICA_ROWS: Record<string, AfricaRow> = {
  africa_new: { name: 'New African releases', countries: [], types: ['movie'], era: 'recent' },
  nollywood: { name: 'Nollywood', countries: ['NG'], types: ['movie', 'series'] },
  south_africa: { name: 'South African', countries: ['ZA'], types: ['movie', 'series'] },
  east_africa: { name: 'East African', countries: ['KE', 'TZ', 'UG', 'RW', 'ET', 'SO'], types: ['movie'] },
  west_africa: { name: 'Ghanaian & West African', countries: ['GH', 'SN', 'CI', 'BF', 'ML', 'CM', 'BJ', 'TG', 'NE', 'GN'], types: ['movie'] },
  north_africa: { name: 'Egyptian & North African', countries: ['EG', 'MA', 'DZ', 'TN', 'LY', 'SD'], types: ['movie', 'series'] },
  africa_classics: { name: 'African classics', countries: [], types: ['movie'], era: 'classic' },
};

const CLASSES = {
  movie: ['Q11424', 'Q24869', 'Q202866', 'Q93204'], // film, feature, animated, documentary
  series: ['Q5398426', 'Q1259759', 'Q526877'], // television series, miniseries, web series
};

interface Item { imdb: string; name: string; year?: number; links: number; countries: string[] }

const QID_ISO = Object.fromEntries(Object.entries(AFRICA_QID).map(([iso, q]) => [q, iso]));
const ENDPOINT = 'https://query.wikidata.org/sparql';
const FRESH_MS = 24 * 60 * 60_000;

/**
 * One query per type for the whole continent (rows filter it in memory): Wikidata rate-limits
 * bursts, and Home asks for a dozen African rows at once. Each title keeps its countries.
 */
function query(type: 'movie' | 'series') {
  const qids = ALL.map((c) => `wd:${AFRICA_QID[c]}`);
  // Leaves out titles also credited to a non-African country (Hollywood shoots on location).
  return `SELECT ?imdb (SAMPLE(?en) AS ?enl) (SAMPLE(?alt) AS ?altl) (MAX(YEAR(?date)) AS ?year) (MAX(?sl) AS ?links)
  (GROUP_CONCAT(DISTINCT STRAFTER(STR(?country), "entity/")) AS ?cs) WHERE {
  VALUES ?country { ${qids.join(' ')} }
  VALUES ?cls { ${CLASSES[type].map((c) => `wd:${c}`).join(' ')} }
  ?f wdt:P31 ?cls; wdt:P495 ?country; wdt:P345 ?imdb; wikibase:sitelinks ?sl.
  FILTER NOT EXISTS { ?f wdt:P495 ?other. FILTER(?other NOT IN (${qids.join(', ')})) }
  OPTIONAL { ?f wdt:P577 ?date }
  OPTIONAL { ?f rdfs:label ?en FILTER(LANG(?en) = "en") }
  OPTIONAL { ?f rdfs:label ?alt FILTER(LANG(?alt) IN ("mul", "fr")) }
} GROUP BY ?imdb`;
}

async function fetchAll(type: 'movie' | 'series'): Promise<Item[]> {
  const url = `${ENDPOINT}?query=${encodeURIComponent(query(type))}`;
  const init = { headers: { Accept: 'application/sparql-results+json', 'User-Agent': 'Ember/0.1 (+https://github.com/SydneyWamalwa/moto)' } };
  type Res = { results: { bindings: Record<string, { value: string }>[] } };
  let res: Res;
  try {
    res = await fetchJson<Res>(url, init, 70_000);
  } catch (e) {
    if (!/^429 /.test((e as Error).message)) throw e;
    await new Promise((r) => setTimeout(r, 5000));
    res = await fetchJson<Res>(url, init, 70_000);
  }
  return res.results.bindings.flatMap((b) => {
    const imdb = b.imdb?.value;
    const name = b.enl?.value ?? b.altl?.value;
    if (!imdb || !/^tt\d+$/.test(imdb) || !name) return [];
    const year = b.year?.value ? Number(b.year.value) : undefined;
    const countries = (b.cs?.value ?? '').split(' ').map((q) => QID_ISO[q]).filter(Boolean);
    return [{ imdb, name, year: Number.isFinite(year) ? year : undefined, links: Number(b.links?.value ?? 0), countries }];
  });
}

const lists = new Map<string, { at: number; items: Item[] }>();
const loading = new Map<string, Promise<Item[]>>();
const file = (type: string) => join(config.cacheDir, `africa-${type}.json`);

/** The continent-wide list, from memory, then disk (survives restarts), then Wikidata. Stale beats empty. */
async function items(type: 'movie' | 'series'): Promise<Item[]> {
  let hit = lists.get(type);
  if (!hit) {
    try {
      hit = JSON.parse(await readFile(file(type), 'utf8')) as { at: number; items: Item[] };
      if (hit.items?.length) lists.set(type, hit); else hit = undefined;
    } catch { /* first run */ }
  }
  if (hit && Date.now() - hit.at < FRESH_MS) return hit.items;
  if (!loading.has(type)) {
    // One at a time: the two queries together would trip Wikidata's burst limit
    const before = [...loading.values()];
    const run = (async () => {
      await Promise.allSettled(before);
      const fresh = await fetchAll(type);
      const entry = { at: Date.now(), items: fresh };
      lists.set(type, entry);
      await mkdir(config.cacheDir, { recursive: true }).then(() => writeFile(file(type), JSON.stringify(entry))).catch(() => {});
      return fresh;
    })().finally(() => loading.delete(type));
    loading.set(type, run);
  }
  if (hit) {
    loading.get(type)!.catch((e) => console.error('[africa] refresh failed:', (e as Error).message));
    return hit.items;
  }
  return loading.get(type)!;
}

const preview = (type: 'movie' | 'series', i: Item): MetaPreview => ({
  id: i.imdb,
  type,
  name: i.name,
  poster: `https://images.metahub.space/poster/small/${i.imdb}/img`,
  background: `https://images.metahub.space/background/medium/${i.imdb}/img`,
  logo: `https://images.metahub.space/logo/medium/${i.imdb}/img`,
  releaseInfo: i.year ? String(i.year) : undefined,
});

/** Every African title of this type for these countries, best known first, optionally by era. */
export async function africanTitles(type: 'movie' | 'series', countries: string[], era?: AfricaRow['era']): Promise<MetaPreview[]> {
  const want = new Set(countries);
  let list = await items(type);
  if (want.size) list = list.filter((i) => i.countries.some((c) => want.has(c)));
  const now = new Date().getFullYear();
  if (era === 'recent') {
    list = list.filter((i) => i.year && i.year >= now - 3 && i.year <= now)
      // Best known first, with a nudge for the newest: an obscure listing from this year shouldn't lead
      .sort((a, b) => (b.links + (b.year! - now + 3) * 1.5) - (a.links + (a.year! - now + 3) * 1.5));
  } else if (era === 'classic') {
    list = list.filter((i) => i.year && i.year < 2000).sort((a, b) => b.links - a.links);
  } else {
    // Recent, well-known titles first: someone opening "Nollywood" wants The Wedding Party before 1970s archive films
    list = [...list].sort((a, b) => score(b, now) - score(a, now));
  }
  return list.map((i) => preview(type, i));
}

const score = (i: Item, now: number) => i.links + (i.year && i.year >= now - 12 ? 6 : 0) + (i.year && i.year >= now - 4 ? 4 : 0);

/** Merges lists by id, keeping the first copy (the richer Trakt/TMDB one comes first). */
export function mergeById(...lists: MetaPreview[][]): MetaPreview[] {
  const seen = new Set<string>();
  return lists.flat().filter((m) => !seen.has(m.id) && seen.add(m.id));
}

const posterOk = new Map<string, Promise<boolean>>();
const hasPoster = (url: string) => {
  if (!posterOk.has(url)) {
    if (posterOk.size > 20_000) posterOk.clear();
    posterOk.set(url, fetch(url, { method: 'HEAD', redirect: 'follow', signal: AbortSignal.timeout(6000) }).then((r) => r.ok, () => true));
  }
  return posterOk.get(url)!;
};

/** Within one page, titles with artwork go first, so a row doesn't open on blank cards. */
export async function postersFirst(metas: MetaPreview[]): Promise<MetaPreview[]> {
  const ok = await Promise.all(metas.map((m) => (m.poster?.includes('metahub.space') ? hasPoster(m.poster) : Promise.resolve(Boolean(m.poster)))));
  return metas.map((m, i) => ({ m, ok: ok[i], i })).sort((a, b) => Number(b.ok) - Number(a.ok) || a.i - b.i).map((x) => x.m);
}
