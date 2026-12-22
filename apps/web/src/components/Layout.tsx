import { NavLink, Outlet, useNavigate, useLocation } from 'react-router-dom';
import { Home, Compass, Tv, Library, CalendarDays, Puzzle, Settings, Search, Users, Menu, HeartHandshake, Keyboard, X, LogOut, FolderOpen } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { Logo } from './Logo';
import { useActiveProfile } from '../store/profiles';
import { Avatar } from './Avatar';
import { featuredReplay } from '../lib/replay';
import { BackButton } from './BackButton';
import { ReplayIcon } from './BrandIcons';
import { NotificationBell } from './NotificationBell';
import { useEpisodeWatcher } from '../hooks/useEpisodeWatcher';
import { useShortcuts } from '../hooks/useShortcuts';
import { useShortcutsHelp } from './ShortcutsHelp';
import { useAuth } from '../store/auth';
import { signOut } from '../lib/sync';
import { UpdatePrompt } from './UpdatePrompt';

const NAV = [
  { to: '/', label: 'Home', icon: Home, end: true },
  { to: '/discover', label: 'Discover', icon: Compass },
  { to: '/live', label: 'Live TV', icon: Tv },
  { to: '/friends', label: 'Friends', icon: HeartHandshake },
  { to: '/people', label: 'People', icon: Users },
  { to: '/library', label: 'Library', icon: Library },
  { to: '/calendar', label: 'Calendar', icon: CalendarDays },
  { to: '/replay', label: 'Replay', icon: ReplayIcon },
  { to: '/addons', label: 'Addons', icon: Puzzle },
  { to: '/open', label: 'Open file', icon: FolderOpen },
  { to: '/settings', label: 'Settings', icon: Settings },
];
const MOBILE_NAV_BASE = NAV.filter((n) => ['/', '/discover', '/live', '/friends'].includes(n.to));

export function Layout() {
  const profile = useActiveProfile();
  // Replay is in the sidebar only while a recap is being promoted (month end / year end, after real watching)
  const replayLive = Boolean(profile && featuredReplay(profile.watchLog ?? {}));
  const navItems = NAV.filter((n) => n.to !== '/replay' || replayLive);
  const MOBILE_NAV = MOBILE_NAV_BASE;
  const nav = useNavigate();
  const loc = useLocation();
  const [q, setQ] = useState('');
  const [scrolled, setScrolled] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const account = useAuth((s) => s.user);
  useEffect(() => { setDrawer(false); }, [loc.pathname]);
  useEffect(() => {
    if (!drawer) return;
    // capture + stop, so Esc only closes the menu (and doesn't also trigger a page's "go back")
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopImmediatePropagation(); setDrawer(false); } };
    window.addEventListener('keydown', esc, true);
    document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', esc, true); document.body.style.overflow = ''; };
  }, [drawer]);

  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 8);
    window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, []);
  useEffect(() => { window.scrollTo(0, 0); }, [loc.pathname]);

  useEpisodeWatcher();
  const openHelp = useShortcutsHelp((s) => s.set);
  const go = (to: string) => () => nav(to);
  useShortcuts({
    '/': () => document.getElementById('moto-search')?.focus(),
    '?': () => openHelp(true),
    'g h': go('/'), 'g d': go('/discover'), 'g l': go('/live'), 'g f': go('/friends'), 'g p': go('/people'),
    m: () => setDrawer((d) => !d),
    'g b': go('/library'), 'g c': go('/calendar'), 'g r': go('/replay'), 'g s': go('/settings'),
  });

  const submit = (e: FormEvent) => { e.preventDefault(); if (q.trim()) nav(`/search?q=${encodeURIComponent(q.trim())}`); };

  return (
    <div className="min-h-screen lg:pl-20">
      {/* Desktop / tablet: slim icon rail; the full menu opens as a drawer */}
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-20 flex-col items-center border-r border-white/5 bg-ink-950/95 py-4 backdrop-blur lg:flex">
        <button onClick={() => setDrawer(true)} className="btn-icon mb-4 h-11 w-11" aria-label="Open menu" title="Menu (m)"><Menu className="h-5 w-5" /></button>
        <NavLink to="/" className="mb-6"><Logo compact /></NavLink>
        <nav className="flex flex-1 flex-col gap-1">
          {navItems.map(({ to, label, icon: Icon, end }) => (
            <NavLink key={to} to={to} end={end} title={label} aria-label={label}
              className={({ isActive }) => `grid h-11 w-11 place-items-center rounded-xl transition ${isActive ? 'bg-moto-600/15 text-moto-500' : 'text-ink-400 hover:bg-white/5 hover:text-white'}`}>
              <Icon className="h-5 w-5" />
            </NavLink>
          ))}
        </nav>
        {profile && <button onClick={() => nav('/profiles')} title="Switch profile" className="rounded-full"><Avatar profile={profile} size={36} /></button>}
      </aside>

      {/* Drawer */}
      <div className={`fixed inset-0 z-[60] bg-black/60 backdrop-blur-sm transition-opacity duration-300 ${drawer ? 'opacity-100' : 'pointer-events-none opacity-0'}`} onClick={() => setDrawer(false)} aria-hidden />
      <aside role="dialog" aria-modal="true" aria-label="Menu"
        className={`safe-top safe-bottom fixed inset-y-0 left-0 z-[61] flex w-[min(20rem,85vw)] flex-col border-r border-white/10 bg-ink-900/98 px-3 py-4 shadow-2xl backdrop-blur-xl transition-[transform,visibility] duration-300 ease-out ${drawer ? 'visible translate-x-0' : 'invisible -translate-x-full'}`}>
        <div className="mb-6 flex items-center justify-between px-2">
          <NavLink to="/"><Logo /></NavLink>
          <button onClick={() => setDrawer(false)} className="btn-icon h-10 w-10" aria-label="Close menu"><X className="h-5 w-5" /></button>
        </div>
        <nav className="flex flex-1 flex-col gap-1 overflow-y-auto">
          {navItems.map(({ to, label, icon: Icon, end }) => (
            <NavLink key={to} to={to} end={end}
              className={({ isActive }) => `flex items-center gap-3 rounded-xl px-3 py-3 text-[15px] font-medium transition ${isActive ? 'bg-moto-600/15 text-white' : 'text-ink-300 hover:bg-white/5 hover:text-white'}`}>
              {({ isActive }) => (<>
                <Icon className={`h-5 w-5 shrink-0 ${isActive ? 'text-moto-500' : ''}`} />
                {label}
                {isActive && <span className="ml-auto h-1.5 w-1.5 rounded-full bg-moto-500" />}
              </>)}
            </NavLink>
          ))}
        </nav>
        <button onClick={() => { setDrawer(false); openHelp(true); }} className="mb-2 hidden items-center gap-3 rounded-xl px-3 py-2 text-sm text-ink-400 hover:bg-white/5 hover:text-white lg:flex">
          <Keyboard className="h-5 w-5 shrink-0" />Shortcuts<kbd className="ml-auto rounded bg-white/10 px-1.5 text-xs">?</kbd>
        </button>
        {profile && (
          <button onClick={() => nav('/profiles')} className="flex items-center gap-3 rounded-xl p-2 text-left hover:bg-white/5">
            <Avatar profile={profile} size={40} />
            <span className="min-w-0">
              <span className="block truncate text-sm font-semibold">{profile.name}</span>
              <span className="block text-xs text-ink-400">Switch profile</span>
            </span>
          </button>
        )}
        {account && (
          <button onClick={() => void signOut()} className="mt-1 flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm text-ink-400 hover:bg-white/5 hover:text-white">
            <LogOut className="h-5 w-5 shrink-0" />Sign out <span className="ml-auto truncate text-xs">@{account.username}</span>
          </button>
        )}
      </aside>

      {/* Top bar */}
      <header className={`safe-top sticky top-0 z-30 transition ${scrolled ? 'bg-ink-950/85 backdrop-blur-xl border-b border-white/5' : 'bg-gradient-to-b from-ink-950/80 to-transparent'}`}>
        <div className="flex h-16 items-center gap-3 px-4 sm:px-6 lg:px-8">
          <button onClick={() => setDrawer(true)} className="btn-icon -ml-1 hidden h-10 w-10 shrink-0 sm:inline-flex lg:hidden" aria-label="Open menu"><Menu className="h-5 w-5" /></button>
          <NavLink to="/" className="lg:hidden"><Logo /></NavLink>
          <NavLink to="/search" className="btn-icon ml-auto h-10 w-10 shrink-0 sm:hidden" aria-label="Search"><Search className="h-5 w-5" /></NavLink>
          <form onSubmit={submit} className="relative ml-auto hidden w-full max-w-md sm:block lg:ml-0">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 z-10 h-4 w-4 -translate-y-1/2 text-ink-400" />
            <input value={q} onChange={(e) => setQ(e.target.value)} id="moto-search" placeholder="Search movies, shows, channels…  ( / )" aria-label="Search"
              onKeyDown={(e) => { if (e.key === 'Escape') (e.target as HTMLInputElement).blur(); }}
              className="input rounded-full bg-white/5 pl-10 backdrop-blur" />
          </form>
          <span className="lg:ml-auto"><NotificationBell /></span>
          <NavLink to="/addons" className="btn-icon hidden sm:inline-flex lg:hidden" title="Addons"><Puzzle className="h-5 w-5" /></NavLink>
          {profile && <button onClick={() => nav('/profiles')} className="shrink-0 lg:hidden"><Avatar profile={profile} size={34} /></button>}
        </div>
      </header>

      <UpdatePrompt />
      <main className="pb-28 lg:pb-12">
        {/* opened from a row's "See all": offer the way back */}
        {(loc.state as { back?: boolean } | null)?.back && <div className="px-4 pb-3 pt-1 sm:px-6 lg:px-8"><BackButton /></div>}
        <Outlet />
      </main>

      {/* Mobile bottom tabs */}
      <nav className="safe-bottom fixed inset-x-0 bottom-0 z-40 border-t border-white/5 bg-ink-950/90 backdrop-blur-xl lg:hidden">
        <div className="mx-auto grid max-w-lg grid-cols-5">
          {MOBILE_NAV.map(({ to, label, icon: Icon, end }) => (
            <NavLink key={to} to={to} end={end} className={({ isActive }) => `flex flex-col items-center gap-1 py-2.5 text-[11px] font-medium ${isActive ? 'text-white' : 'text-ink-400'}`}>
              {({ isActive }) => (<>
                <span className={`grid h-7 w-12 place-items-center rounded-full transition ${isActive ? 'bg-moto-600/20' : ''}`}><Icon className={`h-5 w-5 ${isActive ? 'text-moto-500' : ''}`} /></span>
                {label}
              </>)}
            </NavLink>
          ))}
          <button onClick={() => setDrawer(true)} aria-label="Open menu" className={`flex flex-col items-center gap-1 py-2.5 text-[11px] font-medium ${drawer ? 'text-white' : 'text-ink-400'}`}>
            <span className="grid h-7 w-12 place-items-center rounded-full"><Menu className="h-5 w-5" /></span>
            Menu
          </button>
        </div>
      </nav>
    </div>
  );
}
