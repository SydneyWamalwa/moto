import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Activity, Globe2, Loader2, Lock, Search, Trophy, Users, LogOut, Eye } from 'lucide-react';
import { api, useAccount, SocialError } from '../lib/social';
import { useAsync } from '../hooks/useAsync';
import { useSocial } from '../store/social';
import { useActiveProfile } from '../store/profiles';
import { ActivityRow, FollowButton, LiveDot, RankingList, SocialAuthCard, UserLink, WatchingNowCard } from '../components/Social';
import { ScrollRow } from '../components/Row';
import { Skeleton } from '../components/Skeleton';
import { EmptyState } from '../components/EmptyState';

const TABS = [
  { id: 'activity', label: 'Activity', icon: Activity },
  { id: 'rankings', label: 'Rankings', icon: Trophy },
  { id: 'find', label: 'Find friends', icon: Search },
  { id: 'privacy', label: 'Privacy', icon: Lock },
] as const;
type Tab = (typeof TABS)[number]['id'];

export default function Friends() {
  const account = useAccount();
  const health = useAsync(() => api.me().then(() => true).catch((e: SocialError) => (e.status === 501 ? 'disabled' : e.status === 401 ? 'expired' : true)), [account?.token]);
  const [params, setParams] = useSearchParams();
  const tab = (params.get('tab') as Tab) ?? 'activity';

  if (!account) {
    return (
      <div className="px-4 pt-6 sm:px-6 lg:px-8">
        <Header />
        <div className="mt-8"><SocialAuthCard /></div>
      </div>
    );
  }
  if (health.data === 'disabled') return <EmptyState icon={Users} title="Social isn’t enabled">This Ember server has Ember Social turned off. Point the app to a community server in Settings.</EmptyState>;
  if (health.data === 'expired') return <div className="px-4 pt-6"><Header /><p className="mb-6 text-center text-sm text-amber-300">Your session expired. Please log in again.</p><SocialAuthCard /></div>;

  return (
    <div className="px-4 pt-2 sm:px-6 lg:px-8">
      <Header />
      <div className="scroll-row mb-6 mt-5">
        {TABS.map(({ id, label, icon: Icon }) => (
          <button key={id} onClick={() => setParams({ tab: id }, { replace: true })} className={`chip ${tab === id ? 'chip-active' : ''}`}><Icon className="h-4 w-4" />{label}</button>
        ))}
      </div>
      {tab === 'activity' && <ActivityTab />}
      {tab === 'rankings' && <RankingsTab />}
      {tab === 'find' && <FindTab />}
      {tab === 'privacy' && <PrivacyTab />}
    </div>
  );
}

function Header() {
  const account = useAccount();
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="flex items-center gap-3 font-display text-3xl font-extrabold tracking-tight"><Users className="h-7 w-7 text-moto-500" />Friends</h1>
        <p className="mt-1 text-sm text-ink-400">See what your friends are watching, and what everyone on Ember can’t stop watching.</p>
      </div>
      {account && <Link to={`/u/${account.user.username}`} className="btn-ghost">@{account.user.username}</Link>}
    </div>
  );
}

function ActivityTab() {
  const [tick, setTick] = useState(0);
  useEffect(() => { const t = setInterval(() => setTick((x) => x + 1), 30_000); return () => clearInterval(t); }, []); // live refresh
  const { data, loading, error } = useAsync(() => api.feed(), [tick]);
  if (loading && !data) return <div className="space-y-3">{[1, 2, 3].map((i) => <Skeleton key={i} className="h-20" />)}</div>;
  if (error) return <p className="text-sm text-moto-400">{error.message}</p>;
  if (!data?.following) {
    return <EmptyState icon={Users} title="Follow your friends" action={<Link to="/friends?tab=find" className="btn-primary">Find friends</Link>}>When you follow people, you’ll see what they’re watching right now and what they’ve watched lately.</EmptyState>;
  }
  return (
    <div className="space-y-10">
      <div className="-mx-4 sm:-mx-6 lg:-mx-8">
        {data.watchingNow.length ? (
          <ScrollRow title={<span className="inline-flex items-center gap-2"><LiveDot />Watching now</span>} subtitle="Updates live">
            {data.watchingNow.map((w) => <WatchingNowCard key={w.user.username} user={w.user} item={w.item} />)}
          </ScrollRow>
        ) : <p className="px-4 text-sm text-ink-400 sm:px-6 lg:px-8">None of your friends are watching anything right now.</p>}
      </div>
      <section className="max-w-3xl">
        <h2 className="h-section mb-3">Recently watched</h2>
        {data.recent.length ? <ul className="space-y-1">{data.recent.map((r) => <ActivityRow key={`${r.user.username}|${r.item.id}`} user={r.user} item={r.item} />)}</ul>
          : <p className="text-sm text-ink-400">Nothing yet. Check back soon.</p>}
      </section>
    </div>
  );
}

function RankingsTab() {
  const [scope, setScope] = useState<'friends' | 'global'>('friends');
  const [period, setPeriod] = useState('week');
  const [type, setType] = useState('');
  const { data, loading, error } = useAsync(() => api.trending(scope, period, type || undefined), [scope, period, type]);
  return (
    <div className="max-w-3xl">
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <div className="inline-flex rounded-full bg-white/5 p-1">
          <button onClick={() => setScope('friends')} className={`inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-sm font-semibold ${scope === 'friends' ? 'bg-moto-600' : 'text-ink-300'}`}><Users className="h-4 w-4" />Friends</button>
          <button onClick={() => setScope('global')} className={`inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-sm font-semibold ${scope === 'global' ? 'bg-moto-600' : 'text-ink-300'}`}><Globe2 className="h-4 w-4" />Everyone</button>
        </div>
        <select value={period} onChange={(e) => setPeriod(e.target.value)} className="input w-auto rounded-full py-2" aria-label="Period">
          <option value="day">Today</option><option value="week">This week</option><option value="month">This month</option><option value="year">This year</option>
        </select>
        <select value={type} onChange={(e) => setType(e.target.value)} className="input w-auto rounded-full py-2" aria-label="Type">
          <option value="">Everything</option><option value="movie">Movies</option><option value="series">Shows</option><option value="tv">Live TV</option>
        </select>
      </div>
      <p className="mb-4 text-xs text-ink-400">{scope === 'friends' ? 'Ranked by how many people in your circle (you and the people you follow) watched each title.' : 'Ranked by how many Ember viewers watched each title. Names are never shown.'}</p>
      {loading && !data ? <div className="space-y-2">{[1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-24" />)}</div>
        : error ? <p className="text-sm text-moto-400">{error.message}</p>
        : data?.length ? <RankingList items={data} scope={scope} />
        : <p className="py-10 text-center text-sm text-ink-400">No one has watched anything in this period yet.</p>}
    </div>
  );
}

function FindTab() {
  const [q, setQ] = useState('');
  const [debounced, setDebounced] = useState('');
  useEffect(() => { const t = setTimeout(() => setDebounced(q.trim()), 300); return () => clearTimeout(t); }, [q]);
  const { data, loading } = useAsync(() => api.users(debounced), [debounced]);
  return (
    <div className="max-w-2xl">
      <div className="relative mb-5">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 z-10 h-4 w-4 -translate-y-1/2 text-ink-400" />
        <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by username or name" className="input rounded-full pl-10" />
      </div>
      <h2 className="mb-3 text-sm font-semibold text-ink-400">{debounced ? 'Results' : 'Popular on Ember'}</h2>
      {loading && !data ? <Loader2 className="h-5 w-5 animate-spin text-moto-500" /> : (
        <ul className="space-y-2">
          {data?.map((u) => (
            <li key={u.username} className="flex items-center justify-between gap-3 rounded-2xl bg-white/[.03] p-3">
              <UserLink user={u} />
              <FollowButton username={u.username} initial={u.isFollowing} small />
            </li>
          ))}
          {!data?.length && <p className="text-sm text-ink-400">No one found.</p>}
        </ul>
      )}
    </div>
  );
}

function PrivacyTab() {
  const account = useAccount()!;
  const profile = useActiveProfile()!;
  const { updateUser, unlink } = useSocial();
  const [visibility, setVisibility] = useState(account.user.visibility ?? 'everyone');
  const [shareNow, setShareNow] = useState(account.user.shareNow ?? true);
  const save = async (patch: { visibility?: typeof visibility; shareNow?: boolean }) => {
    await api.updateMe(patch);
    updateUser(profile.id, patch);
  };
  const options = [
    { id: 'everyone', label: 'Everyone', desc: 'Anyone on Ember can see what you watch.' },
    { id: 'followers', label: 'Followers', desc: 'Only people who follow you.' },
    { id: 'private', label: 'Only me', desc: 'Your activity is hidden. You still count anonymously in global rankings.' },
  ] as const;
  return (
    <div className="max-w-xl space-y-6">
      <section className="card p-5">
        <h2 className="mb-1 flex items-center gap-2 font-display text-lg font-bold"><Eye className="h-5 w-5 text-moto-500" />Who can see your activity</h2>
        <div className="mt-3 space-y-2">
          {options.map((o) => (
            <label key={o.id} className={`flex cursor-pointer items-start gap-3 rounded-xl p-3 transition ${visibility === o.id ? 'bg-moto-600/15 ring-1 ring-moto-500/50' : 'bg-white/[.03] hover:bg-white/[.06]'}`}>
              <input type="radio" name="vis" checked={visibility === o.id} onChange={() => { setVisibility(o.id); void save({ visibility: o.id }); }} className="mt-1 accent-moto-600" />
              <span><span className="block text-sm font-semibold">{o.label}</span><span className="block text-xs text-ink-400">{o.desc}</span></span>
            </label>
          ))}
        </div>
      </section>
      <section className="card flex items-center justify-between gap-4 p-5">
        <span><span className="block font-semibold">Show what I’m watching now</span><span className="block text-xs text-ink-400">Friends see a live “Watching now” card while you play something.</span></span>
        <button role="switch" aria-checked={shareNow} onClick={() => { setShareNow(!shareNow); void save({ shareNow: !shareNow }); }} className={`relative h-7 w-12 shrink-0 rounded-full transition ${shareNow ? 'bg-moto-600' : 'bg-white/15'}`}>
          <span className={`absolute top-1 h-5 w-5 rounded-full bg-white transition-all ${shareNow ? 'left-6' : 'left-1'}`} />
        </button>
      </section>
      <button onClick={() => { void api.logout().catch(() => {}); unlink(profile.id); }} className="btn-ghost"><LogOut className="h-4 w-4" />Log out of @{account.user.username}</button>
    </div>
  );
}
