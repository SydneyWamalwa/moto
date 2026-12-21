import { useMemo, useState } from 'react';
import { Magnet, Globe, Radio, Users, HardDrive, Play, Loader2, ExternalLink, Youtube, Puzzle } from 'lucide-react';
import { Link } from 'react-router-dom';
import { providerUrl, parseMagnet } from '../lib/providers';
import type { SourcedStream } from '../lib/addons';
import { QUALITY_ORDER, qualityOf, isTorrent, streamHints, formatBytes } from '../lib/streams';
import type { Quality } from '../lib/types';

const Q_STYLE: Partial<Record<Quality, string>> = {
  '4K': 'bg-gradient-to-r from-amber-400 to-yellow-200 text-black',
  '1080p': 'bg-moto-600 text-white',
  '720p': 'bg-white/90 text-black',
  Live: 'bg-moto-600 text-white',
};

export function QualityBadge({ q }: { q: Quality }) {
  return <span className={`inline-flex min-w-[3.25rem] justify-center rounded-md px-1.5 py-0.5 text-[11px] font-extrabold tracking-wide ${Q_STYLE[q] ?? 'bg-white/15 text-white'}`}>{q === 'Unknown' ? 'AUTO' : q}</span>;
}

export interface NoStreamsHelp {
  title: string;
  providers?: { name: string; logo?: string }[];
  onTrailer?: () => void;
  onMagnet: (s: SourcedStream) => void;
}

export function StreamList({ streams, loading, onPlay, help }: { streams: SourcedStream[]; loading: boolean; onPlay: (s: SourcedStream) => void; help?: NoStreamsHelp }) {
  const [filter, setFilter] = useState<Quality | 'All'>('All');
  const counts = useMemo(() => {
    const c = new Map<Quality, number>();
    for (const s of streams) c.set(qualityOf(s), (c.get(qualityOf(s)) ?? 0) + 1);
    return c;
  }, [streams]);
  const available = QUALITY_ORDER.filter((q) => counts.has(q));
  const shown = streams.filter((s) => filter === 'All' || qualityOf(s) === filter);

  return (
    <div>
      {available.length > 1 && (
        <div className="scroll-row mb-3">
          <button onClick={() => setFilter('All')} className={`chip ${filter === 'All' ? 'chip-active' : ''}`}>All <span className="text-ink-400">{streams.length}</span></button>
          {available.map((q) => (
            <button key={q} onClick={() => setFilter(q)} className={`chip ${filter === q ? 'chip-active' : ''}`}>{q === 'Unknown' ? 'Other' : q} <span className="text-ink-400">{counts.get(q)}</span></button>
          ))}
        </div>
      )}
      <ul className="space-y-2">
        {shown.map((s, i) => {
          const q = qualityOf(s);
          const { seeders, bytes } = streamHints(s);
          const p2p = isTorrent(s);
          const live = q === 'Live' || /\.m3u8/i.test(s.url ?? '');
          const external = !s.url && !s.infoHash && !s.torrentUrl && s.externalUrl;
          const lines = (s.title ?? s.description ?? '').split('\n').filter(Boolean);
          return (
            <li key={i}>
              <button onClick={() => (external ? window.open(s.externalUrl, '_blank', 'noopener') : onPlay(s))}
                className="group flex w-full items-center gap-3 rounded-xl border border-white/5 bg-white/[.03] p-3 text-left transition hover:border-moto-500/50 hover:bg-white/[.06]">
                <div className="flex w-16 shrink-0 flex-col items-center gap-1.5">
                  <QualityBadge q={q} />
                  <span className="flex items-center gap-1 text-[10px] font-semibold uppercase text-ink-400">
                    {p2p ? <><Magnet className="h-3 w-3" />P2P</> : live ? <><Radio className="h-3 w-3" />Live</> : <><Globe className="h-3 w-3" />{external ? 'Web' : 'Direct'}</>}
                  </span>
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold">{lines[0] ?? s.name?.replace(/\n/g, ' ') ?? 'Stream'}</p>
                  {lines.slice(1, 3).map((l, j) => <p key={j} className="truncate text-xs text-ink-400">{l}</p>)}
                  <p className="mt-1 flex flex-wrap items-center gap-3 text-[11px] text-ink-400">
                    <span className="text-ink-300">{s.addonName}</span>
                    {seeders !== undefined && <span className="inline-flex items-center gap-1"><Users className="h-3 w-3" />{seeders}</span>}
                    {bytes !== undefined && <span className="inline-flex items-center gap-1"><HardDrive className="h-3 w-3" />{formatBytes(bytes)}</span>}
                  </p>
                </div>
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-white/10 transition group-hover:bg-moto-600"><Play className="h-4 w-4 fill-white" /></span>
              </button>
            </li>
          );
        })}
      </ul>
      {loading && <p className="flex items-center gap-2 py-4 text-sm text-ink-400"><Loader2 className="h-4 w-4 animate-spin" /> Asking your addons for streams…</p>}
      {!loading && !streams.length && (help ? <NoStreams help={help} /> : (
        <p className="rounded-xl border border-dashed border-white/10 p-6 text-center text-sm text-ink-400">
          No streams found. Add a stream addon on the <Link to="/addons" className="text-moto-400 underline">Addons</Link> page.
        </p>
      ))}
    </div>
  );
}

/** Shown when no addon has a stream: legal places to watch, the trailer, a magnet link, or more addons. */
function NoStreams({ help }: { help: NoStreamsHelp }) {
  const [magnet, setMagnet] = useState('');
  const parsed = parseMagnet(magnet);
  const services = (help.providers ?? []).map((p) => ({ ...p, url: providerUrl(p.name, help.title) })).filter((p) => p.url);

  return (
    <div className="space-y-4 rounded-xl border border-dashed border-white/10 p-4 text-sm">
      <p className="text-ink-300">None of your addons has a stream for this yet. You can still:</p>

      {services.length > 0 && (
        <div className="space-y-2">
          {services.map((p) => (
            <a key={p.name} href={p.url} target="_blank" rel="noopener noreferrer"
              className="flex items-center gap-3 rounded-xl bg-white/[.04] p-3 font-semibold transition hover:bg-white/[.08]">
              {p.logo ? <img src={p.logo} alt="" className="h-7 w-7 rounded-lg" /> : <span className="grid h-7 w-7 place-items-center rounded-lg bg-moto-600 text-xs font-extrabold">{p.name[0]}</span>}
              Watch on {p.name}<ExternalLink className="ml-auto h-4 w-4 text-ink-400" />
            </a>
          ))}
        </div>
      )}

      {help.onTrailer && (
        <button onClick={help.onTrailer} className="flex w-full items-center gap-3 rounded-xl bg-white/[.04] p-3 text-left font-semibold transition hover:bg-white/[.08]">
          <Youtube className="h-5 w-5 text-moto-400" /> Watch the trailer
        </button>
      )}

      <form onSubmit={(e) => {
        e.preventDefault();
        if (parsed) help.onMagnet({ infoHash: parsed.infoHash, sources: parsed.sources.length ? parsed.sources : undefined, title: help.title, name: 'Magnet', addonName: 'Your magnet link', addonId: 'magnet' } as SourcedStream);
      }} className="space-y-2">
        <label className="flex items-center gap-2 font-semibold"><Magnet className="h-4 w-4 text-moto-400" /> Have a magnet link for it?</label>
        <div className="flex gap-2">
          <input value={magnet} onChange={(e) => setMagnet(e.target.value)} placeholder="magnet:?xt=urn:btih:…" className="input min-w-0 flex-1" />
          <button className="btn-primary px-4" disabled={!parsed}>Play</button>
        </div>
      </form>

      <Link to="/addons" className="flex items-center gap-3 rounded-xl bg-white/[.04] p-3 font-semibold transition hover:bg-white/[.08]">
        <Puzzle className="h-5 w-5 text-moto-400" /> Add a stream addon
        <span className="ml-auto text-xs font-normal text-ink-400">community addons by URL</span>
      </Link>
    </div>
  );
}
