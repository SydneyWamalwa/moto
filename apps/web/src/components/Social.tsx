import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Check, Loader2, UserPlus } from 'lucide-react';
import { api, timeAgo, type Ranked, type SocialItem } from '../lib/social';
import type { SocialUser } from '../store/social';
import { useSocial } from '../store/social';
import { useActiveProfile } from '../store/profiles';
import { Avatar } from './Avatar';
import { titleHref } from './PosterCard';

export function UserAvatar({ user, size = 40 }: { user: Pick<SocialUser, 'avatar' | 'color'>; size?: number }) {
  return <Avatar profile={user} size={size} />;
}

export function UserLink({ user, sub }: { user: SocialUser; sub?: string }) {
  return (
    <Link to={`/u/${user.username}`} className="flex min-w-0 items-center gap-3 hover:opacity-90">
      <UserAvatar user={user} size={40} />
      <span className="min-w-0">
        <span className="block truncate text-sm font-semibold">{user.displayName}</span>
        <span className="block truncate text-xs text-ink-400">@{user.username}{sub ? ` · ${sub}` : ''}</span>
      </span>
    </Link>
  );
}

export function FollowButton({ username, initial, small, onChange }: { username: string; initial: boolean; small?: boolean; onChange?: (v: boolean) => void }) {
  const [following, setFollowing] = useState(initial);
  const [busy, setBusy] = useState(false);
  const toggle = async () => {
    setBusy(true);
    try { following ? await api.unfollow(username) : await api.follow(username); setFollowing(!following); onChange?.(!following); } finally { setBusy(false); }
  };
  return (
    <button onClick={() => void toggle()} disabled={busy} className={`${following ? 'btn-ghost' : 'btn-primary'} ${small ? 'px-3 py-1.5 text-xs' : ''}`}>
      {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : following ? <Check className="h-4 w-4" /> : <UserPlus className="h-4 w-4" />}
      {following ? 'Following' : 'Follow'}
    </button>
  );
}

export function LiveDot() {
  return <span className="relative inline-flex h-2.5 w-2.5"><span className="absolute inset-0 animate-ping rounded-full bg-moto-500 opacity-75" /><span className="relative h-2.5 w-2.5 rounded-full bg-moto-500" /></span>;
}

/** A friend watching something right now. */
export function WatchingNowCard({ user, item }: { user: SocialUser; item: SocialItem }) {
  const pct = item.duration ? Math.min(100, ((item.position ?? 0) / item.duration) * 100) : 0;
  return (
    <div className="w-64 shrink-0 overflow-hidden rounded-2xl border border-white/5 bg-ink-850 sm:w-72">
      <Link to={titleHref({ id: item.id, type: item.type })} className="relative block aspect-video bg-ink-800">
        {(item.background || item.poster) && <img src={(item.background || item.poster)!} alt="" className="h-full w-full object-cover" />}
        <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/20" />
        <span className="absolute left-3 top-3 inline-flex items-center gap-1.5 rounded-full bg-black/60 px-2.5 py-1 text-[11px] font-bold backdrop-blur"><LiveDot />WATCHING NOW</span>
        <div className="absolute inset-x-3 bottom-3">
          <p className="truncate font-display font-bold">{item.name}</p>
          {item.episodeLabel && <p className="truncate text-xs text-ink-300">{item.episodeLabel}</p>}
          {pct > 0 && item.type !== 'tv' && <div className="mt-2 h-1 overflow-hidden rounded-full bg-white/20"><div className="h-full bg-moto-500" style={{ width: `${pct}%` }} /></div>}
        </div>
      </Link>
      <div className="p-3"><UserLink user={user} sub={item.startedAt ? `started ${timeAgo(item.startedAt)}` : undefined} /></div>
    </div>
  );
}

export function ActivityRow({ user, item }: { user: SocialUser; item: SocialItem }) {
  const mins = Math.round((item.seconds ?? 0) / 60);
  return (
    <li className="flex items-center gap-3 rounded-2xl p-2 transition hover:bg-white/[.04]">
      <Link to={`/u/${user.username}`}><UserAvatar user={user} size={40} /></Link>
      <div className="min-w-0 flex-1 text-sm">
        <p className="line-clamp-2">
          <Link to={`/u/${user.username}`} className="font-semibold hover:underline">{user.displayName}</Link>
          <span className="text-ink-400"> watched </span>
          <Link to={titleHref({ id: item.id, type: item.type })} className="font-semibold hover:text-moto-400">{item.name}</Link>
          {item.episodeLabel && <span className="text-ink-400"> · {item.episodeLabel}</span>}
        </p>
        <p className="text-xs text-ink-400">{mins ? `${mins >= 60 ? `${Math.round(mins / 60)}h` : `${mins}m`} · ` : ''}{item.at ? timeAgo(item.at) : ''}</p>
      </div>
      <Link to={titleHref({ id: item.id, type: item.type })} className="h-16 w-11 shrink-0 overflow-hidden rounded-md bg-ink-800">
        {item.poster && <img src={item.poster} alt="" loading="lazy" className="h-full w-full object-cover" />}
      </Link>
    </li>
  );
}

export function RankingList({ items, scope }: { items: Ranked[]; scope: 'friends' | 'global' }) {
  return (
    <ol className="space-y-2">
      {items.map((r) => (
        <li key={r.id}>
          <Link to={titleHref({ id: r.id, type: r.type })} className="flex items-center gap-4 rounded-2xl border border-white/5 bg-white/[.03] p-3 transition hover:border-moto-500/40 hover:bg-white/[.06]">
            <span className={`w-10 shrink-0 text-center font-display text-3xl font-extrabold ${r.rank <= 3 ? 'text-moto-500' : 'text-ink-400'}`}>{r.rank}</span>
            <div className="h-20 w-14 shrink-0 overflow-hidden rounded-lg bg-ink-800">{r.poster && <img src={r.poster} alt="" loading="lazy" className="h-full w-full object-cover" />}</div>
            <div className="min-w-0 flex-1">
              <p className="truncate font-semibold">{r.name}</p>
              <p className="text-xs capitalize text-ink-400">{r.type === 'tv' ? 'Live TV' : r.type} · {r.viewers} {r.viewers === 1 ? 'viewer' : 'viewers'} · {r.minutes >= 120 ? `${Math.round(r.minutes / 60)} hours` : `${r.minutes} min`} watched</p>
              {scope === 'global' && !!r.watchingNow && <p className="mt-1 inline-flex items-center gap-1.5 text-xs font-semibold text-moto-400"><LiveDot />{r.watchingNow} watching now</p>}
              {scope === 'friends' && r.watchers && (
                <div className="mt-1.5 flex -space-x-2">
                  {r.watchers.slice(0, 6).map((w) => <span key={w.username} title={w.displayName} className="rounded-full ring-2 ring-ink-900"><UserAvatar user={w} size={24} /></span>)}
                </div>
              )}
            </div>
          </Link>
        </li>
      ))}
    </ol>
  );
}

/** Sign up / log in to Ember Social and link it to the current profile. */
export function SocialAuthCard() {
  const profile = useActiveProfile();
  const link = useSocial((s) => s.link);
  const [mode, setMode] = useState<'signup' | 'login'>('signup');
  const [username, setUsername] = useState(profile?.name.toLowerCase().replace(/[^a-z0-9_.]/g, '') ?? '');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  if (!profile) return null;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      const r = mode === 'signup'
        ? await api.register({ username, password, displayName: profile.name, avatar: profile.avatar, color: profile.color })
        : await api.login({ username, password });
      link(profile.id, r.token, r.user);
    } catch (x) {
      setError((x as Error).message);
    } finally { setBusy(false); }
  };

  return (
    <form onSubmit={submit} className="card mx-auto w-full max-w-md p-6">
      <div className="mb-5 flex items-center gap-3">
        <Avatar profile={profile} size={48} />
        <div><p className="font-display text-xl font-bold">{mode === 'signup' ? 'Join Ember Social' : 'Welcome back'}</p><p className="text-sm text-ink-400">Follow friends and see what they’re watching.</p></div>
      </div>
      <label className="block text-sm font-semibold">Username
        <div className="relative mt-2"><span className="absolute left-4 top-1/2 -translate-y-1/2 text-ink-400">@</span>
          <input value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" className="input pl-8" placeholder="yourname" required minLength={3} maxLength={24} />
        </div>
      </label>
      <label className="mt-4 block text-sm font-semibold">Password
        <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} className="input mt-2" required minLength={mode === 'signup' ? 8 : 1} placeholder={mode === 'signup' ? 'At least 8 characters' : ''} />
      </label>
      {error && <p className="mt-3 text-sm text-moto-400">{error}</p>}
      <button disabled={busy} className="btn-primary mt-5 w-full py-3">{busy && <Loader2 className="h-4 w-4 animate-spin" />}{mode === 'signup' ? 'Create account' : 'Log in'}</button>
      <p className="mt-4 text-center text-sm text-ink-400">
        {mode === 'signup' ? 'Already have an account? ' : 'New to Ember Social? '}
        <button type="button" onClick={() => { setMode(mode === 'signup' ? 'login' : 'signup'); setError(''); }} className="font-semibold text-moto-400 hover:underline">{mode === 'signup' ? 'Log in' : 'Sign up'}</button>
      </p>
      <p className="mt-4 text-center text-[11px] text-ink-400">You choose who sees your activity in Friends → Privacy. Global rankings never show your name.</p>
    </form>
  );
}
