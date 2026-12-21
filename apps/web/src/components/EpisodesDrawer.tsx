import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Play } from 'lucide-react';
import type { Meta, Video } from '../lib/types';

interface Props {
  open: boolean;
  meta: Meta;
  currentId?: string;
  /** Episode ids this profile has watched */
  watched: Set<string>;
  onPick: (v: Video) => void;
  onClose: () => void;
  onOpen: () => void;
  /** Show the pull tab on the right edge (with the rest of the player controls) */
  handle: boolean;
}

const fmtDate = (d?: string) => (d ? new Date(d).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : '');
const aired = (v: Video) => !v.released || new Date(v.released).getTime() < Date.now();

/** In-player list of a show's episodes, sliding in from the right (press E, or the Episodes button). */
export function EpisodesDrawer({ open, meta, currentId, watched, onPick, onClose, onOpen, handle }: Props) {
  const videos = meta.videos ?? [];
  const seasons = useMemo(() => [...new Set(videos.map((v) => v.season ?? 0))].sort((a, b) => (a || 999) - (b || 999)), [videos]);
  const current = videos.find((v) => v.id === currentId);
  const [season, setSeason] = useState(current?.season ?? seasons[0] ?? 1);
  useEffect(() => { if (current?.season !== undefined) setSeason(current.season); }, [current?.season]);
  const episodes = videos.filter((v) => (v.season ?? 0) === season);

  // bring the episode being watched into view when the drawer opens
  const listRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (open) requestAnimationFrame(() => listRef.current?.querySelector('[data-current="true"]')?.scrollIntoView({ block: 'center' }));
  }, [open, season]);

  // swipe left on the tab (touch screens) also pulls the drawer out
  const touchX = useRef<number | null>(null);

  return (
    <>
      <button
        onClick={(e) => { e.stopPropagation(); onOpen(); }}
        onTouchStart={(e) => { touchX.current = e.touches[0].clientX; }}
        onTouchMove={(e) => { if (touchX.current !== null && touchX.current - e.touches[0].clientX > 30) { touchX.current = null; onOpen(); } }}
        aria-label="Show episodes" title="Episodes (e)"
        className={`absolute right-0 top-1/2 z-20 grid h-40 w-10 -translate-y-1/2 place-items-center rounded-l-full border border-r-0 border-white/15 bg-black/30 text-white/80 shadow-xl backdrop-blur-md transition-all duration-300 hover:w-12 hover:bg-black/45 hover:text-white ${handle && !open ? 'translate-x-0 opacity-100' : 'pointer-events-none translate-x-full opacity-0'}`}
      >
        <ChevronLeft className="ml-1 h-6 w-6" />
      </button>
      <div onClick={(e) => { e.stopPropagation(); onClose(); }} className={`absolute inset-0 z-30 transition-opacity duration-300 ${open ? 'opacity-100' : 'pointer-events-none opacity-0'}`} />
      <aside
        aria-label="Episodes" aria-hidden={!open}
        onClick={(e) => e.stopPropagation()}
        className={`absolute bottom-3 right-3 top-3 z-40 flex w-[min(92vw,420px)] flex-col overflow-hidden rounded-3xl border border-white/15 bg-black/25 shadow-2xl backdrop-blur-md [text-shadow:0_1px_3px_rgba(0,0,0,0.8)] transition-transform duration-300 ease-out ${open ? 'translate-x-0' : 'pointer-events-none translate-x-[110%]'}`}
      >
        <div className="relative px-6 pb-3 pt-5">
          <button onClick={onClose} className="btn-icon absolute right-3 top-3 h-9 w-9 bg-transparent" aria-label="Close episodes"><ChevronRight className="h-5 w-5" /></button>
          {meta.logo
            ? <img src={meta.logo} alt={meta.name} className="mx-auto max-h-20 max-w-[70%] object-contain" />
            : <h2 className="pr-8 text-center font-display text-2xl font-extrabold">{meta.name}</h2>}
          <div className="mt-4 flex items-center justify-between text-sm font-semibold">
            <span>{meta.releaseInfo}</span>
            {meta.runtime && <span>{meta.runtime}</span>}
          </div>
          {meta.description && <p className="mt-2 line-clamp-4 text-sm leading-relaxed text-white/90">{meta.description}</p>}
          {seasons.length > 1 && (
            <div className="-mx-1 mt-4 flex gap-2 overflow-x-auto px-1 pb-1">
              {seasons.map((s) => (
                <button key={s} onClick={() => setSeason(s)} className={`chip shrink-0 ${s === season ? 'chip-active' : ''}`}>{s === 0 ? 'Specials' : `Season ${s}`}</button>
              ))}
            </div>
          )}
        </div>
        <div ref={listRef} className="min-h-0 flex-1 space-y-1 overflow-y-auto px-3 pb-4">
          {episodes.map((v) => {
            const isCurrent = v.id === currentId;
            const ok = aired(v);
            return (
              <button
                key={v.id} data-current={isCurrent} disabled={!ok} title={v.title}
                onClick={() => { if (!isCurrent) onPick(v); onClose(); }}
                className={`group flex w-full items-center gap-4 rounded-2xl p-2 text-left transition ${isCurrent ? 'bg-white/15 ring-1 ring-moto-500/70' : 'hover:bg-white/10'} ${ok ? '' : 'cursor-not-allowed opacity-40'}`}
              >
                <div className="relative aspect-video w-36 shrink-0 overflow-hidden rounded-xl bg-white/10">
                  {v.thumbnail && <img src={v.thumbnail} alt="" loading="lazy" onError={(e) => { e.currentTarget.style.display = 'none'; }} className="h-full w-full object-cover" />}
                  {watched.has(v.id) && <span className="absolute right-1.5 top-1.5 grid h-6 w-6 place-items-center rounded-full bg-amber-200 text-ink-950 shadow"><Check className="h-4 w-4" strokeWidth={3} /></span>}
                  {ok && !isCurrent && <span className="absolute inset-0 grid place-items-center bg-black/40 opacity-0 transition group-hover:opacity-100"><Play className="h-7 w-7 fill-white" /></span>}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="line-clamp-2 text-sm font-semibold">{v.episode ?? ''}{v.episode ? '. ' : ''}{v.title || `Episode ${v.episode}`}</p>
                  <p className="mt-1 text-xs text-ink-400">{isCurrent ? <span className="font-semibold text-moto-400">Playing</span> : ok ? fmtDate(v.released) : `Coming ${fmtDate(v.released)}`}</p>
                </div>
              </button>
            );
          })}
        </div>
      </aside>
    </>
  );
}
