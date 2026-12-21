import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Lock, UserX } from 'lucide-react';
import { api, timeAgo, useAccount } from '../lib/social';
import { useAsync } from '../hooks/useAsync';
import { FollowButton, UserAvatar, UserLink, WatchingNowCard } from '../components/Social';
import { titleHref } from '../components/PosterCard';
import { Skeleton } from '../components/Skeleton';
import { EmptyState } from '../components/EmptyState';
import { BackButton } from '../components/BackButton';

export default function UserProfile() {
  const { username = '' } = useParams();
  const account = useAccount();
  const [list, setList] = useState<'followers' | 'following' | null>(null);
  const { data: u, loading, error } = useAsync(() => api.user(username), [username, account?.token]);
  const people = useAsync(() => (list ? (list === 'followers' ? api.followers(username) : api.following(username)) : Promise.resolve([])), [list, username]);

  if (loading && !u) return <div className="px-4 pt-6 sm:px-6 lg:px-8"><Skeleton className="h-32 max-w-xl" /></div>;
  if (error || !u) return <EmptyState icon={UserX} title="User not found">{error?.message}</EmptyState>;

  return (
    <div className="px-4 pt-4 sm:px-6 lg:px-8">
      <BackButton fallback="/friends" className="mb-4" />
      <div className="flex flex-col items-center gap-5 text-center sm:flex-row sm:text-left">
        <UserAvatar user={u} size={112} />
        <div className="min-w-0 flex-1">
          <h1 className="font-display text-3xl font-extrabold tracking-tight">{u.displayName}</h1>
          <p className="text-ink-400">@{u.username}{u.followsYou && <span className="ml-2 rounded-full bg-white/10 px-2 py-0.5 text-[11px] font-semibold text-ink-300">Follows you</span>}</p>
          {u.bio && <p className="mt-2 text-sm text-ink-300">{u.bio}</p>}
          <div className="mt-3 flex justify-center gap-5 text-sm sm:justify-start">
            <button onClick={() => setList(list === 'followers' ? null : 'followers')} className="hover:underline"><b>{u.followers}</b> <span className="text-ink-400">followers</span></button>
            <button onClick={() => setList(list === 'following' ? null : 'following')} className="hover:underline"><b>{u.following}</b> <span className="text-ink-400">following</span></button>
          </div>
        </div>
        {!u.isMe && account && <FollowButton key={u.username} username={u.username} initial={u.isFollowing} />}
        {u.isMe && <Link to="/friends?tab=privacy" className="btn-ghost">Privacy settings</Link>}
      </div>

      {list && (
        <section className="card mt-6 max-w-xl p-4">
          <h2 className="mb-3 font-semibold capitalize">{list}</h2>
          <ul className="space-y-2">
            {people.data?.map((p) => (
              <li key={p.username} className="flex items-center justify-between gap-3">
                <UserLink user={p} />
                {account && account.user.username !== p.username && <FollowButton username={p.username} initial={p.isFollowing} small />}
              </li>
            ))}
            {!people.loading && !people.data?.length && <p className="text-sm text-ink-400">Nobody yet.</p>}
          </ul>
        </section>
      )}

      {!u.visible ? (
        <div className="mt-10"><EmptyState icon={Lock} title="This activity is private">{u.isFollowing ? `${u.displayName} keeps their activity to themselves.` : `Follow ${u.displayName} to see what they watch, if they share it with followers.`}</EmptyState></div>
      ) : (
        <div className="mt-10 space-y-10">
          {u.watchingNow && <section><h2 className="h-section mb-3">Watching now</h2><WatchingNowCard user={u} item={u.watchingNow} /></section>}
          {u.topThisMonth.length > 0 && (
            <section>
              <h2 className="h-section mb-3">Top this month</h2>
              <ol className="scroll-row">
                {u.topThisMonth.map((t, i) => (
                  <li key={t.id} className="w-32 shrink-0 sm:w-36">
                    <Link to={titleHref({ id: t.id, type: t.type })} className="group block">
                      <div className="relative aspect-[2/3] overflow-hidden rounded-xl bg-ink-800 ring-1 ring-white/5 group-hover:ring-moto-500">
                        {t.poster && <img src={t.poster} alt="" className="h-full w-full object-cover" />}
                        <span className="absolute bottom-1 left-2 font-display text-5xl font-extrabold text-white drop-shadow-[0_2px_6px_rgba(0,0,0,.9)]">{i + 1}</span>
                      </div>
                      <p className="mt-2 truncate text-sm font-medium">{t.name}</p>
                    </Link>
                  </li>
                ))}
              </ol>
            </section>
          )}
          <section className="max-w-3xl">
            <h2 className="h-section mb-3">Recently watched</h2>
            {u.recent.length ? (
              <ul className="space-y-1">
                {u.recent.map((r) => (
                  <li key={r.id}>
                    <Link to={titleHref({ id: r.id, type: r.type })} className="flex items-center gap-3 rounded-xl p-2 hover:bg-white/[.04]">
                      <div className="h-16 w-11 shrink-0 overflow-hidden rounded-md bg-ink-800">{r.poster && <img src={r.poster} alt="" loading="lazy" className="h-full w-full object-cover" />}</div>
                      <div className="min-w-0"><p className="truncate text-sm font-semibold">{r.name}</p><p className="text-xs text-ink-400">{r.episodeLabel ? `${r.episodeLabel} · ` : ''}{timeAgo(r.lastWatched)}</p></div>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : <p className="text-sm text-ink-400">Nothing watched yet.</p>}
          </section>
        </div>
      )}
    </div>
  );
}
