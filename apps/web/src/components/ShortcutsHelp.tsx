import { X } from 'lucide-react';
import { create } from 'zustand';

export const useShortcutsHelp = create<{ open: boolean; set: (v: boolean) => void }>((set) => ({ open: false, set: (open) => set({ open }) }));

const GROUPS: { title: string; keys: [string, string][] }[] = [
  { title: 'Anywhere', keys: [['/', 'Search'], ['?', 'Show this help'], ['m', 'Open / close the menu'], ['g h', 'Go home'], ['g d', 'Discover'], ['g l', 'Live TV'], ['g f', 'Friends'], ['g p', 'People'], ['g b', 'Library'], ['g c', 'Calendar'], ['g r', 'Replay'], ['g s', 'Settings'], ['Esc', 'Close / go back']] },
  { title: 'Title page', keys: [['Enter', 'Play'], ['w', 'Add to watchlist'], ['f', 'Favourite'], ['t', 'Trailer'], ['s', 'Share'], ['n / p', 'Next / previous episode']] },
  { title: 'Player', keys: [['Space / k', 'Play / pause'], ['← / j', 'Back 10 s'], ['→ / l', 'Forward 10 s'], ['↑ / ↓', 'Volume'], ['m', 'Mute'], ['f', 'Fullscreen'], ['0–9', 'Jump to 0–90 %'], ['< / >', 'Slower / faster'], ['c', 'Subtitles on / off'], ['[ / ]', 'Subtitle delay −/+ 0.1 s'], ['n', 'Next episode'], ['e', 'Episodes'], ['p', 'Picture-in-picture'], ['s', 'Share'], ['i', 'Stream stats']] },
  { title: 'Replay', keys: [['← / →', 'Previous / next'], ['Space', 'Pause']] },
];

export function ShortcutsHelp() {
  const { open, set } = useShortcutsHelp();
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[70] grid place-items-center bg-black/70 p-4 backdrop-blur-sm" onClick={(e) => e.target === e.currentTarget && set(false)}>
      <div className="max-h-[88vh] w-full max-w-3xl overflow-y-auto rounded-3xl border border-white/10 bg-ink-900 p-6 animate-fadeUp">
        <div className="mb-5 flex items-center justify-between">
          <h2 className="font-display text-2xl font-bold">Keyboard shortcuts</h2>
          <button onClick={() => set(false)} className="btn-icon h-9 w-9" aria-label="Close"><X className="h-4 w-4" /></button>
        </div>
        <div className="grid gap-6 sm:grid-cols-2">
          {GROUPS.map((g) => (
            <section key={g.title}>
              <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-moto-400">{g.title}</h3>
              <dl className="space-y-1.5">
                {g.keys.map(([k, d]) => (
                  <div key={k} className="flex items-center justify-between gap-4 text-sm">
                    <dt className="text-ink-300">{d}</dt>
                    <dd className="flex shrink-0 gap-1">{k.split(' ').map((p, i) => <kbd key={i} className={p === '/' && k.length > 1 ? 'px-0.5 text-ink-400' : 'min-w-[1.75rem] rounded-md border border-white/15 bg-white/5 px-1.5 py-0.5 text-center font-mono text-xs'}>{p}</kbd>)}</dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
