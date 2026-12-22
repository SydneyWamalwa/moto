import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useRef, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type { MetaPreview } from '../lib/types';
import { PosterCard } from './PosterCard';
import { Skeleton } from './Skeleton';

export const CARD_W = 'w-[38vw] sm:w-40 md:w-44 xl:w-48';

export function ScrollRow({ title, subtitle, href, children, action }: { title: ReactNode; subtitle?: string; href?: string; children: ReactNode; action?: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const scroll = (d: number) => ref.current?.scrollBy({ left: d * ref.current.clientWidth * 0.85, behavior: 'smooth' });
  return (
    <section className="group/row relative">
      <div className="mb-3 flex items-end justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <div className="min-w-0">
          <h2 className="h-section truncate">{href ? <Link to={href} state={{ back: true }} className="hover:text-moto-400">{title}</Link> : title}</h2>
          {subtitle && <p className="text-xs text-ink-400">{subtitle}</p>}
        </div>
        <div className="flex items-center gap-2">
          {action}
          {href && <Link to={href} state={{ back: true }} className="text-sm font-medium text-ink-400 hover:text-white">See all</Link>}
        </div>
      </div>
      <div className="relative">
        <button onClick={() => scroll(-1)} aria-label="Scroll left" className="absolute left-1 top-[35%] z-10 hidden h-10 w-10 -translate-y-1/2 place-items-center rounded-full bg-black/70 opacity-0 backdrop-blur transition group-hover/row:opacity-100 md:grid"><ChevronLeft /></button>
        <div ref={ref} className="scroll-row px-4 sm:px-6 lg:px-8">{children}</div>
        <button onClick={() => scroll(1)} aria-label="Scroll right" className="absolute right-1 top-[35%] z-10 hidden h-10 w-10 -translate-y-1/2 place-items-center rounded-full bg-black/70 opacity-0 backdrop-blur transition group-hover/row:opacity-100 md:grid"><ChevronRight /></button>
      </div>
    </section>
  );
}

export function MetaRow({ title, subtitle, metas, loading, href, addonId, action }: { title: ReactNode; subtitle?: string; metas: MetaPreview[]; loading?: boolean; href?: string; addonId?: string; action?: ReactNode }) {
  if (!loading && !metas.length) return null;
  return (
    <ScrollRow title={title} subtitle={subtitle} href={href} action={action}>
      {loading && !metas.length
        ? Array.from({ length: 8 }, (_, i) => <Skeleton key={i} className={`${CARD_W} aspect-[2/3] shrink-0`} />)
        : metas.map((m) => <PosterCard key={`${m.type}:${m.id}`} meta={m} addonId={addonId} className={m.posterShape === 'square' ? 'w-32 sm:w-36' : CARD_W} />)}
    </ScrollRow>
  );
}

export function PosterGrid({ metas, addonId }: { metas: MetaPreview[]; addonId?: string }) {
  const square = metas[0]?.posterShape === 'square';
  return (
    <div className={`grid gap-x-2.5 gap-y-4 sm:gap-x-4 sm:gap-y-5 ${square ? 'grid-cols-3 sm:grid-cols-4 md:grid-cols-6 xl:grid-cols-8 2xl:grid-cols-10' : 'grid-cols-3 sm:grid-cols-4 md:grid-cols-5 xl:grid-cols-6 2xl:grid-cols-8'}`}>
      {metas.map((m) => <PosterCard key={`${m.type}:${m.id}`} meta={m} addonId={addonId} />)}
    </div>
  );
}
