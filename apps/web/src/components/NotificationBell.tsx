import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, BellRing, CheckCheck, X } from 'lucide-react';
import { useActiveProfile } from '../store/profiles';
import { useEpisodes } from '../store/episodes';
import { playLink } from '../lib/episodes';
import { timeAgo } from '../lib/social';
import { notificationsSupported } from '../hooks/useEpisodeWatcher';

export function NotificationBell() {
  const profile = useActiveProfile();
  const nav = useNavigate();
  const list = useEpisodes((s) => (profile ? s.notifications[profile.id] : undefined)) ?? [];
  const markRead = useEpisodes((s) => s.markRead);
  const clear = useEpisodes((s) => s.clear);
  const [open, setOpen] = useState(false);
  const [perm, setPerm] = useState(() => (notificationsSupported() ? Notification.permission : 'denied'));
  const ref = useRef<HTMLDivElement>(null);
  const unread = list.filter((n) => !n.read).length;

  useEffect(() => {
    if (!open) return;
    const off = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', off); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', off); document.removeEventListener('keydown', esc); };
  }, [open]);
  if (!profile) return null;

  const ask = async () => setPerm(await Notification.requestPermission());

  return (
    <div ref={ref} className="relative shrink-0">
      <button onClick={() => setOpen((o) => !o)} className="btn-icon relative" aria-label={unread ? `${unread} new notifications` : 'Notifications'} title="Notifications">
        {unread ? <BellRing className="h-5 w-5" /> : <Bell className="h-5 w-5" />}
        {unread > 0 && <span className="absolute -right-0.5 -top-0.5 grid h-5 min-w-5 place-items-center rounded-full bg-moto-600 px-1 text-[11px] font-bold ring-2 ring-ink-950">{unread > 9 ? '9+' : unread}</span>}
      </button>
      {open && (
        <div className="fixed inset-x-3 top-16 z-50 max-h-[75vh] overflow-hidden rounded-2xl border border-white/10 bg-ink-900/95 shadow-2xl backdrop-blur-xl sm:absolute sm:inset-x-auto sm:right-0 sm:top-12 sm:w-96">
          <div className="flex items-center justify-between border-b border-white/5 px-4 py-3">
            <p className="font-display font-bold">New episodes</p>
            <div className="flex gap-1">
              {unread > 0 && <button onClick={() => markRead(profile.id)} className="btn-icon h-8 w-8" title="Mark all as read" aria-label="Mark all as read"><CheckCheck className="h-4 w-4" /></button>}
              {list.length > 0 && <button onClick={() => clear(profile.id)} className="btn-icon h-8 w-8" title="Clear all" aria-label="Clear all"><X className="h-4 w-4" /></button>}
            </div>
          </div>
          {notificationsSupported() && perm === 'default' && (
            <button onClick={() => void ask()} className="flex w-full items-center gap-3 bg-moto-600/15 px-4 py-3 text-left text-sm hover:bg-moto-600/25">
              <BellRing className="h-5 w-5 shrink-0 text-moto-400" />
              <span><span className="block font-semibold">Get alerts on this device</span><span className="text-xs text-ink-300">We'll tell you when a show you watch drops a new episode.</span></span>
            </button>
          )}
          <ul className="max-h-[60vh] overflow-y-auto">
            {list.length === 0 && (
              <li className="px-6 py-10 text-center text-sm text-ink-400">No new episodes yet. Shows you're watching, or have on your watchlist, will appear here when a new episode is released.</li>
            )}
            {list.map((n) => (
              <li key={n.id}>
                <button onClick={() => { markRead(profile.id, n.id); setOpen(false); nav(playLink('series', n.seriesId, n.videoId)); }}
                  className={`flex w-full gap-3 px-4 py-3 text-left transition hover:bg-white/5 ${n.read ? 'opacity-70' : ''}`}>
                  <div className="relative h-16 w-11 shrink-0 overflow-hidden rounded-md bg-ink-800">
                    {n.poster && <img src={n.poster} alt="" className="h-full w-full object-cover" />}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold">{n.name}</p>
                    <p className="line-clamp-2 text-xs text-ink-300">{n.body}</p>
                    <p className="mt-1 text-[11px] text-ink-400">{timeAgo(n.at)} · Tap to watch</p>
                  </div>
                  {!n.read && <span className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full bg-moto-500" />}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
