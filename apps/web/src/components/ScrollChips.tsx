import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

/** A horizontally scrolling row of chips with arrow buttons on both sides when there's more to see. */
export function ScrollChips({ children, className = '' }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ left: false, right: false });

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => setEdges({ left: el.scrollLeft > 4, right: el.scrollLeft + el.clientWidth < el.scrollWidth - 4 });
    update();
    el.addEventListener('scroll', update, { passive: true });
    const ro = new ResizeObserver(update);
    ro.observe(el);
    const mo = new MutationObserver(update);
    mo.observe(el, { childList: true, subtree: true });
    return () => { el.removeEventListener('scroll', update); ro.disconnect(); mo.disconnect(); };
  }, []);

  const scroll = (dir: -1 | 1) => ref.current?.scrollBy({ left: dir * ref.current.clientWidth * 0.75, behavior: 'smooth' });
  const arrow = 'absolute top-0 z-10 grid h-9 w-9 place-items-center rounded-full bg-ink-800/95 text-white shadow-lg ring-1 ring-white/15 transition hover:bg-moto-600';

  return (
    <div className={`relative ${className}`}>
      {edges.left && <>
        <div className="pointer-events-none absolute inset-y-0 left-0 z-[5] w-16 bg-gradient-to-r from-ink-950 to-transparent" />
        <button onClick={() => scroll(-1)} className={`${arrow} left-0`} aria-label="Scroll left"><ChevronLeft className="h-5 w-5" /></button>
      </>}
      <div ref={ref} className="scroll-row">{children}</div>
      {edges.right && <>
        <div className="pointer-events-none absolute inset-y-0 right-0 z-[5] w-16 bg-gradient-to-l from-ink-950 to-transparent" />
        <button onClick={() => scroll(1)} className={`${arrow} right-0`} aria-label="Scroll right"><ChevronRight className="h-5 w-5" /></button>
      </>}
    </div>
  );
}
