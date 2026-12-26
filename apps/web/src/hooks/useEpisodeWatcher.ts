import { useEffect, useRef } from 'react';
import { useLoadedAddons } from './useAddons';
import { useActiveProfile, useProfiles } from '../store/profiles';
import { checkEpisodes, playLink } from '../lib/episodes';

export const notificationsSupported = () => typeof Notification !== 'undefined';

/** Show a system notification (via the service worker where possible, which also works on Android). */
export async function systemNotify(title: string, body: string, url: string, icon?: string, tag?: string) {
  if (!notificationsSupported() || Notification.permission !== 'granted') return;
  const opts: NotificationOptions = { body, icon: icon ?? './icon.svg', badge: './icon.svg', tag, data: { url } };
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg) return void (await reg.showNotification(title, opts));
  } catch { /* fall through */ }
  try {
    const n = new Notification(title, opts);
    n.onclick = () => { window.focus(); location.hash = url.replace(/^.*#/, ''); n.close(); };
  } catch { /* some browsers only allow notifications from a service worker */ }
}

/** Keeps "new episode" info fresh while Ember is open: on start, when you come back to the app, and every 15 minutes. */
export function useEpisodeWatcher() {
  const { addons, loading } = useLoadedAddons();
  const profile = useActiveProfile();
  const running = useRef(false);
  const profileId = profile?.id;

  useEffect(() => {
    if (loading || !addons.length || !profileId) return;
    const run = async () => {
      if (running.current) return;
      const p = useProfiles.getState().profiles.find((x) => x.id === profileId);
      if (!p) return;
      running.current = true;
      try {
        const created = await checkEpisodes(addons, p);
        for (const n of created) void systemNotify(n.title, n.body, `./#${playLink('series', n.seriesId, n.videoId)}`, n.icon, `moto-ep-${n.seriesId}`);
      } finally { running.current = false; }
    };
    void run();
    const t = setInterval(run, 15 * 60_000);
    const onVisible = () => document.visibilityState === 'visible' && void run();
    document.addEventListener('visibilitychange', onVisible);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', onVisible); };
  }, [addons, loading, profileId]);
}
