import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ChevronRight, Clock, Flame, Pause, Play, Share2, Tv, X, UserRound, CalendarDays } from 'lucide-react';
import { ReplayIcon, ReplayLogo } from '../components/BrandIcons';
import { useActiveProfile } from '../store/profiles';
import { availablePeriods, computeReplay, fmtHour, fmtMinutes, periodLabel, type ReplayStats, type RankedTitle } from '../lib/replay';
import { renderReplayCard } from '../lib/storyCard';
import { ShareSheet } from '../components/ShareSheet';
import { EmptyState } from '../components/EmptyState';
import { playHref, titleHref } from '../components/PosterCard';

/* ------------------------------------------------------------------ */
/* Landing: list of available recaps                                   */
/* ------------------------------------------------------------------ */

export function ReplayIndex() {
  const profile = useActiveProfile();
  const log = profile?.watchLog ?? {};
  const { months, years } = useMemo(() => availablePeriods(log), [log]);
  const thisYear = String(new Date().getFullYear());
  const thisMonth = new Date().toISOString().slice(0, 7);

  if (!months.length) {
    return (
      <EmptyState icon={ReplayIcon} title="Your Replay starts now" action={<Link to="/" className="btn-primary">Start watching</Link>}>
        Watch movies, shows and live TV, and Ember will build a recap of your top titles, actors and genres every month, plus a big one at the end of the year.
      </EmptyState>
    );
  }

  return (
    <div className="mx-auto max-w-5xl px-4 pt-2 sm:px-6 lg:px-8">
      <h1 className="flex items-center gap-3 font-display text-3xl font-extrabold tracking-tight"><ReplayLogo size={34} />Replay</h1>
      <p className="mb-8 mt-1 text-sm text-ink-400">Your top shows, movies and stars, recapped every month and every year.</p>

      <div className="grid gap-4 md:grid-cols-2">
        {years.map((y) => {
          const s = computeReplay(log, y);
          const final = y !== thisYear || new Date().getMonth() === 11;
          return (
            <Link key={y} to={`/replay/${y}`} className="group relative overflow-hidden rounded-3xl bg-gradient-to-br from-moto-500 via-moto-700 to-ink-900 p-6 shadow-glow transition hover:-translate-y-1 md:col-span-2">
              <div className="absolute -right-16 -top-16 h-64 w-64 rounded-full bg-white/10" />
              <div className="absolute -bottom-20 right-24 h-48 w-48 rounded-full bg-black/20" />
              <p className="relative text-xs font-bold uppercase tracking-widest text-white/80">{final ? 'Year in review' : 'So far this year'}</p>
              <p className="relative mt-1 font-display text-5xl font-extrabold">{y} Replay</p>
              <p className="relative mt-3 text-white/85">{fmtMinutes(s.minutes)} · {s.titles} titles · {s.persona.title}</p>
              <span className="relative mt-5 inline-flex items-center gap-2 rounded-full bg-white px-4 py-2 text-sm font-bold text-moto-700">Play your {y} <ChevronRight className="h-4 w-4" /></span>
            </Link>
          );
        })}
        {months.map((m) => {
          const s = computeReplay(log, m);
          const top = s.topTitles[0];
          return (
            <Link key={m} to={`/replay/${m}`} className="group card flex items-center gap-4 overflow-hidden p-4 transition hover:border-moto-500/50">
              <div className="h-24 w-16 shrink-0 overflow-hidden rounded-lg bg-ink-800">{top?.poster && <img src={top.poster} alt="" className="h-full w-full object-cover" />}</div>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-bold uppercase tracking-wider text-moto-400">{m === thisMonth ? 'This month so far' : 'Monthly Replay'}</p>
                <p className="font-display text-xl font-bold">{periodLabel(m)}</p>
                <p className="truncate text-sm text-ink-400">{fmtMinutes(s.minutes)}{top ? ` · #1 ${top.name}` : ''}</p>
              </div>
              <ChevronRight className="h-5 w-5 text-ink-400 transition group-hover:translate-x-1 group-hover:text-white" />
            </Link>
          );
        })}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Story player                                                         */
/* ------------------------------------------------------------------ */

const DURATION = 6500;

export default function ReplayStory() {
  const { period = '' } = useParams();
  const nav = useNavigate();
  const profile = useActiveProfile();
  const stats = useMemo(() => computeReplay(profile?.watchLog ?? {}, period), [profile?.watchLog, period]);
  const slides = useMemo(() => buildSlides(stats), [stats]);
  const [i, setI] = useState(0);
  const [paused, setPaused] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [sharing, setSharing] = useState(false);
  const last = useRef(performance.now());

  useEffect(() => {
    let raf = 0;
    const tick = (t: number) => {
      const dt = t - last.current;
      last.current = t;
      if (!paused && !sharing) setElapsed((e) => Math.min(DURATION, e + dt));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [paused, sharing]);
  useEffect(() => {
    if (elapsed >= DURATION && i < slides.length - 1) { setI(i + 1); setElapsed(0); }
  }, [elapsed, i, slides.length]);

  const go = (d: number) => { setI((x) => Math.max(0, Math.min(slides.length - 1, x + d))); setElapsed(0); };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') go(1);
      else if (e.key === 'ArrowLeft') go(-1);
      else if (e.key === ' ') { e.preventDefault(); setPaused((p) => !p); }
      else if (e.key === 'Escape') nav('/replay');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (!profile) return null;
  if (!stats.minutes) {
    return <div className="grid h-screen place-items-center bg-ink-950 p-6"><EmptyState icon={ReplayIcon} title={`Nothing watched in ${stats.label}`} action={<Link to="/replay" className="btn-primary">Back to Replay</Link>} /></div>;
  }

  const slide = slides[i];
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black">
      <div className={`relative h-full w-full overflow-hidden sm:h-[min(92vh,860px)] sm:w-auto sm:aspect-[9/16] sm:rounded-3xl ${slide.bg}`}>
        <Blobs />
        {/* Progress bars */}
        <div className="safe-top absolute inset-x-0 top-0 z-20 flex gap-1.5 p-3">
          {slides.map((_, k) => (
            <div key={k} className="h-1 flex-1 overflow-hidden rounded-full bg-white/30">
              <div className="h-full bg-white" style={{ width: k < i ? '100%' : k === i ? `${(elapsed / DURATION) * 100}%` : '0%' }} />
            </div>
          ))}
        </div>
        <div className="safe-top absolute inset-x-0 top-5 z-20 flex items-center justify-between px-4 pt-3">
          <span className="text-sm font-bold">{stats.label} Replay</span>
          <div className="flex gap-2">
            <button onClick={() => setPaused((p) => !p)} className="btn-icon h-9 w-9 bg-black/20" aria-label={paused ? 'Play' : 'Pause'}>{paused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}</button>
            <button onClick={() => setSharing(true)} className="btn-icon h-9 w-9 bg-black/20" aria-label="Share"><Share2 className="h-4 w-4" /></button>
            <button onClick={() => nav('/replay')} className="btn-icon h-9 w-9 bg-black/20" aria-label="Close"><X className="h-4 w-4" /></button>
          </div>
        </div>
        {/* Tap zones */}
        <button className="absolute inset-y-0 left-0 z-[4] w-1/3" aria-label="Previous" onClick={() => go(-1)}
          onPointerDown={() => setPaused(true)} onPointerUp={() => setPaused(false)} />
        <button className="absolute inset-y-0 right-0 z-[4] w-2/3" aria-label="Next" onClick={() => go(1)}
          onPointerDown={() => setPaused(true)} onPointerUp={() => setPaused(false)} />
        <div key={i} className="pointer-events-none relative z-[5] flex h-full flex-col justify-center px-7 pb-16 pt-24 sm:px-9">{slide.body}</div>
        {i === slides.length - 1 && (
          <div className="safe-bottom absolute inset-x-0 bottom-0 z-20 flex gap-3 p-5">
            <button onClick={() => setSharing(true)} className="flex-1 rounded-full bg-white py-3 text-sm font-bold text-black transition active:scale-95"><Share2 className="mr-2 inline h-4 w-4" />Share my Replay</button>
            {stats.topTitles[0] && <Link to={playHref(stats.topTitles[0])} className="rounded-full bg-black/30 px-5 py-3 text-sm font-bold backdrop-blur">Rewatch #1</Link>}
          </div>
        )}
      </div>
      {sharing && (
        <ShareSheet title="Share your Replay" filename={`ember-replay-${period}.png`}
          text={`My ${stats.label} on Ember 🔴 ${fmtMinutes(stats.minutes)} watched${stats.topTitles[0] ? `, and my #1 was ${stats.topTitles[0].name}` : ''}. #EmberReplay`}
          render={() => renderReplayCard(stats, profile.name)} onClose={() => setSharing(false)} />
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Slides                                                               */
/* ------------------------------------------------------------------ */

function Blobs() {
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden">
      <div className="absolute -right-24 -top-24 h-80 w-80 animate-pulse rounded-full bg-white/10 blur-2xl" />
      <div className="absolute -bottom-32 -left-20 h-96 w-96 rounded-full bg-black/25 blur-2xl" />
    </div>
  );
}

function CountUp({ to, ms = 1400 }: { to: number; ms?: number }) {
  const [n, setN] = useState(0);
  useEffect(() => {
    const start = performance.now();
    let raf = 0;
    const step = (t: number) => { const p = Math.min(1, (t - start) / ms); setN(Math.round(to * (1 - Math.pow(1 - p, 3)))); if (p < 1) raf = requestAnimationFrame(step); };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [to, ms]);
  return <>{n.toLocaleString()}</>;
}

const Kicker = ({ children }: { children: ReactNode }) => <p className="animate-fadeUp text-sm font-bold uppercase tracking-[.2em] text-white/80">{children}</p>;
const Big = ({ children, className = '' }: { children: ReactNode; className?: string }) => <h2 className={`animate-fadeUp font-display text-4xl font-extrabold leading-[1.05] tracking-tight [animation-delay:.15s] sm:text-5xl ${className}`}>{children}</h2>;

function TitleList({ items, label }: { items: RankedTitle[]; label: string }) {
  return (
    <>
      <Kicker>{label}</Kicker>
      <ol className="mt-6 space-y-3">
        {items.map((t, k) => (
          <li key={t.id} className="flex animate-fadeUp items-center gap-4" style={{ animationDelay: `${0.15 + k * 0.12}s` }}>
            <span className="w-8 font-display text-3xl font-extrabold text-white/60">{k + 1}</span>
            <div className="h-20 w-14 shrink-0 overflow-hidden rounded-lg bg-black/30 shadow-lg">{t.poster && <img src={t.poster} alt="" className="h-full w-full object-cover" />}</div>
            <div className="min-w-0">
              <Link to={titleHref(t)} className="pointer-events-auto relative z-20 block truncate font-display text-lg font-bold hover:underline">{t.name}</Link>
              <p className="text-sm text-white/75">{fmtMinutes(t.minutes)}{t.episodes ? ` · ${t.episodes} episodes` : ''}</p>
            </div>
          </li>
        ))}
      </ol>
    </>
  );
}

interface Slide { bg: string; body: ReactNode }

function buildSlides(s: ReplayStats): Slide[] {
  const slides: Slide[] = [];
  const top = s.topTitles[0];

  slides.push({
    bg: 'bg-gradient-to-br from-moto-500 via-moto-700 to-ink-950',
    body: (<>
      <ReplayIcon className="mb-6 h-14 w-14 animate-fadeUp" />
      <Kicker>{s.isYear ? 'Your year on Ember' : 'Your month on Ember'}</Kicker>
      <Big className="mt-3 text-5xl sm:text-6xl">{s.label}<br />Replay</Big>
      <p className="mt-6 animate-fadeUp text-lg text-white/85 [animation-delay:.3s]">Let’s look back at everything you watched.</p>
    </>),
  });

  slides.push({
    bg: 'bg-gradient-to-b from-ink-900 via-moto-900 to-moto-600',
    body: (<>
      <Clock className="mb-6 h-10 w-10 animate-fadeUp" />
      <Kicker>You watched</Kicker>
      <p className="mt-3 animate-fadeUp font-display text-7xl font-extrabold tracking-tight [animation-delay:.15s] sm:text-8xl">
        <CountUp to={s.minutes >= 120 ? Math.round(s.minutes / 60) : s.minutes} />
      </p>
      <p className="animate-fadeUp text-2xl font-bold [animation-delay:.25s]">{s.minutes >= 120 ? 'hours' : 'minutes'}</p>
      <p className="mt-6 animate-fadeUp text-white/80 [animation-delay:.4s]">
        {s.titles} titles{s.episodes ? `, ${s.episodes} episodes` : ''} across {s.activeDays} {s.activeDays === 1 ? 'day' : 'days'}.
        {s.minutes > 600 && ' That’s commitment.'}
      </p>
    </>),
  });

  if (top) {
    slides.push({
      bg: 'bg-ink-950',
      body: (<>
        {top.background && <img src={top.background} alt="" className="absolute inset-0 h-full w-full object-cover opacity-40" />}
        <div className="absolute inset-0 bg-gradient-to-t from-ink-950 via-ink-950/60 to-moto-900/40" />
        <div className="relative">
          <Kicker>Your #1 {top.type === 'series' ? 'show' : 'movie'}</Kicker>
          <div className="mx-auto my-6 w-44 animate-fadeUp overflow-hidden rounded-2xl shadow-2xl ring-4 ring-white/20 [animation-delay:.1s] sm:w-52">
            {top.poster && <img src={top.poster} alt="" className="w-full" />}
          </div>
          <Big>{top.name}</Big>
          <p className="mt-3 animate-fadeUp text-lg text-white/85 [animation-delay:.3s]">{fmtMinutes(top.minutes)}{top.episodes ? ` · ${top.episodes} episodes` : ''}. You couldn’t stop.</p>
        </div>
      </>),
    });
  }

  if (s.topShows.length) slides.push({ bg: 'bg-gradient-to-br from-fuchsia-700 via-moto-700 to-ink-950', body: <TitleList items={s.topShows} label="Your top shows" /> });
  if (s.topMovies.length) slides.push({ bg: 'bg-gradient-to-br from-orange-500 via-moto-700 to-ink-950', body: <TitleList items={s.topMovies} label="Your top movies" /> });

  if (s.topActors.length) {
    const [star, ...rest] = s.topActors;
    slides.push({
      bg: 'bg-gradient-to-b from-amber-500 via-moto-700 to-ink-950',
      body: (<>
        <Kicker>Your top star</Kicker>
        <div className="mx-auto my-6 h-44 w-44 animate-fadeUp overflow-hidden rounded-full bg-black/30 shadow-2xl ring-4 ring-white/40 [animation-delay:.1s]">
          {star.photo ? <img src={star.photo} alt="" className="h-full w-full object-cover" /> : <UserRound className="m-auto h-full w-1/2" />}
        </div>
        <Big>{star.name}</Big>
        <p className="mt-2 animate-fadeUp text-white/85 [animation-delay:.25s]">In {star.titles} {star.titles === 1 ? 'title' : 'titles'} you watched · {fmtMinutes(star.minutes)} on screen</p>
        {rest.length > 0 && (
          <div className="mt-8 flex animate-fadeUp justify-center gap-4 [animation-delay:.4s]">
            {rest.slice(0, 4).map((p) => (
              <Link key={p.name} to={p.id ? `/person/${encodeURIComponent(p.id)}` : `/people?q=${encodeURIComponent(p.name)}`} className="pointer-events-auto relative z-20 w-16 text-center">
                <div className="mx-auto h-14 w-14 overflow-hidden rounded-full bg-black/30 ring-2 ring-white/30">{p.photo && <img src={p.photo} alt="" className="h-full w-full object-cover" />}</div>
                <p className="mt-1 line-clamp-2 text-[11px] font-semibold leading-tight">{p.name}</p>
              </Link>
            ))}
          </div>
        )}
      </>),
    });
  }

  if (s.topGenres.length) {
    const max = s.topGenres[0].minutes || 1;
    slides.push({
      bg: 'bg-gradient-to-br from-violet-700 via-moto-800 to-ink-950',
      body: (<>
        <Kicker>Your vibe</Kicker>
        <Big className="mt-3">{s.persona.title}</Big>
        <p className="mt-3 animate-fadeUp text-lg text-white/85 [animation-delay:.25s]">{s.persona.blurb}</p>
        <div className="mt-8 space-y-3">
          {s.topGenres.map((g, k) => (
            <div key={g.name} className="animate-fadeUp" style={{ animationDelay: `${0.35 + k * 0.1}s` }}>
              <div className="mb-1 flex justify-between text-sm font-semibold capitalize"><span>{g.name}</span><span className="text-white/70">{fmtMinutes(g.minutes)}</span></div>
              <div className="h-2.5 overflow-hidden rounded-full bg-white/20"><div className="h-full rounded-full bg-white" style={{ width: `${(g.minutes / max) * 100}%` }} /></div>
            </div>
          ))}
        </div>
      </>),
    });
  }

  if (s.biggestDay || s.peakHour !== undefined || s.liveMinutes) {
    slides.push({
      bg: 'bg-gradient-to-b from-ink-900 via-rose-900 to-moto-600',
      body: (<>
        <Kicker>Your habits</Kicker>
        <div className="mt-6 space-y-5">
          {s.biggestDay && (
            <Stat icon={<Flame className="h-6 w-6" />} label="Biggest binge" delay={0.1}
              value={new Date(s.biggestDay.date).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })} sub={fmtMinutes(s.biggestDay.minutes)} />
          )}
          {s.peakHour !== undefined && (
            <Stat icon={<CalendarDays className="h-6 w-6" />} label="Prime time" delay={0.25} value={fmtHour(s.peakHour)}
              sub={s.peakHour >= 22 || s.peakHour < 4 ? 'Night owl energy 🦉' : s.peakHour < 12 ? 'Morning watcher ☀️' : 'Evening regular 🌆'} />
          )}
          {s.liveMinutes > 0 && (
            <Stat icon={<Tv className="h-6 w-6" />} label="Live TV" delay={0.4} value={fmtMinutes(s.liveMinutes)} sub={s.topChannels[0] ? `Mostly on ${s.topChannels[0].name}` : undefined} />
          )}
        </div>
      </>),
    });
  }

  slides.push({
    bg: 'bg-gradient-to-br from-moto-500 via-moto-800 to-ink-950',
    body: (<>
      <Kicker>{s.label} in a nutshell</Kicker>
      <div className="mt-6 grid grid-cols-2 gap-3">
        <Summary label="Watched" value={fmtMinutes(s.minutes)} />
        <Summary label="Titles" value={String(s.titles)} />
        <Summary label="#1 title" value={top?.name ?? '—'} />
        <Summary label="Top star" value={s.topActors[0]?.name ?? '—'} />
        <Summary label="Top genre" value={s.topGenres[0]?.name ?? '—'} />
        <Summary label="Your vibe" value={s.persona.title} />
      </div>
    </>),
  });

  return slides;
}

function Stat({ icon, label, value, sub, delay }: { icon: ReactNode; label: string; value: string; sub?: string; delay: number }) {
  return (
    <div className="flex animate-fadeUp items-center gap-4 rounded-2xl bg-black/20 p-4 backdrop-blur" style={{ animationDelay: `${delay}s` }}>
      <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-white/15">{icon}</span>
      <div className="min-w-0"><p className="text-xs font-bold uppercase tracking-wider text-white/70">{label}</p><p className="truncate font-display text-xl font-bold">{value}</p>{sub && <p className="text-sm text-white/75">{sub}</p>}</div>
    </div>
  );
}

function Summary({ label, value }: { label: string; value: string }) {
  return (
    <div className="animate-fadeUp rounded-2xl bg-black/25 p-4 backdrop-blur">
      <p className="text-[11px] font-bold uppercase tracking-wider text-white/65">{label}</p>
      <p className="mt-1 line-clamp-2 font-display text-lg font-bold leading-tight">{value}</p>
    </div>
  );
}
