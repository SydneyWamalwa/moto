import { Router } from 'express';
import { config } from '../config.js';
import { TTLCache, fetchJson } from '../util/cache.js';

/**
 * Ratings & awards for a title (by IMDb id) from OMDb: IMDb rating, Rotten Tomatoes,
 * Metacritic, a short plot summary and the awards line ("Won 3 Oscars. 120 wins & 200 nominations").
 */
export const ratingsRouter = Router();
const cache = new TTLCache<unknown>(24 * 60 * 60_000, 5000);

export interface Awards { text: string; oscarsWon: number; oscarsNominated: number; emmysWon: number; emmysNominated: number; goldenGlobesWon: number; wins: number; nominations: number }

export function parseAwards(text?: string): Awards | null {
  if (!text || text === 'N/A') return null;
  const n = (re: RegExp) => Number(text.match(re)?.[1] ?? 0);
  return {
    text,
    oscarsWon: n(/Won (\d+) Oscars?/i),
    oscarsNominated: n(/Nominated for (\d+) Oscars?/i),
    emmysWon: n(/Won (\d+) (?:Primetime )?Emmys?/i),
    emmysNominated: n(/Nominated for (\d+) (?:Primetime )?Emmys?/i),
    goldenGlobesWon: n(/Won (\d+) Golden Globes?/i),
    wins: n(/(\d+) wins?/i),
    nominations: n(/(\d+) nominations?/i),
  };
}

interface Omdb {
  Response: 'True' | 'False'; Error?: string; Title: string; Year: string; Rated: string; Released: string; Runtime: string; Genre: string;
  Director: string; Writer: string; Actors: string; Plot: string; Language: string; Country: string; Awards: string;
  Ratings?: { Source: string; Value: string }[]; Metascore: string; imdbRating: string; imdbVotes: string; BoxOffice?: string; totalSeasons?: string;
}

const na = (v?: string) => (v && v !== 'N/A' ? v : undefined);

ratingsRouter.get('/:imdbId', async (req, res) => {
  const id = req.params.imdbId.split(':')[0];
  if (!/^tt\d{5,10}$/.test(id)) return res.status(400).json({ error: 'An IMDb id (tt…) is required' });
  if (!config.omdbKey) return res.status(501).json({ error: 'OMDB_API_KEY is not set on the Ember server' });
  try {
    const url = `https://www.omdbapi.com/?i=${id}&plot=short&apikey=${config.omdbKey}`;
    const d = await cache.get(url, () => fetchJson<Omdb>(url)) as Omdb;
    if (d.Response === 'False') return res.status(404).json({ error: d.Error ?? 'Not found' });
    const rt = d.Ratings?.find((r) => r.Source === 'Rotten Tomatoes')?.Value;
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.json({
      year: na(d.Year),
      rated: na(d.Rated),
      released: na(d.Released),
      runtime: na(d.Runtime),
      imdbRating: na(d.imdbRating),
      imdbVotes: na(d.imdbVotes),
      rottenTomatoes: rt ? Number(rt.replace('%', '')) : undefined,
      metacritic: na(d.Metascore) ? Number(d.Metascore) : undefined,
      plotShort: na(d.Plot),
      director: na(d.Director),
      writer: na(d.Writer),
      actors: na(d.Actors),
      language: na(d.Language),
      country: na(d.Country),
      boxOffice: na(d.BoxOffice),
      totalSeasons: na(d.totalSeasons) ? Number(d.totalSeasons) : undefined,
      awards: parseAwards(d.Awards),
    });
  } catch (e) {
    res.status(502).json({ error: (e as Error).message.replace(/apikey=[^&\s]+/, 'apikey=***') });
  }
});
