import { forwardRef, useId } from 'react';
import type { LucideIcon, LucideProps } from 'lucide-react';

/**
 * Ember Replay mark: a looping arrow around a play button. Vector redraw of the Replay logo.
 * Shapes are shared with the canvas share card (see lib/storyCard.ts).
 */
export const REPLAY_PATHS = {
  ring: 'M19.79 16.5A9 9 0 1 1 18.36 5.64',
  arrow: 'M21.2 8.3 L14.9 6.9 L20.1 2.2 Z',
  play: 'M9.6 8.1 Q9.6 7.2 10.4 7.7 L15.9 11.3 Q16.6 11.8 15.9 12.3 L10.4 15.9 Q9.6 16.4 9.6 15.5 Z',
};

/** Lucide-compatible icon (uses currentColor), so it can go anywhere a Lucide icon goes. */
export const ReplayIcon = forwardRef<SVGSVGElement, LucideProps>(({ size = 24, strokeWidth = 2.2, className, ...rest }, ref) => (
  <svg ref={ref} xmlns="http://www.w3.org/2000/svg" width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden {...rest}>
    <path d={REPLAY_PATHS.ring} stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" />
    <path d={REPLAY_PATHS.arrow} fill="currentColor" stroke="currentColor" strokeWidth={0.8} strokeLinejoin="round" />
    <path d={REPLAY_PATHS.play} fill="currentColor" />
  </svg>
)) as unknown as LucideIcon;

/** Full-colour Replay logo in Ember red, for headers and the Replay banner. */
export function ReplayLogo({ size = 40, className = '' }: { size?: number; className?: string }) {
  const gid = `moto-replay-${useId().replace(/:/g, '')}`;
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} role="img" aria-label="Ember Replay">
      <defs>
        <linearGradient id={gid} x1="3" y1="3" x2="21" y2="21" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#ff5a68" /><stop offset="1" stopColor="#e5091f" />
        </linearGradient>
      </defs>
      <path d={REPLAY_PATHS.ring} stroke={`url(#${gid})`} strokeWidth={2.4} strokeLinecap="round" />
      <path d={REPLAY_PATHS.arrow} fill={`url(#${gid})`} stroke={`url(#${gid})`} strokeWidth={0.8} strokeLinejoin="round" />
      <path d={REPLAY_PATHS.play} fill={`url(#${gid})`} />
    </svg>
  );
}

// ---------- Award icons (original artwork in Ember's style; not the academies' trademarked logos) ----------

/** A laurel wreath: the universal "award" sign. Gold when won, silver-grey for nominations. */
export function Laurel({ won, size = 18, className = '' }: { won: boolean; size?: number; className?: string }) {
  const c = won ? '#f5c542' : '#a8adb8';
  // Four plump leaves per branch read clearly even at 16px.
  const leaves = [[7.2, 19.2, 48], [4.6, 15.2, 22], [3.9, 10.6, 0], [5.3, 6.1, -24]] as const;
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" className={className} aria-hidden>
      <path d="M9.6 21.6C5.4 20 3 15.8 3.6 10.4M14.4 21.6C18.6 20 21 15.8 20.4 10.4" stroke={c} strokeWidth="1.6" fill="none" strokeLinecap="round" />
      {leaves.map(([x, y, r], i) => (
        <g key={i} fill={c}>
          <ellipse cx={x} cy={y} rx="1.9" ry="3.3" transform={`rotate(${r} ${x} ${y})`} />
          <ellipse cx={24 - x} cy={y} rx="1.9" ry="3.3" transform={`rotate(${-r} ${24 - x} ${y})`} />
        </g>
      ))}
      <path d="M12 7.2l1.5 3.05 3.36.49-2.43 2.37.57 3.35L12 14.88l-3 1.58.57-3.35-2.43-2.37 3.36-.49z" fill={c} opacity={won ? 1 : 0.55} />
    </svg>
  );
}

/** A stylised gold statuette for headline wins (Oscars, Emmys, Globes). Generic figure, not a replica. */
export function Statuette({ size = 18, className = '' }: { size?: number; className?: string }) {
  const gid = `moto-gold-${useId().replace(/:/g, '')}`;
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" className={className} aria-hidden>
      <defs>
        <linearGradient id={gid} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#ffe08a" /><stop offset="0.55" stopColor="#f5c542" /><stop offset="1" stopColor="#b8860b" /></linearGradient>
      </defs>
      <circle cx="12" cy="3.6" r="1.9" fill={`url(#${gid})`} />
      <path d="M9.6 6.4h4.8l-.5 7.2-.9 4.4h-2l-.9-4.4z" fill={`url(#${gid})`} />
      <rect x="8.2" y="18.4" width="7.6" height="1.6" rx=".5" fill={`url(#${gid})`} />
      <rect x="7" y="20.4" width="10" height="2" rx=".6" fill={`url(#${gid})`} />
    </svg>
  );
}
