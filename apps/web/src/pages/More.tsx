import { Link } from 'react-router-dom';
import { CalendarDays, ChevronRight, Puzzle, Settings, Users, UserRoundCog, Library } from 'lucide-react';
import { useActiveProfile } from '../store/profiles';
import { Avatar } from '../components/Avatar';
import { ReplayIcon } from '../components/BrandIcons';

const ITEMS = [
  { to: '/replay', label: 'Replay', desc: 'Your monthly and yearly recap', icon: ReplayIcon, accent: true },
  { to: '/library', label: 'Library', desc: 'Watchlist, favourites, continue watching', icon: Library },
  { to: '/people', label: 'People', desc: 'Actors, actresses and directors', icon: Users },
  { to: '/calendar', label: 'Calendar', desc: 'Upcoming and past releases', icon: CalendarDays },
  { to: '/addons', label: 'Addons', desc: 'Official and community addons', icon: Puzzle },
  { to: '/settings', label: 'Settings', desc: 'Playback, quality, server', icon: Settings },
  { to: '/profiles', label: 'Profiles', desc: 'Switch or manage profiles', icon: UserRoundCog },
];

export default function More() {
  const profile = useActiveProfile();
  return (
    <div className="mx-auto max-w-xl px-4 pt-2">
      {profile && (
        <Link to="/profiles" className="card mb-6 flex items-center gap-4 p-4">
          <Avatar profile={profile} size={56} />
          <div><p className="font-display text-xl font-bold">{profile.name}</p><p className="text-sm text-ink-400">Switch profile</p></div>
        </Link>
      )}
      <ul className="space-y-2">
        {ITEMS.map(({ to, label, desc, icon: Icon, accent }) => (
          <li key={to}>
            <Link to={to} className={`flex items-center gap-4 rounded-2xl p-4 transition ${accent ? 'bg-gradient-to-r from-moto-600 to-moto-800 shadow-glow' : 'bg-white/[.04] hover:bg-white/[.08]'}`}>
              <span className={`grid h-11 w-11 place-items-center rounded-xl ${accent ? 'bg-white/20' : 'bg-moto-600/15 text-moto-500'}`}><Icon className="h-5 w-5" /></span>
              <span className="min-w-0 flex-1"><span className="block font-semibold">{label}</span><span className={`block text-sm ${accent ? 'text-white/80' : 'text-ink-400'}`}>{desc}</span></span>
              <ChevronRight className="h-5 w-5 opacity-60" />
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
