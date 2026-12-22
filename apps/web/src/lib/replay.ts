import type { WatchEntry } from '../store/profiles';

export interface RankedTitle { id: string; type: string; name: string; poster?: string; background?: string; minutes: number; episodes: number }
export interface RankedPerson { id?: string; name: string; photo?: string; minutes: number; titles: number }

export interface ReplayStats {
  period: string;
  label: string;
  isYear: boolean;
  minutes: number;
  titles: number;
  episodes: number;
  activeDays: number;
  liveMinutes: number;
  topTitles: RankedTitle[];
  topMovies: RankedTitle[];
  topShows: RankedTitle[];
  topChannels: RankedTitle[];
  topActors: RankedPerson[];
  topGenres: { name: string; minutes: number }[];
  biggestDay?: { date: string; minutes: number };
  peakHour?: number;
  persona: { title: string; blurb: string };
}

/** "2026-11" → month, "2026" → year */
export function periodLabel(period: string) {
  const [y, m] = period.split('-').map(Number);
  return m ? new Date(y, m - 1, 1).toLocaleDateString(undefined, { month: 'long', year: 'numeric' }) : String(y);
}

/** Periods (months and years) that have any watch time, newest first. */
export function availablePeriods(log: Record<string, WatchEntry>) {
  const months = new Set<string>();
  const years = new Set<string>();
  for (const e of Object.values(log)) { months.add(e.date.slice(0, 7)); years.add(e.date.slice(0, 4)); }
  return { months: [...months].sort().reverse(), years: [...years].sort().reverse() };
}

const PERSONAS: [RegExp, string, string][] = [
  [/thriller|crime|mystery/i, 'The Detective', 'You live for the twist. Nobody spoils a plot around you.'],
  [/horror/i, 'The Fearless', 'Lights off, volume up. Jump scares don’t scare you.'],
  [/comedy/i, 'The Comic Relief', 'You came for the laughs and stayed for the laughs.'],
  [/romance/i, 'The Romantic', 'Slow burns, grand gestures and happy endings.'],
  [/documentary|history/i, 'The Curious Mind', 'Always learning, one documentary at a time.'],
  [/animation|family|kids/i, 'The Young at Heart', 'Animation is cinema, and you know it.'],
  [/action|adventure|war|western/i, 'The Adrenaline Junkie', 'Explosions, car chases and heroes. Every night.'],
  [/drama/i, 'The Deep Feeler', 'Big stories, bigger emotions.'],
  [/science fiction|sci-fi|fantasy/i, 'The World Explorer', 'Other planets, other realms. Earth is too small for you.'],
  [/news|sports/i, 'The Live Wire', 'If it’s happening now, you’re watching it.'],
];

export function computeReplay(log: Record<string, WatchEntry>, period: string): ReplayStats {
  const entries = Object.values(log).filter((e) => e.date.startsWith(period));
  const titles = new Map<string, RankedTitle & { kind: string }>();
  const people = new Map<string, RankedPerson & { titleIds: Set<string> }>();
  const genres = new Map<string, number>();
  const days = new Map<string, number>();
  const hours = new Map<number, number>();
  let seconds = 0;
  let live = 0;

  for (const e of entries) {
    seconds += e.seconds;
    const isLive = e.type === 'tv' || e.type === 'channel';
    if (isLive) live += e.seconds;
    days.set(e.date, (days.get(e.date) ?? 0) + e.seconds);
    for (const [h, s] of Object.entries(e.hours ?? {})) hours.set(Number(h), (hours.get(Number(h)) ?? 0) + s);

    const t = titles.get(e.id) ?? { id: e.id, type: e.type, kind: e.type, name: e.name, poster: e.poster, background: e.background, minutes: 0, episodes: 0 };
    t.minutes += e.seconds / 60;
    t.episodes = Math.max(t.episodes, 0) + (e.videos?.length ?? 0);
    t.poster ??= e.poster; t.background ??= e.background;
    titles.set(e.id, t);

    for (const g of e.genres ?? []) genres.set(g, (genres.get(g) ?? 0) + e.seconds);
    if (!isLive) {
      for (const c of (e.cast ?? []).slice(0, 6)) {
        const key = c.id ?? c.name;
        const p = people.get(key) ?? { id: c.id, name: c.name, photo: c.photo, minutes: 0, titles: 0, titleIds: new Set<string>() };
        p.minutes += e.seconds / 60;
        p.titleIds.add(e.id);
        p.photo ??= c.photo;
        people.set(key, p);
      }
    }
  }

  const byMinutes = <T extends { minutes: number }>(a: T, b: T) => b.minutes - a.minutes;
  const all = [...titles.values()].filter((t) => t.minutes >= 1).sort(byMinutes);
  const strip = ({ kind: _k, ...t }: RankedTitle & { kind: string }): RankedTitle => ({ ...t, minutes: Math.round(t.minutes) });
  const topGenres = [...genres.entries()].map(([name, s]) => ({ name, minutes: Math.round(s / 60) })).sort(byMinutes).slice(0, 5);
  const biggest = [...days.entries()].sort((a, b) => b[1] - a[1])[0];
  const peak = [...hours.entries()].sort((a, b) => b[1] - a[1])[0];
  const persona = PERSONAS.find(([re]) => topGenres[0] && re.test(topGenres[0].name));
  const [y, m] = period.split('-');

  return {
    period,
    label: periodLabel(period),
    isYear: !m,
    minutes: Math.round(seconds / 60),
    titles: all.length,
    episodes: all.reduce((n, t) => n + t.episodes, 0),
    activeDays: days.size,
    liveMinutes: Math.round(live / 60),
    topTitles: all.filter((t) => t.kind !== 'tv').slice(0, 5).map(strip),
    topMovies: all.filter((t) => t.kind === 'movie').slice(0, 5).map(strip),
    topShows: all.filter((t) => t.kind === 'series').slice(0, 5).map(strip),
    topChannels: all.filter((t) => t.kind === 'tv' || t.kind === 'channel').slice(0, 5).map(strip),
    topActors: [...people.values()].map(({ titleIds, ...p }) => ({ ...p, titles: titleIds.size, minutes: Math.round(p.minutes) })).sort((a, b) => b.titles - a.titles || b.minutes - a.minutes).slice(0, 5),
    topGenres,
    biggestDay: biggest ? { date: biggest[0], minutes: Math.round(biggest[1] / 60) } : undefined,
    peakHour: peak?.[0],
    persona: persona ? { title: persona[1], blurb: persona[2] } : { title: 'The Explorer', blurb: `A little bit of everything. That’s your ${y} vibe.` },
  };
}

export const fmtMinutes = (m: number) => (m >= 120 ? `${Math.round(m / 60).toLocaleString()} hours` : `${m.toLocaleString()} minutes`);
export const fmtHour = (h: number) => new Date(2000, 0, 1, h).toLocaleTimeString(undefined, { hour: 'numeric' });

/** Which recap to promote on the home screen right now, if any. */
/** Seconds and titles watched in a period ('2026-11' or '2026'). */
function periodActivity(log: Record<string, WatchEntry>, period: string) {
  let seconds = 0;
  const titles = new Set<string>();
  for (const e of Object.values(log)) if (e.date.startsWith(period)) { seconds += e.seconds; titles.add(e.id); }
  return { hours: seconds / 3600, titles: titles.size };
}

const dismissKey = (period: string) => `moto.replay.dismissed.${period}`;
export const dismissReplay = (period: string) => localStorage.setItem(dismissKey(period), '1');

/**
 * The Replay to promote right now, or null. Only at the moments that matter, and only after real watching:
 *  - year in review: 20 December to 7 January, with at least 5 hours watched that year
 *  - monthly recap: the 1st to the 3rd of the month, with at least 2 hours or 3 titles last month
 * A dismissed Replay stays hidden.
 */
export function featuredReplay(log: Record<string, WatchEntry>, now = new Date()): string | null {
  const m = now.getMonth(), d = now.getDate();
  const shown = (p: string) => typeof localStorage === 'undefined' || !localStorage.getItem(dismissKey(p));
  const yearKey = m === 11 ? String(now.getFullYear()) : m === 0 ? String(now.getFullYear() - 1) : null;
  if (yearKey && ((m === 11 && d >= 20) || (m === 0 && d <= 7)) && periodActivity(log, yearKey).hours >= 5 && shown(yearKey)) return yearKey;
  if (d <= 3) {
    const prev = new Date(now.getFullYear(), m - 1, 1);
    const prevKey = `${prev.getFullYear()}-${String(prev.getMonth() + 1).padStart(2, '0')}`;
    const a = periodActivity(log, prevKey);
    if ((a.hours >= 2 || a.titles >= 3) && shown(prevKey)) return prevKey;
  }
  return null;
}
