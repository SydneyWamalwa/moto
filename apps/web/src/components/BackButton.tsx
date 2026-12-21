import { ArrowLeft } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

/** Goes back to where you came from, or to `fallback` if this page was opened directly (e.g. from a shared link). */
export function BackButton({ fallback = '/', className = '' }: { fallback?: string; className?: string }) {
  const nav = useNavigate();
  const canGoBack = (window.history.state as { idx?: number } | null)?.idx ?? 0;
  return (
    <button onClick={() => (canGoBack > 0 ? nav(-1) : nav(fallback))} aria-label="Back" title="Back (Esc)"
      className={`inline-flex items-center gap-1.5 rounded-full bg-black/40 py-2 pl-2.5 pr-4 text-sm font-semibold text-white ring-1 ring-white/10 backdrop-blur-md transition hover:bg-white/15 ${className}`}>
      <ArrowLeft className="h-4 w-4" /> Back
    </button>
  );
}
