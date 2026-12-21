import { useEffect, useRef } from 'react';

type Handler = (e: KeyboardEvent) => void;

const typing = (e: KeyboardEvent) => {
  const t = e.target as HTMLElement | null;
  return !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);
};

// Shared across every useShortcuts listener so a page's single-key shortcut ("p")
// doesn't also fire as the second half of a global sequence ("g p").
let lastPrefix: { key: string; at: number } | null = null;
const PREFIXES = new Set(['g']);

/**
 * Register keyboard shortcuts while a component is mounted.
 * Keys are matched on `event.key` (case-insensitive for letters); sequences like "g h" are supported.
 * Shortcuts never fire while typing in a field, or with Ctrl/Cmd/Alt held (browser shortcuts win).
 */
export function useShortcuts(map: Record<string, Handler>, enabled = true) {
  const ref = useRef(map);
  ref.current = map;
  const pending = useRef<{ key: string; at: number } | null>(null);

  useEffect(() => {
    if (!enabled) return;
    const onKey = (e: KeyboardEvent) => {
      if (typing(e) || e.ctrlKey || e.metaKey || e.altKey) return;
      const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      const keyRaw = e.key; // for "?" "<" ">"
      // Enter/Space on a focused button or link should click it, not trigger a shortcut.
      if ((key === 'Enter' || key === ' ') && (e.target as HTMLElement | null)?.closest?.('button,a,[role="button"]')) return;
      const inSequence = lastPrefix && lastPrefix.key !== key && Date.now() - lastPrefix.at < 1200;
      if (PREFIXES.has(key)) lastPrefix = { key, at: Date.now() };
      else if (inSequence) setTimeout(() => { lastPrefix = null; }, 0);
      // two-key sequences, e.g. "g h"
      if (pending.current && Date.now() - pending.current.at < 1200) {
        const seq = `${pending.current.key} ${key}`;
        pending.current = null;
        if (ref.current[seq]) { e.preventDefault(); ref.current[seq](e); return; }
      }
      if (Object.keys(ref.current).some((k) => k.startsWith(`${key} `))) { pending.current = { key, at: Date.now() }; return; }
      if (inSequence) return;
      const h = ref.current[keyRaw] ?? ref.current[key];
      if (h) { e.preventDefault(); h(e); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [enabled]);
}
