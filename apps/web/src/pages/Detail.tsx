import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Play, Plus, Check, Heart, Share2, Youtube, CalendarClock, ChevronDown, Tv, UserRound } from 'lucide-react';
import { useLoadedAddons } from '../hooks/useAddons';
import { useAsync } from '../hooks/useAsync';
import { fetchMeta, fetchStreams, type SourcedStream } from '../lib/addons';
import { rankStreams, isTorrent, listOrder, runtimeSeconds } from '../lib/streams';
import { bandwidth, measureBandwidth } from '../lib/network';
import { prefetchTorrent } from '../lib/server';
import type { Video } from '../lib/types';
import { useActiveProfile, useInList, useProfiles } from '../store/profiles';
import { usePlayback } from '../store/playback';
import { StreamList } from '../components/StreamList';
import { BackButton } from '../components/BackButton';
import { Skeleton } from '../components/Skeleton';
import { EmptyState } from '../components/EmptyState';
import { ShareSheet } from '../components/ShareSheet';
import { renderNowWatching } from '../lib/storyCard';
import { publicLink } from '../lib/share';
import { ScrollRow } from '../components/Row';
import { RatingsRow, AwardsCard, Synopsis, useRatings } from '../components/TitleFacts';
import { useShortcuts } from '../hooks/useShortcuts';
import { newEpisodeIds } from '../lib/episodes';
import { useEpisodes } from '../store/episodes';

const fmtDate = (d?: string) => (d ? new Date(d).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '');

export default function Detail() {
  const { type = 'movie', id: rawId = '' } = useParams();
  const id = decodeURIComponent(rawId);
  const [params] = useSearchParams();
  const nav = useNavigate();
  const { addons, loading: addonsLoading } = useLoadedAddons();
  const profile = useActiveProfile();
  const toggle = useProfiles((s) => s.toggleIn);
  const startPlayback = usePlayback((s) => s.start);

  const metaState = useAsync(async () => (addons.length ? fetchMeta(addons, type, id, params.get('addon') ?? undefined) : null), [addons, type, id]);
  const meta = metaState.data?.meta;
  const addonId = metaState.data?.addon.manifest.id;
  const ratingsState = useRatings(meta && /^tt\d+/.test(meta.id) && meta.type !== 'tv' && meta.type !== 'channel' ? meta.id : undefined);
  const ratings = ratingsState.data;

  const inWatchlist = useInList('watchlist', meta?.id ?? id);
  const inFavorites = useInList('favorites', meta?.id ?? id);
  const inChannels = useInList('channels', meta?.id ?? id);

  // Series: seasons + selected episode
  const seasons = useMemo(() => [...new Set((meta?.videos ?? []).map((v) => v.season ?? 0))].sort((a, b) => (a || 999) - (b || 999)), [meta]);
  const progress = profile?.progress[meta?.id ?? id];
  const [season, setSeason] = useState<number | null>(null);
  const [video, setVideo] = useState<Video | null>(null);
  useEffect(() => {
    if (!meta?.videos?.length) return;
    // ?video= (from Continue watching or a notification) wins, then where they left off.
    const asked = params.get('video') && meta.videos.find((v) => v.id === params.get('video'));
    const resume = asked || (progress?.videoId && meta.videos.find((v) => v.id === progress.videoId));
    const firstAired = meta.videos.find((v) => (v.season ?? 0) > 0) ?? meta.videos[0];
    const pick = resume || firstAired;
    setSeason(pick.season ?? 0);
    if (type === 'series') setVideo(pick);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [meta?.id]);

  const isSeries = type === 'series' || (meta?.videos?.length ?? 0) > 1;
  const watchItem = profile?.watchlist.find((w) => w.id === (meta?.id ?? id));
  const freshIds = useMemo(() => (meta && isSeries ? newEpisodeIds(meta, progress, watchItem?.addedAt) : new Set<string>()), [meta, isSeries, progress, watchItem?.addedAt]);
  // Opening the show counts as seeing its "new episode" notification.
  const markRead = useEpisodes((s) => s.markRead);
  useEffect(() => {
    if (!profile || !meta) return;
    for (const n of useEpisodes.getState().notifications[profile.id] ?? []) if (n.seriesId === meta.id && !n.read) markRead(profile.id, n.id);
  }, [profile, meta, markRead]);
  const streamId = isSeries ? video?.id : meta?.id ?? id;

  const [streams, setStreams] = useState<SourcedStream[]>([]);
  const [streamsLoading, setStreamsLoading] = useState(false);
  useEffect(() => {
    if (!streamId || !addons.length) return;
    let alive = true;
    setStreams([]);
    setStreamsLoading(true);
    fetchStreams(addons, type, streamId, (partial) => alive && setStreams(partial)).finally(() => alive && setStreamsLoading(false));
    return () => { alive = false; };
  }, [streamId, addons, type]);

  // Measure the connection once per visit, so slow Wi-Fi gets lighter streams first
  const [bw, setBw] = useState<number | undefined>(() => bandwidth());
  useEffect(() => { void measureBandwidth().then(setBw); }, [streamId]);
  const prefQuality = profile?.prefs.quality ?? '1080p';
  const keepQuality = profile?.prefs.keepQuality ?? false;
  const runtimeSec = runtimeSeconds(meta?.runtime, type);
  const ranked = useMemo(() => rankStreams(streams, prefQuality, { bandwidth: bw, runtimeSec, keepQuality }), [streams, prefQuality, bw, runtimeSec, keepQuality]);
  const netNote = bw !== undefined && bw < 6e6
    ? `Your connection is slow (about ${(bw / 1e6).toFixed(1)} Mbps). Ember keeps your quality and loads ahead while you watch so it plays without stopping.`
    : undefined;
  const best = ranked[0];
  // what people browse: best quality first, most peers first within it
  const listed = useMemo(() => listOrder(streams), [streams]);

  // Low-latency start: warm up the best torrent as soon as we know it.
  const warmed = useRef<string>();
  useEffect(() => {
    const t = ranked.find(isTorrent);
    if (t?.infoHash && warmed.current !== t.infoHash && !streamsLoading) { warmed.current = t.infoHash; prefetchTorrent(t); }
  }, [ranked, streamsLoading]);

  const play = (s: SourcedStream) => {
    if (!meta) return;
    startPlayback({
      meta, addonId, video: video ?? undefined, stream: s, alternatives: ranked,
      startAt: progress && (!isSeries || progress.videoId === video?.id) ? progress.position : 0,
    });
    // The player's Back returns here, to the list of sources
    nav('/watch', { state: { from: 'title' } });
  };

  // ?autoplay=1 from hero "Play" button
  const autoplayed = useRef(false);
  useEffect(() => {
    if (params.get('autoplay') && meta && best && !streamsLoading && !autoplayed.current) {
      autoplayed.current = true;
      // Drop ?autoplay first, so coming Back from the player shows the sources instead of replaying a slow one
      // (rewrites this history entry in place: a router navigation here would cancel the one to the player)
      const url = new URL(location.href);
      const [path, query = ''] = url.hash.split('?');
      const q = new URLSearchParams(query);
      q.delete('autoplay');
      if (video) q.set('video', video.id);
      url.hash = q.size ? `${path}?${q}` : path;
      window.history.replaceState(window.history.state, '', url);
      play(best);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [best, streamsLoading, meta]);

  const [trailer, setTrailer] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);
  const [logoFailed, setLogoFailed] = useState(false);
  useEffect(() => setLogoFailed(false), [meta?.logo]);

  const goEpisode = (dir: 1 | -1) => {
    if (!meta?.videos?.length || !video) return;
    const list = meta.videos;
    const i = list.findIndex((v) => v.id === video.id);
    const next = list[i + dir];
    if (next) { setVideo(next); setSeason(next.season ?? 0); }
  };
  const lib = meta ? { id: meta.id, type: meta.type, name: meta.name, poster: meta.poster, background: meta.background, releaseInfo: meta.releaseInfo, posterShape: meta.posterShape, addonId } : null;
  const isLiveType = type === 'tv' || type === 'channel';
  useShortcuts({
    Enter: () => best && play(best),
    w: () => lib && toggle(type === 'tv' || type === 'channel' ? 'channels' : 'watchlist', lib),
    f: () => lib && toggle('favorites', lib),
    t: () => meta?.trailers?.[0] && setTrailer(meta.trailers[0].source),
    s: () => setSharing(true),
    n: () => goEpisode(1),
    p: () => goEpisode(-1),
    Escape: () => ((window.history.state as { idx?: number } | null)?.idx ? nav(-1) : nav(isLiveType ? '/live' : '/discover')),
  }, !!meta && !trailer && !sharing);

  if (metaState.loading || addonsLoading) return <DetailSkeleton />;
  if (!meta) return <EmptyState icon={Tv} title="Title not found">None of your addons could load this title.</EmptyState>;

  const libItem = { id: meta.id, type: meta.type, name: meta.name, poster: meta.poster, background: meta.background, releaseInfo: meta.releaseInfo, posterShape: meta.posterShape, addonId };
  const episodes = (meta.videos ?? []).filter((v) => (v.season ?? 0) === season);
  const now = Date.now();
  const isLive = type === 'tv' || type === 'channel';

  return (
    <div className="relative">
      {/* Backdrop */}
      <div className="absolute inset-x-0 -top-16 h-[62vh] overflow-hidden sm:h-[75vh]">
        {(meta.background || meta.poster) && <img src={meta.background ?? meta.poster} alt="" className="h-full w-full object-cover opacity-90 sm:opacity-60" />}
        <div className="absolute inset-0 bg-gradient-to-t from-ink-950 via-ink-950/60 to-ink-950/10 sm:via-ink-950/70 sm:to-ink-950/20" />
        <div className="absolute inset-0 hidden bg-gradient-to-r from-ink-950 via-ink-950/50 to-transparent sm:block" />
      </div>

      <div className="relative px-4 pt-4 sm:px-6 lg:px-8 lg:pt-6">
        <BackButton fallback={isLive ? '/live' : '/discover'} className="mb-[24vh] sm:mb-4 lg:mb-14" />
        <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_420px] xl:grid-cols-[minmax(0,1fr)_480px]">
          <div className="animate-fadeUp">
            <div className="flex gap-6">
              {meta.poster && <img src={meta.poster} alt="" className={`hidden shrink-0 rounded-2xl shadow-2xl ring-1 ring-white/10 sm:block ${meta.posterShape === 'square' ? 'h-40 w-40 bg-white/5 object-contain p-4' : 'w-44 lg:w-52'}`} />}
              <div className="min-w-0 self-end">
                {meta.logo && !isLive && !logoFailed ? <img src={meta.logo} alt={meta.name} onError={() => setLogoFailed(true)} className="mb-4 max-h-28 max-w-[80%] object-contain object-left drop-shadow-lg" />
                  : <h1 className="font-display text-4xl font-extrabold leading-tight tracking-tight sm:text-5xl">{meta.name}</h1>}
                {!isLive && <div className="mt-1"><RatingsRow meta={meta} ratings={ratings} addonId={addonId} /></div>}
                <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-ink-300">
                  {isLive && meta.releaseInfo && <span>{meta.releaseInfo}</span>}
                  {meta.genres?.slice(0, 4).map((g) => <span key={g} className="rounded-full bg-white/10 px-2.5 py-0.5 text-xs capitalize">{g}</span>)}
                </div>
                {meta.nextAirDate && (
                  <p className="mt-3 inline-flex items-center gap-2 rounded-full bg-moto-600/20 px-3 py-1 text-xs font-semibold text-moto-300">
                    <CalendarClock className="h-3.5 w-3.5" /> Next episode {fmtDate(meta.nextAirDate)}
                  </p>
                )}
              </div>
            </div>

            <div className="mt-6 flex flex-wrap items-center gap-3">
              <button disabled={!best} onClick={() => best && play(best)} className="btn-primary px-7 py-3 text-base">
                <Play className="h-5 w-5 fill-white" />
                {streamsLoading && !best ? 'Finding streams…' : progress && progress.position > 30 && (!isSeries || progress.videoId === video?.id) ? 'Resume' : isLive ? 'Watch live' : video ? `Play S${video.season}E${video.episode}` : 'Play'}
              </button>
              {isLive ? (
                <button onClick={() => toggle('channels', libItem)} className="btn-ghost py-3"><Heart className={`h-5 w-5 ${inChannels ? 'fill-moto-500 text-moto-500' : ''}`} />{inChannels ? 'Saved' : 'Save channel'}</button>
              ) : (<>
                <button onClick={() => toggle('watchlist', libItem)} className="btn-ghost py-3">{inWatchlist ? <Check className="h-5 w-5" /> : <Plus className="h-5 w-5" />}Watchlist</button>
                <button onClick={() => toggle('favorites', libItem)} className="btn-icon h-12 w-12" aria-label="Favourite"><Heart className={`h-5 w-5 ${inFavorites ? 'fill-moto-500 text-moto-500' : ''}`} /></button>
              </>)}
              {meta.trailers?.[0] && <button onClick={() => setTrailer(meta.trailers![0].source)} className="btn-icon h-12 w-12" aria-label="Trailer"><Youtube className="h-5 w-5" /></button>}
              <button onClick={() => setSharing(true)} className="btn-icon h-12 w-12" aria-label="Share"><Share2 className="h-5 w-5" /></button>
            </div>

            {/* Phones and tablets: streams right under the buttons */}
            <section id="mobile-streams" className="mt-6 scroll-mt-20 rounded-2xl border border-white/10 bg-ink-900/70 p-4 backdrop-blur lg:hidden">
              <h2 className="mb-3 font-display text-lg font-bold">{video ? `S${video.season} · E${video.episode} streams` : isLive ? 'Live streams' : 'Streams'}</h2>
              <StreamList streams={listed} loading={streamsLoading} onPlay={play} note={netNote}
                help={isLive ? undefined : { title: meta.name, onTrailer: meta.trailers?.[0] ? () => setTrailer(meta.trailers![0].source) : undefined, onMagnet: play }} />
            </section>

            {isLive ? (meta.description && <p className="mt-6 max-w-3xl text-[15px] leading-relaxed text-ink-300">{meta.description}</p>) : <Synopsis meta={meta} ratings={ratings} />}

            <AwardsCard ratings={ratings} />

            {meta.providers && meta.providers.length > 0 && (
              <div className="mt-6">
                <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-ink-400">Also available on</p>
                <div className="flex flex-wrap gap-2">
                  {meta.providers.map((p) => (
                    <span key={p.name} className={`inline-flex items-center gap-2 rounded-full bg-white/5 py-1 pr-3 text-xs font-medium ${p.logo ? 'pl-1' : 'pl-3'}`}>
                      {p.logo && <img src={p.logo} alt="" className="h-6 w-6 rounded-full" />}{p.name}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {(meta.cast?.length || meta.director?.length) ? (
              <dl className="mt-6 grid max-w-3xl gap-2 text-sm">
                {meta.director?.length ? <div className="flex gap-2"><dt className="w-20 shrink-0 text-ink-400">Director</dt><dd>{meta.director.join(', ')}</dd></div> : null}
                {meta.cast?.length && !meta.castFull?.length ? (
                  <div className="flex gap-2"><dt className="w-20 shrink-0 text-ink-400">Cast</dt>
                    <dd className="line-clamp-2">{meta.cast.map((n, k) => <span key={n}>{k > 0 && ', '}<Link to={`/people?q=${encodeURIComponent(n)}`} className="hover:text-moto-400 hover:underline">{n}</Link></span>)}</dd>
                  </div>
                ) : null}
              </dl>
            ) : null}

            {meta.castFull && meta.castFull.length > 0 && (
              <div className="-mx-4 mt-10 sm:-mx-6 lg:-mx-8">
                <ScrollRow title="Cast" subtitle="Tap someone to see everything they’re in">
                  {meta.castFull.map((c) => (
                    <Link key={c.id ?? c.name} to={c.id ? `/person/${encodeURIComponent(c.id)}` : `/people?q=${encodeURIComponent(c.name)}`} className="group w-24 shrink-0 text-center sm:w-28">
                      <div className="mx-auto h-24 w-24 overflow-hidden rounded-full bg-ink-800 ring-2 ring-white/5 transition group-hover:ring-moto-500 sm:h-28 sm:w-28">
                        {c.photo ? <img src={c.photo} alt="" loading="lazy" className="h-full w-full object-cover" /> : <UserRound className="m-auto h-full w-1/2 text-ink-400" />}
                      </div>
                      <p className="mt-2 truncate text-sm font-semibold group-hover:text-moto-400">{c.name}</p>
                      {c.character && <p className="truncate text-xs text-ink-400">{c.character}</p>}
                    </Link>
                  ))}
                </ScrollRow>
              </div>
            )}

            {isSeries && seasons.length > 0 && (
              <section className="mt-10">
                <div className="mb-4 flex items-center justify-between gap-4">
                  <h2 className="h-section">Episodes</h2>
                  <div className="relative">
                    <select value={season ?? ''} onChange={(e) => setSeason(Number(e.target.value))} className="input w-auto cursor-pointer appearance-none rounded-full py-2 pr-9">
                      {seasons.map((s) => <option key={s} value={s}>{s === 0 ? 'Specials' : `Season ${s}`}</option>)}
                    </select>
                    <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
                  </div>
                </div>
                <ul className="grid gap-2">
                  {episodes.map((v) => {
                    const upcoming = v.released && new Date(v.released).getTime() > now;
                    const active = video?.id === v.id;
                    return (
                      <li key={v.id}>
                        <button onClick={() => { setVideo(v); if (window.innerWidth < 1024) document.getElementById('mobile-streams')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }}
                          className={`flex w-full gap-3 rounded-xl p-2 text-left transition ${active ? 'bg-moto-600/15 ring-1 ring-moto-500/50' : 'hover:bg-white/5'}`}>
                          <div className="relative aspect-video w-32 shrink-0 overflow-hidden rounded-lg bg-ink-800 sm:w-40">
                            {v.thumbnail && <img src={v.thumbnail} alt="" loading="lazy" className="h-full w-full object-cover" />}
                            {progress?.videoId === v.id && progress.duration > 0 && (
                              <div className="absolute inset-x-0 bottom-0 h-1 bg-white/20"><div className="h-full bg-moto-500" style={{ width: `${(progress.position / progress.duration) * 100}%` }} /></div>
                            )}
                          </div>
                          <div className="min-w-0 py-1">
                            <p className="truncate text-sm font-semibold">{freshIds.has(v.id) && <span className="mr-1.5 rounded bg-moto-600 px-1.5 py-0.5 align-middle text-[10px] font-bold">NEW</span>}<span className="text-ink-400">{v.episode}.</span> {v.title}</p>
                            <p className={`text-xs ${upcoming ? 'font-semibold text-moto-400' : 'text-ink-400'}`}>{upcoming ? `Airs ${fmtDate(v.released)}` : fmtDate(v.released)}</p>
                            {v.overview && <p className="mt-1 line-clamp-2 text-xs text-ink-400">{v.overview}</p>}
                          </div>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </section>
            )}
          </div>

          {/* Streams: side panel on desktop, bottom sheet on mobile */}
          <aside className="hidden lg:sticky lg:top-20 lg:block lg:self-start">
            <div className="max-h-[calc(100vh-6rem)] w-full overflow-y-auto rounded-2xl border border-white/10 bg-ink-900/70 p-4 backdrop-blur-xl">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="font-display text-lg font-bold">{video ? `S${video.season} · E${video.episode} streams` : 'Streams'}</h2>
              </div>
              <StreamList streams={listed} loading={streamsLoading} onPlay={play} note={netNote}
                help={isLive ? undefined : { title: meta.name, onTrailer: meta.trailers?.[0] ? () => setTrailer(meta.trailers![0].source) : undefined, onMagnet: play }} />
            </div>
          </aside>
        </div>

      </div>

      {sharing && (
        <ShareSheet title="Share to your story" filename={`ember-${meta.name.replace(/\W+/g, '-').toLowerCase()}.png`}
          text={`${isLive ? 'Watching' : progress ? 'Watching' : 'Can’t wait to watch'} ${meta.name}${video ? ` S${video.season}E${video.episode}` : ''} on Ember 🔴`}
          url={publicLink(meta.id, meta.type)}
          render={() => renderNowWatching({
            title: meta.name, poster: meta.poster, background: meta.background, live: isLive, profileName: profile?.name,
            subtitle: video ? `S${video.season} · E${video.episode} · ${video.title}` : [meta.releaseInfo, meta.genres?.slice(0, 2).join(' · ')].filter(Boolean).join(' · '),
            progress: progress?.duration ? progress.position / progress.duration : undefined,
          })}
          onClose={() => setSharing(false)} />
      )}

      {trailer && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/90 p-4" onClick={() => setTrailer(null)}>
          <div className="aspect-video w-full max-w-5xl overflow-hidden rounded-2xl">
            <iframe src={`https://www.youtube-nocookie.com/embed/${trailer}?autoplay=1`} title="Trailer" allow="autoplay; encrypted-media; picture-in-picture" allowFullScreen className="h-full w-full" />
          </div>
        </div>
      )}
    </div>
  );
}

function DetailSkeleton() {
  return (
    <div className="px-4 pt-24 sm:px-6 lg:px-8">
      <Skeleton className="h-12 w-2/3 max-w-lg" />
      <Skeleton className="mt-4 h-5 w-1/3 max-w-xs" />
      <div className="mt-6 flex gap-3"><Skeleton className="h-12 w-36" /><Skeleton className="h-12 w-32" /></div>
      <Skeleton className="mt-8 h-24 max-w-3xl" />
    </div>
  );
}

