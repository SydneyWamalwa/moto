import { useId } from 'react';

/** The Moto logo: a flame with a play button at its heart ("moto" means fire in Swahili). */
export const FLAME_PATH = 'M50 4 C47 17 37 22 34 32 C31 39 33 45 36 49 C29 47 25 41 24 34 C14 44 9 55 10 67 C11 83 25 95 42 97 C61 100 78 91 85 76 C92 61 86 45 76 33 C75 44 70 49 64 52 C65 39 59 20 50 4 Z M43 39 L70 55 L43 71 Z';

export function MotoMark({ size = 32, className = '' }: { size?: number; className?: string }) {
  // Unique per instance: a hidden copy (e.g. the desktop sidebar on phones) must not own the gradient.
  const gid = `moto-mark-${useId().replace(/:/g, '')}`;
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" className={className} role="img" aria-label="Moto">
      <defs>
        <linearGradient id={gid} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#FF5A68" /><stop offset=".55" stopColor="#E5091F" /><stop offset="1" stopColor="#A0000F" />
        </linearGradient>
      </defs>
      <rect width="100" height="100" rx="23" fill={`url(#${gid})`} />
      <g transform="translate(17 17) scale(.66)"><path fillRule="evenodd" fill="#fff" d={FLAME_PATH} /></g>
    </svg>
  );
}

export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <span className="inline-flex select-none items-center gap-2">
      <MotoMark size={34} className="shrink-0 drop-shadow-[0_6px_18px_rgba(229,9,31,.45)]" />
      {!compact && <span className="font-display text-[22px] font-extrabold tracking-[-0.04em]">moto</span>}
    </span>
  );
}

/**
 * Loading indicator: the Moto logo fills up from the bottom.
 * Pass `progress` (0–1) to show real progress; leave it out for a looping fill.
 */
export function MotoLoader({ size = 84, progress, className = '' }: { size?: number; progress?: number; className?: string }) {
  const id = useId().replace(/:/g, '');
  const p = progress === undefined ? undefined : Math.max(0.06, Math.min(1, progress));
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" className={`moto-glow ${className}`} role="progressbar"
      aria-label="Loading" aria-valuemin={0} aria-valuemax={100} aria-valuenow={p === undefined ? undefined : Math.round(p * 100)}>
      <defs>
        <linearGradient id={`g${id}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#FF5A68" /><stop offset=".55" stopColor="#E5091F" /><stop offset="1" stopColor="#A0000F" />
        </linearGradient>
        <clipPath id={`c${id}`}>
          <rect width="100" height="100" className={p === undefined ? 'moto-fill-loop' : 'moto-fill'} style={p === undefined ? undefined : { transform: `scaleY(${p})` }} />
        </clipPath>
      </defs>
      {/* empty logo */}
      <rect width="100" height="100" rx="23" fill="#ffffff14" />
      <g transform="translate(17 17) scale(.66)"><path fillRule="evenodd" fill="#ffffff30" d={FLAME_PATH} /></g>
      {/* filled part */}
      <g clipPath={`url(#c${id})`}>
        <rect width="100" height="100" rx="23" fill={`url(#g${id})`} />
        <g transform="translate(17 17) scale(.66)"><path fillRule="evenodd" fill="#fff" d={FLAME_PATH} /></g>
      </g>
    </svg>
  );
}
