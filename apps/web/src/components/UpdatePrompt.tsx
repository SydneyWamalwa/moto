import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Download, X } from 'lucide-react';
import { isTv } from '../lib/tv';
import { serverUrl } from '../lib/server';

/**
 * "Update available" for the installed apps. Both load this site, so the prompt reaches copies
 * that predate the built-in updater too. Desktop builds from 0.2.0 on update themselves (they
 * download in the background and ask to restart), so they never see this.
 */
const REPO = 'SydneyWamalwa/moto';
/** Which installer: the server's /windows and /apk links point at the latest release's file. */
const ASSET = { windows: 'windows', android: 'apk' } as const;
// (renamed: the first version cached "0.1.0 is latest" for 6 hours, from before 0.2.0 was published)
const CHECK_KEY = 'moto.update.latest.v2';
const CHECK_EVERY = 30 * 60_000;
const LATER_KEY = 'moto.update.later';

type Shell = { kind: keyof typeof ASSET; version: string } | null;

const capacitor = () => (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean; getPlatform?: () => string } }).Capacitor;

function detect(): Shell {
  const m = window.moto;
  if (m?.desktop) {
    if (m.autoUpdate || m.platform !== 'win32') return null;
    return { kind: 'windows', version: m.version ?? '0.1.0' }; // 0.1.0 didn't report its version
  }
  const ua = navigator.userAgent.match(/MotoAndroid\/([\d.]+)/);
  if (ua) return { kind: 'android', version: ua[1] };
  if (capacitor()?.isNativePlatform?.() && capacitor()?.getPlatform?.() === 'android') return { kind: 'android', version: '0.1.0' };
  return null;
}

const parts = (v: string) => v.replace(/^v/, '').split('.').map((n) => Number.parseInt(n, 10) || 0);
export function newer(a: string, b: string) {
  const [x, y] = [parts(a), parts(b)];
  for (let i = 0; i < 3; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0);
  return false;
}

/**
 * The latest release, and whether it carries a new Android app. A release can ship with the previous
 * Android app (when the signing key wasn't at hand); that one is named Moto-Android.apk, and phones
 * shouldn't be offered it as an update.
 */
type Latest = { v: string; androidApp: boolean };
async function latestVersion(): Promise<Latest | null> {
  try {
    const cached = JSON.parse(localStorage.getItem(CHECK_KEY) ?? 'null') as { at: number; v: string; androidApp?: boolean } | null;
    if (cached && typeof cached.androidApp === 'boolean' && Date.now() - cached.at < CHECK_EVERY) return { v: cached.v, androidApp: cached.androidApp };
  } catch { /* ignore */ }
  try {
    const r = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { headers: { Accept: 'application/vnd.github+json' } });
    if (!r.ok) return null;
    const rel = await r.json();
    const v = String(rel.tag_name ?? '').replace(/^v/, '');
    if (!v) return null;
    const androidApp = ((rel.assets ?? []) as { name: string }[]).some((a) => a.name === 'Ember-Android.apk');
    localStorage.setItem(CHECK_KEY, JSON.stringify({ at: Date.now(), v, androidApp }));
    return { v, androidApp };
  } catch {
    return null;
  }
}

export function UpdatePrompt() {
  const [offer, setOffer] = useState<{ kind: keyof typeof ASSET; version: string } | null>(null);
  const { pathname } = useLocation();

  useEffect(() => {
    const shell = detect();
    if (!shell) return;
    let live = true;
    const check = () => void latestVersion().then((latest) => {
      if (!live || !latest || !newer(latest.v, shell.version)) return;
      if (shell.kind === 'android' && !latest.androidApp) return; // this release kept the previous Android app
      const v = latest.v;
      if (sessionStorage.getItem(LATER_KEY) === v) return;
      setOffer({ kind: shell.kind, version: v });
    });
    check();
    // Apps stay open for days: check again when they come back to the front, and every half hour
    const onShow = () => { if (document.visibilityState === 'visible') check(); };
    document.addEventListener('visibilitychange', onShow);
    const t = window.setInterval(check, CHECK_EVERY);
    return () => { live = false; document.removeEventListener('visibilitychange', onShow); window.clearInterval(t); };
  }, []);

  // Not over a film that's playing; it appears again on the next screen
  if (!offer || pathname === '/watch') return null;
  const later = () => { sessionStorage.setItem(LATER_KEY, offer.version); setOffer(null); };
  const href = `${serverUrl()}/${ASSET[offer.kind]}`; // the server finds the latest file

  return (
    <div role="dialog" aria-labelledby="update-title" className="fixed inset-x-3 bottom-20 z-50 mx-auto max-w-md rounded-2xl border border-white/10 bg-ink-900/95 p-4 shadow-2xl backdrop-blur sm:inset-x-auto sm:right-6 sm:bottom-6">
      <div className="flex items-start gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-moto-600"><Download className="h-5 w-5" /></span>
        <div className="min-w-0 flex-1">
          <p id="update-title" className="font-semibold">Ember {offer.version} is available</p>
          <p className="mt-0.5 text-sm text-ink-300">
            {offer.kind === 'windows'
              ? 'Download and run the installer. It updates Ember in place, and future updates will install themselves.'
              : isTv()
                ? <>In the Downloader app, enter <b className="text-white">moto-orwq.onrender.com/tv</b> and install. Your account and settings stay.</>
                : 'Download the new app and open it to install over this one. Your account and settings stay.'}
          </p>
          <div className="mt-3 flex gap-2">
            <a href={href} target="_blank" rel="noreferrer" onClick={later} className="btn-primary px-4 py-2 text-sm">Update now</a>
            <button onClick={later} className="btn-ghost px-4 py-2 text-sm">Later</button>
          </div>
        </div>
        <button onClick={later} aria-label="Close" className="rounded-full p-1 text-ink-400 hover:bg-white/10 hover:text-white"><X className="h-4 w-4" /></button>
      </div>
    </div>
  );
}
