import { useState } from 'react';
import { Laurel, Statuette } from './BrandIcons';
import { useAsync } from '../hooks/useAsync';
import { serverUrl } from '../lib/server';
import type { Meta } from '../lib/types';

export interface Ratings {
  year?: string; rated?: string; runtime?: string; imdbRating?: string; imdbVotes?: string; rottenTomatoes?: number; metacritic?: number;
  plotShort?: string; language?: string; country?: string; boxOffice?: string;
  awards?: { text: string; oscarsWon: number; oscarsNominated: number; emmysWon: number; emmysNominated: number; goldenGlobesWon: number; wins: number; nominations: number } | null;
}

export async function fetchRatings(id: string): Promise<Ratings | null> {
  const imdb = id.match(/^tt\d+/)?.[0];
  if (!imdb) return null;
  try {
    const r = await fetch(`${serverUrl()}/api/ratings/${imdb}`, { signal: AbortSignal.timeout(10000) });
    return r.ok ? await r.json() : null;
  } catch { return null; }
}

/** One-or-two-sentence summary: OMDb's short plot, else the first sentences of the full description. */
export function summarize(meta: Meta, ratings?: Ratings | null) {
  if (ratings?.plotShort) return ratings.plotShort;
  const d = meta.description?.trim();
  if (!d) return undefined;
  const sentences = d.match(/[^.!?]+[.!?]+(\s|$)/g) ?? [d];
  let out = '';
  for (const s of sentences) { if ((out + s).length > 220 && out) break; out += s; }
  return out.trim();
}

const ImdbBadge = ({ value, votes }: { value: string; votes?: string }) => (
  <span className="inline-flex items-center gap-2 rounded-lg bg-white/5 py-1 pl-1 pr-3" title={votes ? `${votes} votes on IMDb` : 'IMDb rating'}>
    <span className="rounded bg-[#f5c518] px-1.5 py-0.5 text-[11px] font-black tracking-tight text-black">IMDb</span>
    <span className="text-sm font-bold">{value}<span className="text-xs font-normal text-ink-400">/10</span></span>
    {votes && <span className="hidden text-xs text-ink-400 sm:inline">{votes}</span>}
  </span>
);

function Tomato({ fresh }: { fresh: boolean }) {
  return fresh ? (
    <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden><circle cx="12" cy="13.5" r="8.5" fill="#fa320a" /><path d="M12 5c-1-2-3-2.5-4-2 1.5.5 2 1.5 2.3 2.5-1.6-.6-3.3 0-4.3 1 2-.3 3.3 0 4 .8-1 .6-1.6 1.8-1.5 3 1-1.3 2.3-1.8 3.5-1.8 1.2 0 2.5.5 3.5 1.8.1-1.2-.5-2.4-1.5-3 .7-.8 2-1.1 4-.8-1-1-2.7-1.6-4.3-1C14 4.5 14.5 3.5 16 3c-1-.5-3 0-4 2Z" fill="#00912d" /></svg>
  ) : (
    <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden><path d="M12 3c1.5 2.5 4 1 5 3.5s3.5 2 3 5-2.5 3-2 5.5-2.5 3.5-5 2.5-3.5 1.5-6 0S4 18 4 15.5 1.5 12 3 9.5 6 7.5 7 5s3.5-.5 5-2Z" fill="#0ac855" /></svg>
  );
}

export function RatingsRow({ meta, ratings, addonId }: { meta: Meta; ratings?: Ratings | null; addonId?: string }) {
  // Without OMDb, Cinemeta's rating is IMDb's; other addons (e.g. TMDB-based) show their own score.
  const imdb = ratings?.imdbRating ?? (addonId === 'com.linvo.cinemeta' ? meta.imdbRating : undefined);
  const other = !imdb && meta.imdbRating ? meta.imdbRating : undefined;
  const rt = ratings?.rottenTomatoes;
  const mc = ratings?.metacritic;
  const year = ratings?.year ?? meta.releaseInfo ?? meta.released?.slice(0, 4);
  return (
    <div className="flex flex-wrap items-center gap-2">
      {year && <span className="rounded-lg bg-white/5 px-3 py-1 text-sm font-bold">{year}</span>}
      {ratings?.rated && <span className="rounded-md border border-white/25 px-1.5 py-0.5 text-xs font-bold text-ink-300">{ratings.rated}</span>}
      {(ratings?.runtime ?? meta.runtime) && <span className="text-sm text-ink-300">{ratings?.runtime ?? meta.runtime}</span>}
      {imdb && <ImdbBadge value={imdb} votes={ratings?.imdbVotes} />}
      {rt !== undefined && (
        <span className="inline-flex items-center gap-1.5 rounded-lg bg-white/5 px-2.5 py-1" title={`Rotten Tomatoes Tomatometer: ${rt >= 60 ? 'Fresh' : 'Rotten'}`}>
          <Tomato fresh={rt >= 60} /><span className="text-sm font-bold">{rt}%</span><span className="hidden text-xs text-ink-400 sm:inline">{rt >= 60 ? 'Fresh' : 'Rotten'}</span>
        </span>
      )}
      {mc !== undefined && (
        <span className="inline-flex items-center gap-1.5 rounded-lg bg-white/5 px-2.5 py-1" title="Metacritic Metascore">
          <span className={`grid h-5 w-5 place-items-center rounded text-[11px] font-black text-black ${mc >= 61 ? 'bg-[#66cc33]' : mc >= 40 ? 'bg-[#ffcc33]' : 'bg-[#ff0000] text-white'}`}>{mc}</span>
          <span className="text-xs text-ink-400">Metacritic</span>
        </span>
      )}
      {other && <span className="inline-flex items-center gap-1 rounded-lg bg-white/5 px-2.5 py-1 text-sm font-bold text-yellow-400">★ {other}<span className="text-xs font-normal text-ink-400">{meta.ratingSource ?? 'Rating'}</span></span>}
    </div>
  );
}

export function AwardsCard({ ratings }: { ratings?: Ratings | null }) {
  const a = ratings?.awards;
  if (!a) return null;
  type Chip = { label: string; kind: 'major-win' | 'win' | 'nom' };
  const chips: Chip[] = [];
  const plural = (n: number, w: string) => `${n} ${w}${n > 1 ? 's' : ''}`;
  if (a.oscarsWon) chips.push({ label: `Won ${plural(a.oscarsWon, 'Oscar')}`, kind: 'major-win' });
  if (a.oscarsNominated) chips.push({ label: `${plural(a.oscarsNominated, 'Oscar nomination')}`, kind: 'nom' });
  if (a.emmysWon) chips.push({ label: `Won ${plural(a.emmysWon, 'Emmy')}`, kind: 'major-win' });
  if (a.emmysNominated) chips.push({ label: `${plural(a.emmysNominated, 'Emmy nomination')}`, kind: 'nom' });
  if (a.goldenGlobesWon) chips.push({ label: `Won ${plural(a.goldenGlobesWon, 'Golden Globe')}`, kind: 'major-win' });
  if (a.wins) chips.push({ label: plural(a.wins, 'win'), kind: 'win' });
  if (a.nominations) chips.push({ label: plural(a.nominations, 'nomination'), kind: 'nom' });
  const won = chips.some((c) => c.kind !== 'nom');
  const headline = a.oscarsWon || a.emmysWon || a.goldenGlobesWon;
  return (
    <section className="relative mt-6 max-w-3xl overflow-hidden rounded-2xl border border-amber-300/20 bg-gradient-to-r from-amber-400/10 via-moto-600/5 to-transparent p-4 sm:p-5">
      <div className="flex items-start gap-4">
        <div className={`grid h-14 w-14 shrink-0 place-items-center rounded-2xl ${won ? 'bg-amber-400/15' : 'bg-white/5'}`}>
          {headline ? <Statuette size={40} /> : <Laurel won={won} size={38} />}
        </div>
        <div className="min-w-0">
          <h3 className={`mb-2 text-sm font-bold uppercase tracking-wider ${won ? 'text-amber-300' : 'text-ink-300'}`}>{won ? 'Awards' : 'Nominations'}</h3>
          <div className="flex flex-wrap gap-2">
            {chips.map((c) => (
              <span key={c.label} className={`inline-flex items-center gap-1.5 rounded-full py-1 pl-1.5 pr-3 text-xs font-semibold ${c.kind === 'major-win' ? 'bg-amber-400/15 text-amber-200 ring-1 ring-amber-300/50' : c.kind === 'win' ? 'bg-amber-400/15 text-amber-200' : 'bg-white/10 text-ink-300'}`}>
                {c.kind === 'major-win' ? <Statuette size={16} /> : <Laurel won={c.kind === 'win'} size={16} />}{c.label}
              </span>
            ))}
          </div>
          <p className="mt-2 text-xs text-ink-400">{a.text}</p>
        </div>
      </div>
    </section>
  );
}

export function Synopsis({ meta, ratings }: { meta: Meta; ratings?: Ratings | null }) {
  const [more, setMore] = useState(false);
  const summary = summarize(meta, ratings);
  const full = meta.description?.trim();
  const hasMore = full && summary && full !== summary && full.length > summary.length + 20;
  if (!summary && !full) return null;
  return (
    <div className="mt-6 max-w-3xl">
      <p className="mb-1 text-xs font-bold uppercase tracking-wider text-moto-400">In short</p>
      <p className="text-[17px] font-medium leading-relaxed text-white">{summary ?? full}</p>
      {hasMore && (
        <>
          {more && <p className="mt-3 text-[15px] leading-relaxed text-ink-300">{full}</p>}
          <button onClick={() => setMore((m) => !m)} className="mt-2 text-sm font-semibold text-moto-400 hover:text-moto-300">{more ? 'Show less' : 'Full description'}</button>
        </>
      )}
    </div>
  );
}

export function useRatings(id?: string) {
  return useAsync(() => (id ? fetchRatings(id) : Promise.resolve(null)), [id]);
}
