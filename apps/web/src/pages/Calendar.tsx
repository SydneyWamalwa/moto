import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarDays, ChevronLeft, ChevronRight, Loader2, Bookmark } from 'lucide-react';
import { useActiveProfile } from '../store/profiles';
import { useLoadedAddons } from '../hooks/useAddons';
import { useAsync } from '../hooks/useAsync';
import { fetchMeta } from '../lib/addons';
import { titleHref } from '../components/PosterCard';
import { EmptyState } from '../components/EmptyState';

interface CalEvent { key: string; date: Date; metaId: string; type: string; name: string; poster?: string; label: string; addonId?: string }

const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export default function Calendar() {
  const profile = useActiveProfile();
  const { addons } = useLoadedAddons();
  const [cursor, setCursor] = useState(() => { const d = new Date(); d.setDate(1); d.setHours(0, 0, 0, 0); return d; });
  const [selected, setSelected] = useState<string>(dayKey(new Date()));

  // Watchlist + favourites + shows in progress
  const items = useMemo(() => {
    if (!profile) return [];
    const map = new Map<string, { id: string; type: string; addonId?: string }>();
    for (const i of [...profile.watchlist, ...profile.favorites, ...Object.values(profile.progress)]) {
      if (i.type === 'movie' || i.type === 'series') map.set(i.id, { id: i.id, type: i.type, addonId: i.addonId });
    }
    return [...map.values()];
  }, [profile]);

  const events = useAsync(async () => {
    if (!addons.length) return [] as CalEvent[];
    const metas = await Promise.all(items.map((i) => fetchMeta(addons, i.type, i.id, i.addonId).catch(() => null)));
    const out: CalEvent[] = [];
    for (const r of metas) {
      if (!r) continue;
      const m = r.meta;
      const base = { metaId: m.id, type: m.type, name: m.name, poster: m.poster, addonId: r.addon.manifest.id };
      if (m.type === 'movie' && m.released) out.push({ ...base, key: m.id, date: new Date(m.released), label: 'Release' });
      for (const v of m.videos ?? []) {
        if (!v.released || !v.season) continue;
        out.push({ ...base, key: v.id, date: new Date(v.released), label: `S${v.season} E${v.episode}${v.title ? ` · ${v.title}` : ''}` });
      }
    }
    return out;
  }, [items, addons]);

  const byDay = useMemo(() => {
    const map = new Map<string, CalEvent[]>();
    for (const e of events.data ?? []) {
      const k = dayKey(e.date);
      map.set(k, [...(map.get(k) ?? []), e]);
    }
    return map;
  }, [events.data]);

  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const upcoming = (events.data ?? []).filter((e) => e.date >= startOfToday).sort((a, b) => +a.date - +b.date).slice(0, 30);
  const recent = (events.data ?? []).filter((e) => e.date < startOfToday && +now - +e.date < 30 * 864e5).sort((a, b) => +b.date - +a.date).slice(0, 20);

  // Build month grid (weeks start Monday)
  const first = new Date(cursor);
  const lead = (first.getDay() + 6) % 7;
  const daysInMonth = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0).getDate();
  const cells = Array.from({ length: Math.ceil((lead + daysInMonth) / 7) * 7 }, (_, i) => {
    const d = new Date(cursor.getFullYear(), cursor.getMonth(), i - lead + 1);
    return { d, inMonth: d.getMonth() === cursor.getMonth() };
  });
  const move = (n: number) => setCursor((c) => new Date(c.getFullYear(), c.getMonth() + n, 1));
  const selectedEvents = byDay.get(selected) ?? [];

  if (!profile) return null;
  if (!items.length) {
    return <EmptyState icon={CalendarDays} title="Your calendar is empty" action={<Link to="/discover" className="btn-primary">Find shows to follow</Link>}>Add movies and series to your watchlist and their release dates and new episodes will appear here.</EmptyState>;
  }

  return (
    <div className="px-4 pt-2 sm:px-6 lg:px-8">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <h1 className="flex items-center gap-3 font-display text-3xl font-extrabold tracking-tight">
          Calendar {events.loading && <Loader2 className="h-5 w-5 animate-spin text-moto-500" />}
        </h1>
        <div className="flex items-center gap-2">
          <button onClick={() => move(-1)} className="btn-icon" aria-label="Previous month"><ChevronLeft /></button>
          <span className="w-40 text-center font-display text-lg font-bold">{cursor.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</span>
          <button onClick={() => move(1)} className="btn-icon" aria-label="Next month"><ChevronRight /></button>
          <button onClick={() => { const d = new Date(); d.setDate(1); d.setHours(0, 0, 0, 0); setCursor(d); setSelected(dayKey(new Date())); }} className="btn-ghost ml-2 py-2">Today</button>
        </div>
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="card overflow-hidden p-2 sm:p-3">
          <div className="grid grid-cols-7 pb-2 text-center text-xs font-semibold uppercase tracking-wider text-ink-400">
            {WEEKDAYS.map((d) => <div key={d}>{d}</div>)}
          </div>
          <div className="grid grid-cols-7 gap-1">
            {cells.map(({ d, inMonth }) => {
              const k = dayKey(d);
              const evs = byDay.get(k) ?? [];
              const isToday = k === dayKey(now);
              const past = d < new Date(now.getFullYear(), now.getMonth(), now.getDate());
              return (
                <button key={k} onClick={() => setSelected(k)}
                  className={`relative flex min-h-[64px] flex-col rounded-xl p-1.5 text-left transition sm:min-h-[104px] ${inMonth ? '' : 'opacity-35'} ${selected === k ? 'bg-moto-600/15 ring-1 ring-moto-500/60' : 'hover:bg-white/5'}`}>
                  <span className={`grid h-6 w-6 place-items-center rounded-full text-xs font-semibold ${isToday ? 'bg-moto-600 text-white' : past ? 'text-ink-400' : ''}`}>{d.getDate()}</span>
                  {/* Phones: dots; larger screens: poster chips */}
                  <div className="mt-1 flex flex-wrap gap-0.5 sm:hidden">
                    {evs.slice(0, 4).map((e) => <span key={e.key} className={`h-1.5 w-1.5 rounded-full ${past ? 'bg-ink-400' : 'bg-moto-500'}`} />)}
                  </div>
                  <div className="mt-1 hidden space-y-1 sm:block">
                    {evs.slice(0, 2).map((e) => (
                      <span key={e.key} className={`block truncate rounded-md px-1.5 py-0.5 text-[11px] font-medium ${past ? 'bg-white/5 text-ink-400' : 'bg-moto-600/25 text-moto-100'}`}>{e.name}</span>
                    ))}
                    {evs.length > 2 && <span className="block px-1.5 text-[11px] text-ink-400">+{evs.length - 2} more</span>}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-6">
          <AgendaList title={selectedEvents.length ? new Date(selectedEvents[0].date).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' }) : 'Selected day'} events={selectedEvents} empty="Nothing on this day." />
          <AgendaList title="Coming up" events={upcoming} empty="No upcoming releases on your watchlist." showDate />
          <AgendaList title="Recently released" events={recent} empty="Nothing released in the last 30 days." showDate past />
        </div>
      </div>
    </div>
  );
}

function AgendaList({ title, events, empty, showDate, past }: { title: string; events: CalEvent[]; empty: string; showDate?: boolean; past?: boolean }) {
  return (
    <section className="card p-4">
      <h2 className="mb-3 font-display font-bold">{title}</h2>
      {!events.length ? <p className="text-sm text-ink-400">{empty}</p> : (
        <ul className="space-y-2">
          {events.map((e) => (
            <li key={e.key}>
              <Link to={titleHref({ id: e.metaId, type: e.type }, e.addonId)} className="flex items-center gap-3 rounded-xl p-1.5 transition hover:bg-white/5">
                {e.poster ? <img src={e.poster} alt="" className="h-14 w-10 shrink-0 rounded-md object-cover" /> : <span className="grid h-14 w-10 place-items-center rounded-md bg-ink-800"><Bookmark className="h-4 w-4" /></span>}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold">{e.name}</p>
                  <p className="truncate text-xs text-ink-400">{e.label}</p>
                </div>
                {showDate && (
                  <span className={`shrink-0 rounded-lg px-2 py-1 text-center text-[11px] font-bold leading-tight ${past ? 'bg-white/5 text-ink-400' : 'bg-moto-600/20 text-moto-300'}`}>
                    {e.date.toLocaleDateString(undefined, { month: 'short' })}<br />{e.date.getDate()}
                  </span>
                )}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
