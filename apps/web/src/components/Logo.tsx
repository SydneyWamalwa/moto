/** Wordmark placeholder until the final Moto logo is ready — swap this component out. */
export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2 select-none">
      <span className="grid h-8 w-8 place-items-center rounded-[10px] bg-gradient-to-br from-moto-400 to-moto-700 shadow-glow">
        <svg viewBox="0 0 24 24" className="h-4 w-4 fill-white"><path d="M8 5.5c-.6-.4-1.4 0-1.4.8v11.4c0 .8.8 1.2 1.4.8l9.4-5.7c.6-.4.6-1.2 0-1.6z" /></svg>
      </span>
      {!compact && <span className="font-display text-xl font-extrabold tracking-tight">moto</span>}
    </span>
  );
}
